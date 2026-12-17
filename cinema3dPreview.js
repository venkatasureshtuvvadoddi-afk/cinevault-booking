(() => {
  const ROWS = ["A", "B", "C", "D", "E", "F", "G"];
  const SEATS_PER_ROW = 10;
  const VIP_ROWS = new Set(["F", "G"]);

  let canvas = null;
  let ctx = null;
  let rafId = null;
  let isRunning = false;
  let isPaused = false;
  let cameraMode = "tour"; // "tour" | "front" | "side" | "top"
  let userYawOffset = 0;
  let userZoom = 1;
  let startTs = 0;
  let elapsedSec = 0;
  let lastFrameTs = 0;
  let hitBoxes = [];
  let hoveredSeatId = null;
  let contextGetter = null;
  let listenersBound = false;

  // Smooth interpolated camera state for silky transitions between views, zoom & rotation
  let curCam = null;

  // Pointer drag-to-rotate tracking on canvas
  let pointerDown = false;
  let pointerMoved = false;
  let lastPointerX = 0;

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function project3D(x, y, z, cam, width, height) {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;

    const cosY = Math.cos(cam.yaw);
    const sinY = Math.sin(cam.yaw);
    const rx = dx * cosY - dz * sinY;
    const rz1 = dx * sinY + dz * cosY;

    const cosP = Math.cos(cam.pitch);
    const sinP = Math.sin(cam.pitch);
    const ry = dy * cosP - rz1 * sinP;
    const rz = dy * sinP + rz1 * cosP;

    if (rz <= 0.65) return null;
    const scale = cam.focal / rz;
    return {
      sx: width * 0.5 + rx * scale,
      sy: height * 0.53 - ry * scale,
      scale,
      depth: rz,
    };
  }

  function resizeCanvasIfNeeded() {
    if (!canvas) return { width: 640, height: 290 };
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(280, Math.round(rect.width || 640));
    const cssH = Math.max(210, Math.round(rect.height || 290));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    return { width: cssW, height: cssH };
  }

  function getTargetCameraState(tSec, width) {
    const baseFocal = Math.min(width * 0.94, 560) * userZoom;

    if (cameraMode === "front") {
      return {
        x: Math.sin(userYawOffset) * 7.5,
        y: 5.1,
        z: -5.4 + (1 - Math.cos(userYawOffset)) * 5.2,
        yaw: -userYawOffset,
        pitch: -0.22,
        focal: baseFocal,
      };
    }

    if (cameraMode === "side") {
      const sideAngle = 0.68 + userYawOffset;
      const pivotZ = 6.5;
      const dist = 12.8;
      return {
        x: Math.sin(sideAngle) * dist,
        y: 6.2,
        z: pivotZ - Math.cos(sideAngle) * dist,
        yaw: -sideAngle * 0.88,
        pitch: -0.32,
        focal: baseFocal * 0.96,
      };
    }

    if (cameraMode === "top") {
      return {
        x: Math.sin(userYawOffset) * 3.5,
        y: 17.5,
        z: 4.8,
        yaw: -userYawOffset * 0.6,
        pitch: -1.16,
        focal: baseFocal * 0.92,
      };
    }

    // "tour": Automatic cinematic fly-through across the hall with smooth orbit & zoom
    const cycle = tSec * 0.38;
    const zoomWave = 1 + Math.sin(cycle * 0.85) * 0.12;
    const orbitYaw = Math.sin(cycle) * 0.34 + userYawOffset;
    return {
      x: Math.sin(orbitYaw) * 11.2,
      y: 5.7 + Math.sin(cycle * 1.2) * 0.85,
      z: -4.4 + Math.cos(cycle * 0.7) * 2.1,
      yaw: -orbitYaw * 0.82,
      pitch: -0.27 - Math.cos(cycle * 0.75) * 0.05,
      focal: baseFocal * zoomWave,
    };
  }

  function drawPolygon(points, fillStyle, strokeStyle = null, lineWidth = 1) {
    if (!points || points.some((p) => !p)) return;
    ctx.beginPath();
    ctx.moveTo(points[0].sx, points[0].sy);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].sx, points[i].sy);
    }
    ctx.closePath();
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    if (strokeStyle) {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  function drawAuditoriumStructure(cam, width, height, pulse) {
    const screenZ = 16.4;

    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, "#04060e");
    bgGrad.addColorStop(0.45, "#0a1020");
    bgGrad.addColorStop(1, "#05070f");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    const ceilingGlow = ctx.createRadialGradient(width * 0.5, height * 0.08, 8, width * 0.5, height * 0.32, width * 0.65);
    ceilingGlow.addColorStop(0, "rgba(147, 51, 234, 0.26)");
    ceilingGlow.addColorStop(0.5, "rgba(59, 130, 246, 0.14)");
    ceilingGlow.addColorStop(1, "rgba(5, 7, 15, 0)");
    ctx.fillStyle = ceilingGlow;
    ctx.fillRect(0, 0, width, height);

    // Side acoustic walls + warm sconces
    for (const side of [-1, 1]) {
      const wallX = side * 10.6;
      const wNL = project3D(wallX, 0, -2.5, cam, width, height);
      const wFL = project3D(wallX, 0, screenZ + 0.6, cam, width, height);
      const wFT = project3D(wallX, 7.6, screenZ + 0.6, cam, width, height);
      const wNT = project3D(wallX, 7.6, -2.5, cam, width, height);
      drawPolygon([wNL, wFL, wFT, wNT], "rgba(15, 23, 42, 0.42)", "rgba(51, 65, 85, 0.35)", 1);

      for (const sz of [1.8, 6.2, 10.6, 14.2]) {
        const sconce = project3D(wallX - side * 0.2, 3.8, sz, cam, width, height);
        if (sconce) {
          ctx.save();
          const rad = Math.max(8, 22 * (sconce.scale / 40));
          const sg = ctx.createRadialGradient(sconce.sx, sconce.sy, 1, sconce.sx, sconce.sy, rad);
          sg.addColorStop(0, `rgba(251, 191, 36, ${0.7 + pulse * 0.2})`);
          sg.addColorStop(1, "rgba(251, 191, 36, 0)");
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.arc(sconce.sx, sconce.sy, rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Auditorium main floor
    const fNL = project3D(-10.6, 0, -2.5, cam, width, height);
    const fNR = project3D(10.6, 0, -2.5, cam, width, height);
    const fFR = project3D(10.6, 0, screenZ + 0.4, cam, width, height);
    const fFL = project3D(-10.6, 0, screenZ + 0.4, cam, width, height);
    drawPolygon([fNL, fNR, fFR, fFL], "rgba(11, 15, 29, 0.92)");

    // Stepped stadium tiers (Row G rear down to Row A front)
    for (let rIdx = ROWS.length - 1; rIdx >= 0; rIdx--) {
      const rowZ = 12.2 - rIdx * 1.75;
      const rowY = 0.22 + rIdx * 0.46;
      const tFL = project3D(-8.6, rowY, rowZ + 0.72, cam, width, height);
      const tFR = project3D(8.6, rowY, rowZ + 0.72, cam, width, height);
      const tBL = project3D(-8.6, rowY, rowZ - 0.82, cam, width, height);
      const tBR = project3D(8.6, rowY, rowZ - 0.82, cam, width, height);
      const rFL = project3D(-8.6, Math.max(0, rowY - 0.46), rowZ + 0.72, cam, width, height);
      const rFR = project3D(8.6, Math.max(0, rowY - 0.46), rowZ + 0.72, cam, width, height);
      drawPolygon([tBL, tBR, tFR, tFL], "rgba(20, 27, 45, 0.92)", "rgba(51, 65, 85, 0.45)", 0.8);
      drawPolygon([tFL, tFR, rFR, rFL], "rgba(12, 17, 32, 0.96)");
    }

    // Center aisle walkway & step LEDs
    const aNL = project3D(-0.72, 0.1, -0.4, cam, width, height);
    const aNR = project3D(0.72, 0.1, -0.4, cam, width, height);
    const aFR = project3D(0.72, 0.1, 13.6, cam, width, height);
    const aFL = project3D(-0.72, 0.1, 13.6, cam, width, height);
    drawPolygon([aNL, aNR, aFR, aFL], "rgba(127, 29, 29, 0.34)");
    if (aNL && aFL && aNR && aFR) {
      ctx.save();
      ctx.strokeStyle = `rgba(245, 183, 66, ${0.42 + pulse * 0.28})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(aNL.sx, aNL.sy);
      ctx.lineTo(aFL.sx, aFL.sy);
      ctx.moveTo(aNR.sx, aNR.sy);
      ctx.lineTo(aFR.sx, aFR.sy);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawLargeMovieScreen(cam, width, height, tSec, movieTitle) {
    const screenZ = 16.2;
    const framePad = 0.42;
    const frBL = project3D(-10.0 - framePad, 0.9 - framePad, screenZ + 0.1, cam, width, height);
    const frBR = project3D(10.0 + framePad, 0.9 - framePad, screenZ + 0.1, cam, width, height);
    const frTR = project3D(10.25 + framePad, 7.05 + framePad, screenZ - 0.38, cam, width, height);
    const frTL = project3D(-10.25 - framePad, 7.05 + framePad, screenZ - 0.38, cam, width, height);
    drawPolygon([frBL, frBR, frTR, frTL], "#04040a", "rgba(251, 191, 36, 0.42)", 1.6);

    const scrBL = project3D(-9.85, 1.05, screenZ, cam, width, height);
    const scrBR = project3D(9.85, 1.05, screenZ, cam, width, height);
    const scrTR = project3D(10.1, 6.9, screenZ - 0.34, cam, width, height);
    const scrTL = project3D(-10.1, 6.9, screenZ - 0.34, cam, width, height);
    if (!scrBL || !scrBR || !scrTR || !scrTL) return;

    ctx.save();
    const beamGrad = ctx.createLinearGradient(0, scrTL.sy, 0, height);
    beamGrad.addColorStop(0, "rgba(168, 85, 247, 0.26)");
    beamGrad.addColorStop(0.45, "rgba(59, 130, 246, 0.14)");
    beamGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(scrBL.sx, scrBL.sy);
    ctx.lineTo(scrBR.sx, scrBR.sy);
    ctx.lineTo(Math.min(width + 40, scrBR.sx + 135), height);
    ctx.lineTo(Math.max(-40, scrBL.sx - 135), height);
    ctx.closePath();
    ctx.fill();

    const shift = Math.sin(tSec * 0.9) * 0.5 + 0.5;
    const scrGrad = ctx.createLinearGradient(scrTL.sx, scrTL.sy, scrBR.sx, scrBR.sy);
    scrGrad.addColorStop(0, shift > 0.5 ? "#7c3aed" : "#2563eb");
    scrGrad.addColorStop(0.32, "#38bdf8");
    scrGrad.addColorStop(0.55, "#ffffff");
    scrGrad.addColorStop(1, shift > 0.5 ? "#3b82f6" : "#a855f7");

    ctx.shadowColor = "rgba(147, 51, 234, 0.85)";
    ctx.shadowBlur = 32;
    drawPolygon([scrBL, scrBR, scrTR, scrTL], scrGrad, "rgba(255, 255, 255, 0.94)", 1.6);
    ctx.shadowBlur = 0;

    const midX = (scrTL.sx + scrTR.sx + scrBL.sx + scrBR.sx) * 0.25;
    const midY = (scrTL.sy + scrTR.sy + scrBL.sy + scrBR.sy) * 0.25;
    const screenW = Math.max(40, Math.abs(scrBR.sx - scrBL.sx));
    const titleSize = Math.max(10, Math.min(22, screenW * 0.068));

    ctx.font = `800 ${titleSize}px Outfit, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(10, 15, 32, 0.88)";
    ctx.fillText((movieTitle || "IMOVIES").slice(0, 26).toUpperCase(), midX, midY - titleSize * 0.22);

    ctx.font = `700 ${Math.max(7, titleSize * 0.45)}px Plus Jakarta Sans, sans-serif`;
    ctx.fillStyle = "rgba(15, 23, 42, 0.7)";
    ctx.fillText("IMAX 3D • DOLBY ATMOS", midX, midY + titleSize * 0.58);
    ctx.restore();
  }

  function drawScene(tSec) {
    if (!canvas || !ctx || !contextGetter) return;
    const { width, height } = resizeCanvasIfNeeded();
    const stateInfo = contextGetter();
    const targetCam = getTargetCameraState(tSec, width);

    if (!curCam) {
      curCam = { ...targetCam };
    } else {
      const smooth = 0.095;
      curCam.x = lerp(curCam.x, targetCam.x, smooth);
      curCam.y = lerp(curCam.y, targetCam.y, smooth);
      curCam.z = lerp(curCam.z, targetCam.z, smooth);
      curCam.yaw = lerp(curCam.yaw, targetCam.yaw, smooth);
      curCam.pitch = lerp(curCam.pitch, targetCam.pitch, smooth);
      curCam.focal = lerp(curCam.focal, targetCam.focal, smooth);
    }

    const cam = curCam;
    const pulse = 0.5 + 0.5 * Math.sin(tSec * 4.2);

    drawAuditoriumStructure(cam, width, height, pulse);
    drawLargeMovieScreen(cam, width, height, tSec, stateInfo.movieTitle);

    for (let rIdx = 0; rIdx < ROWS.length; rIdx++) {
      const row = ROWS[rIdx];
      const rowZ = 12.2 - rIdx * 1.75;
      const rowY = 0.55 + rIdx * 0.46;
      for (const sideX of [-7.75, 7.75]) {
        const lblPos = project3D(sideX, rowY, rowZ, cam, width, height);
        if (lblPos) {
          ctx.font = `800 ${Math.max(8, Math.min(12, lblPos.scale * 0.24))}px sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = VIP_ROWS.has(row) ? "#fbbf24" : "#94a3b8";
          ctx.fillText(row, lblPos.sx, lblPos.sy);
        }
      }
    }

    const seatsToDraw = [];
    for (let rIdx = 0; rIdx < ROWS.length; rIdx++) {
      const row = ROWS[rIdx];
      const isVip = VIP_ROWS.has(row);
      const rowZ = 12.2 - rIdx * 1.75;
      const rowY = 0.24 + rIdx * 0.46;
      for (let num = 1; num <= SEATS_PER_ROW; num++) {
        const seatId = `${row}${num}`;
        const sideOffset = num <= 5 ? -0.92 : 0.92;
        const seatX = (num - 5.5) * 1.18 + sideOffset;
        const centerProj = project3D(seatX, rowY + 0.45, rowZ, cam, width, height);
        if (!centerProj) continue;
        seatsToDraw.push({
          seatId,
          row,
          num,
          isVip,
          isOccupied: stateInfo.occupied.has(seatId),
          isSelected: stateInfo.selected.has(seatId),
          isHovered: hoveredSeatId === seatId,
          x: seatX,
          y: rowY,
          z: rowZ,
          depth: centerProj.depth,
        });
      }
    }

    seatsToDraw.sort((a, b) => b.depth - a.depth);
    const newHitBoxes = [];

    for (const s of seatsToDraw) {
      const lift = s.isSelected ? 0.24 + pulse * 0.08 : s.isHovered && !s.isOccupied ? 0.14 : 0;
      const baseY = s.y + lift;
      // Oversized plush reclining chair dimensions
      const hw = 0.48;
      const backH = s.isVip ? 1.04 : 0.92;

      const shBL = project3D(s.x - hw * 1.12, s.y + 0.02, s.z - 0.2, cam, width, height);
      const shBR = project3D(s.x + hw * 1.12, s.y + 0.02, s.z - 0.2, cam, width, height);
      const shFR = project3D(s.x + hw * 1.12, s.y + 0.02, s.z + 0.5, cam, width, height);
      const shFL = project3D(s.x - hw * 1.12, s.y + 0.02, s.z + 0.5, cam, width, height);
      drawPolygon([shBL, shBR, shFR, shFL], "rgba(0, 0, 0, 0.48)");

      const pBL = project3D(s.x - hw, baseY + 0.12, s.z - 0.06, cam, width, height);
      const pBR = project3D(s.x + hw, baseY + 0.12, s.z - 0.06, cam, width, height);
      const pTR = project3D(s.x + hw * 0.94, baseY + backH, s.z - 0.22, cam, width, height);
      const pTL = project3D(s.x - hw * 0.94, baseY + backH, s.z - 0.22, cam, width, height);
      const pSeatF1 = project3D(s.x - hw * 1.02, baseY + 0.22, s.z + 0.44, cam, width, height);
      const pSeatF2 = project3D(s.x + hw * 1.02, baseY + 0.22, s.z + 0.44, cam, width, height);
      const pHeadL = project3D(s.x - hw * 0.72, baseY + backH + 0.19, s.z - 0.2, cam, width, height);
      const pHeadR = project3D(s.x + hw * 0.72, baseY + backH + 0.19, s.z - 0.2, cam, width, height);
      // Soft padded side armrests
      const armL1 = project3D(s.x - hw * 1.12, baseY + 0.34, s.z - 0.02, cam, width, height);
      const armL2 = project3D(s.x - hw * 1.12, baseY + 0.32, s.z + 0.38, cam, width, height);
      const armR1 = project3D(s.x + hw * 1.12, baseY + 0.34, s.z - 0.02, cam, width, height);
      const armR2 = project3D(s.x + hw * 1.12, baseY + 0.32, s.z + 0.38, cam, width, height);

      if (!pBL || !pBR || !pTR || !pTL) continue;

      // Available = Green | Selected = Blue | Booked = Grey
      let backColor, cushionColor, headColor, armColor, strokeColor;
      if (s.isOccupied) {
        backColor = "#475569";
        cushionColor = "#334155";
        headColor = "#64748b";
        armColor = "#1e293b";
        strokeColor = "rgba(148, 163, 184, 0.35)";
      } else if (s.isSelected) {
        backColor = "#2563eb";
        cushionColor = "#1d4ed8";
        headColor = "#60a5fa";
        armColor = "#1e40af";
        strokeColor = "#bfdbfe";
      } else {
        backColor = s.isHovered ? "#22c55e" : "#10b981";
        cushionColor = "#047857";
        headColor = s.isVip ? "#fbbf24" : "#34d399";
        armColor = "#064e3b";
        strokeColor = s.isHovered ? "#bbf7d0" : "#6ee7b7";
      }

      ctx.save();
      if (s.isSelected) {
        ctx.shadowColor = `rgba(59, 130, 246, ${0.75 + pulse * 0.25})`;
        ctx.shadowBlur = 20;
      } else if (s.isHovered && !s.isOccupied) {
        ctx.shadowColor = "rgba(34, 197, 94, 0.85)";
        ctx.shadowBlur = 14;
      }

      drawPolygon([pBL, pBR, pTR, pTL], backColor, strokeColor, s.isSelected ? 1.8 : 1);
      if (pHeadL && pHeadR) {
        drawPolygon([pTL, pTR, pHeadR, pHeadL], headColor, strokeColor, 0.95);
      }
      if (pSeatF1 && pSeatF2) {
        drawPolygon([pBL, pBR, pSeatF2, pSeatF1], cushionColor, strokeColor, 0.95);
      }
      if (armL1 && armL2 && pSeatF1) {
        drawPolygon([pBL, pSeatF1, armL2, armL1], armColor, strokeColor, 0.7);
      }
      if (armR1 && armR2 && pSeatF2) {
        drawPolygon([pBR, pSeatF2, armR2, armR1], armColor, strokeColor, 0.7);
      }
      ctx.restore();

      const seatWidthPx = Math.abs(pBR.sx - pBL.sx);
      if (seatWidthPx >= 10) {
        const cx = (pTL.sx + pBR.sx) * 0.5;
        const cy = (pTL.sy + pBL.sy) * 0.5;
        ctx.font = `700 ${Math.max(7, Math.min(11, seatWidthPx * 0.38))}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = s.isOccupied ? "rgba(226, 232, 240, 0.55)" : "#ffffff";
        ctx.fillText(s.seatId, cx, cy);
      }

      const minX = Math.min(pBL.sx, pTL.sx, pSeatF1 ? pSeatF1.sx : pBL.sx);
      const maxX = Math.max(pBR.sx, pTR.sx, pSeatF2 ? pSeatF2.sx : pBR.sx);
      const minY = Math.min(pHeadL ? pHeadL.sy : pTL.sy, pTR.sy);
      const maxY = Math.max(pBL.sy, pBR.sy, pSeatF1 ? pSeatF1.sy : pBL.sy);
      newHitBoxes.push({
        seatId: s.seatId,
        isOccupied: s.isOccupied,
        minX,
        maxX,
        minY,
        maxY,
      });
    }

    hitBoxes = newHitBoxes.reverse();

    const progressEl = document.getElementById("cinema-3d-progress");
    if (progressEl) {
      const pct = ((tSec % 16) / 16) * 100;
      progressEl.style.width = `${pct.toFixed(1)}%`;
    }
  }

  function findHitSeat(clientX, clientY) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    for (const box of hitBoxes) {
      if (x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY) {
        return box;
      }
    }
    return null;
  }

  function loop(now) {
    if (!isRunning) return;
    if (!startTs) startTs = now;
    if (!isPaused) {
      elapsedSec = (now - startTs) / 1000;
    } else if (lastFrameTs) {
      startTs += now - lastFrameTs;
    }
    lastFrameTs = now;
    drawScene(elapsedSec);
    rafId = window.requestAnimationFrame(loop);
  }

  function updateHudState() {
    const playBtn = document.getElementById("cinema-tour-toggle");
    const statusPill = document.getElementById("cinema-tour-status");
    const zoomPill = document.getElementById("cinema-3d-zoom-label");
    if (playBtn) playBtn.textContent = isPaused ? "▶ Play 3D Tour" : "⏸ Pause";
    if (statusPill) {
      const modeNames = {
        tour: "AUTO-PLAYING • 3D TOUR",
        front: "3D FRONT VIEW",
        side: "3D SIDE VIEW",
        top: "3D TOP VIEW",
      };
      statusPill.textContent = isPaused ? "PAUSED • 3D THEATRE" : modeNames[cameraMode] || "3D THEATRE";
    }
    if (zoomPill) zoomPill.textContent = `${Math.round(userZoom * 100)}%`;
    document.querySelectorAll("[data-cam-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-cam-mode") === cameraMode);
    });
  }

  function bindUiControls() {
    if (listenersBound) return;
    listenersBound = true;

    const playBtn = document.getElementById("cinema-tour-toggle");
    if (playBtn) {
      playBtn.addEventListener("click", () => {
        isPaused = !isPaused;
        updateHudState();
      });
    }

    const rotLeft = document.getElementById("cinema-3d-rot-left");
    const rotRight = document.getElementById("cinema-3d-rot-right");
    const zoomIn = document.getElementById("cinema-3d-zoom-in");
    const zoomOut = document.getElementById("cinema-3d-zoom-out");
    const resetBtn = document.getElementById("cinema-3d-reset");

    if (rotLeft) {
      rotLeft.addEventListener("click", () => {
        userYawOffset = Math.max(-0.85, userYawOffset - 0.22);
      });
    }
    if (rotRight) {
      rotRight.addEventListener("click", () => {
        userYawOffset = Math.min(0.85, userYawOffset + 0.22);
      });
    }
    if (zoomIn) {
      zoomIn.addEventListener("click", () => {
        userZoom = Math.min(1.4, Number((userZoom + 0.12).toFixed(2)));
        updateHudState();
      });
    }
    if (zoomOut) {
      zoomOut.addEventListener("click", () => {
        userZoom = Math.max(0.76, Number((userZoom - 0.12).toFixed(2)));
        updateHudState();
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        cameraMode = "tour";
        userYawOffset = 0;
        userZoom = 1;
        isPaused = false;
        updateHudState();
      });
    }

    document.querySelectorAll("[data-cam-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        cameraMode = btn.getAttribute("data-cam-mode") || "tour";
        updateHudState();
      });
    });

    if (canvas) {
      canvas.addEventListener("mousedown", (e) => {
        pointerDown = true;
        pointerMoved = false;
        lastPointerX = e.clientX;
      });
      window.addEventListener("mouseup", () => {
        pointerDown = false;
      });
      canvas.addEventListener("mousemove", (e) => {
        if (pointerDown) {
          const dx = e.clientX - lastPointerX;
          if (Math.abs(dx) > 3) pointerMoved = true;
          lastPointerX = e.clientX;
          userYawOffset = Math.max(-0.9, Math.min(0.9, userYawOffset + dx * 0.006));
          canvas.style.cursor = "grabbing";
          return;
        }
        const hit = findHitSeat(e.clientX, e.clientY);
        hoveredSeatId = hit ? hit.seatId : null;
        canvas.style.cursor = hit && !hit.isOccupied ? "pointer" : "grab";
      });
      canvas.addEventListener("mouseleave", () => {
        hoveredSeatId = null;
        pointerDown = false;
        canvas.style.cursor = "default";
      });
      canvas.addEventListener("click", (e) => {
        if (pointerMoved) {
          pointerMoved = false;
          return;
        }
        const hit = findHitSeat(e.clientX, e.clientY);
        if (hit && !hit.isOccupied && contextGetter) {
          const info = contextGetter();
          if (typeof info.onToggleSeat === "function") {
            info.onToggleSeat(hit.seatId);
          }
        }
      });
    }
  }

  function start(getContextFn) {
    canvas = document.getElementById("cinema-3d-canvas");
    if (!canvas) return;
    ctx = canvas.getContext("2d");
    contextGetter = getContextFn;
    bindUiControls();

    if (!isRunning) {
      isRunning = true;
      isPaused = false;
      cameraMode = "tour";
      userYawOffset = 0;
      userZoom = 1;
      curCam = null;
      startTs = 0;
      lastFrameTs = 0;
      elapsedSec = 0;
      updateHudState();
      rafId = window.requestAnimationFrame(loop);
    } else {
      updateHudState();
    }
  }

  function stop() {
    isRunning = false;
    hoveredSeatId = null;
    pointerDown = false;
    curCam = null;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function setMode(mode) {
    cameraMode = mode || "tour";
    updateHudState();
  }

  window.IMoviesCinema3D = {
    start,
    stop,
    setMode,
  };
})();
