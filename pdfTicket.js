(() => {
  // Deterministic 21x21 QR-style verification matrix seeded by booking payload
  function buildQrMatrix(text) {
    const size = 21;
    const grid = Array.from({ length: size }, () => Array(size).fill(false));

    function drawFinder(r0, c0) {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = border || inner;
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing lines
    for (let i = 8; i < size - 8; i++) {
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }

    // Hash payload deterministically into data modules
    let h = 2166136261;
    const str = String(text || "IMOVIES");
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const inTopLeft = r < 8 && c < 8;
        const inTopRight = r < 8 && c >= size - 8;
        const inBottomLeft = r >= size - 8 && c < 8;
        if (inTopLeft || inTopRight || inBottomLeft || r === 6 || c === 6) continue;
        h ^= (r * 31 + c * 17) & 0xff;
        h = Math.imul(h, 16777619);
        grid[r][c] = ((h >>> 16) & 1) === 1;
      }
    }
    return grid;
  }

  function renderQrSvg(payload, px = 84) {
    const matrix = buildQrMatrix(payload);
    const n = matrix.length;
    const cell = 4;
    const pad = 8;
    const total = n * cell + pad * 2;
    let rects = "";
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) {
          rects += `<rect x="${pad + c * cell}" y="${pad + r * cell}" width="${cell}" height="${cell}" fill="#090a0f"/>`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${total} ${total}" style="background:#ffffff;border-radius:8px;display:block;">${rects}</svg>`;
  }

  function buildPdfFromJpegDataUrl(dataUrl, imgW, imgH) {
    const base64 = dataUrl.split(",")[1];
    const binStr = atob(base64);
    const imgBytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      imgBytes[i] = binStr.charCodeAt(i);
    }

    // A4 portrait points: 595 x 842; center ticket image neatly
    const pageW = 595;
    const pageH = 842;
    const drawW = 515;
    const drawH = Math.round((drawW * imgH) / imgW);
    const x = Math.round((pageW - drawW) / 2);
    const y = Math.round(pageH - drawH - 40);

    const enc = new TextEncoder();
    const parts = [];
    const offsets = [];
    let byteLen = 0;

    function pushStr(s) {
      const b = enc.encode(s);
      parts.push(b);
      byteLen += b.length;
    }

    function pushBytes(b) {
      parts.push(b);
      byteLen += b.length;
    }

    pushStr("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n");

    const streamContent = `q\n${drawW} 0 0 ${drawH} ${x} ${y} cm\n/Im0 Do\nQ\n`;

    offsets.push(byteLen);
    pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

    offsets.push(byteLen);
    pushStr("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");

    offsets.push(byteLen);
    pushStr(
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>\nendobj\n`
    );

    offsets.push(byteLen);
    pushStr(`4 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}endstream\nendobj\n`);

    offsets.push(byteLen);
    pushStr(
      `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`
    );
    pushBytes(imgBytes);
    pushStr("\nendstream\nendobj\n");

    const xrefStart = byteLen;
    pushStr(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
    for (const off of offsets) {
      pushStr(`${String(off).padStart(10, "0")} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);

    return new Blob(parts, { type: "application/pdf" });
  }

  function downloadTicketPdf(booking) {
    const canvas = document.createElement("canvas");
    const W = 900;
    const H = 1180;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    // Dark luxury card background
    ctx.fillStyle = "#0b0e18";
    ctx.fillRect(0, 0, W, H);

    // Top gradient banner
    const grad = ctx.createLinearGradient(0, 0, W, 220);
    grad.addColorStop(0, "#1b1464");
    grad.addColorStop(0.5, "#e50914");
    grad.addColorStop(1, "#f5b742");
    ctx.fillStyle = grad;
    ctx.fillRect(36, 36, W - 72, 190);

    // Brand & Title
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 40px Segoe UI, sans-serif";
    ctx.fillText("IMOVIES • CONFIRMED E-TICKET", 64, 102);

    ctx.font = "bold 30px Segoe UI, sans-serif";
    ctx.fillStyle = "#fef08a";
    ctx.fillText(String(booking.movieTitle || "Movie Ticket"), 64, 152);

    ctx.font = "20px Segoe UI, sans-serif";
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(String(booking.theaterName || "IMOVIES Multiplex"), 64, 192);

    // Confirmation badge
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(W - 270, 68, 206, 56);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 26px monospace";
    ctx.fillText(String(booking.confirmationCode || "IMV-TICKET"), W - 250, 105);

    // Details section
    ctx.fillStyle = "#121627";
    ctx.fillRect(36, 248, W - 72, 520);
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 248, W - 72, 520);

    const rows = [
      ["Booking Holder", booking.userName || "Guest"],
      ["Theater", booking.theaterName || "IMOVIES Theater"],
      ["Screen & Format", `${booking.screen || ""} (${booking.format || "2D"})`],
      ["Show Date & Time", `${booking.date || ""} • ${booking.showtimeLabel || ""}`],
      ["Reserved Seats", (booking.seats || []).join(", ") || "—"],
      [
        "Snacks Ordered",
        Array.isArray(booking.snacks) && booking.snacks.length
          ? booking.snacks.map((s) => `${s.name} x${s.qty}`).join(", ")
          : "None",
      ],
      ["Tickets Subtotal", `INR ${Number(booking.ticketSubtotal || 0).toFixed(2)}`],
      ["Snacks Subtotal", `INR ${Number(booking.snacksSubtotal || 0).toFixed(2)}`],
      ["Convenience Fee", `INR ${Number(booking.convenienceFee || 0).toFixed(2)}`],
      ["GST (3%)", `INR ${Number(booking.gstAmount || 0).toFixed(2)}`],
      ["Total Paid", `INR ${Number(booking.totalAmount || 0).toFixed(2)}`],
      ["Payment Gateway", `${booking.gateway || "Razorpay"} (${booking.paymentMethod || "UPI"})`],
      ["Transaction ID", booking.transactionId || booking.id || "—"],
    ];

    let ry = 294;
    for (const [label, val] of rows) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "18px Segoe UI, sans-serif";
      ctx.fillText(label, 64, ry);

      ctx.fillStyle = label === "Total Paid" ? "#f5b742" : "#f8fafc";
      ctx.font = label === "Total Paid" ? "bold 22px Segoe UI, sans-serif" : "bold 19px Segoe UI, sans-serif";
      const safeVal = String(val).slice(0, 48);
      ctx.fillText(safeVal, 310, ry);
      ry += 35;
    }

    // Verification QR Box at bottom
    ctx.fillStyle = "#14182b";
    ctx.fillRect(36, 792, W - 72, 340);
    ctx.strokeRect(36, 792, W - 72, 340);

    const qrPayload = booking.qrPayload || `${booking.confirmationCode}|${booking.movieTitle}`;
    const matrix = buildQrMatrix(qrPayload);
    const cell = 10;
    const qrPx = matrix.length * cell + 24;
    const qx = 68;
    const qy = 842;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(qx, qy, qrPx, qrPx);
    ctx.fillStyle = "#090a0f";
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix.length; c++) {
        if (matrix[r][c]) {
          ctx.fillRect(qx + 12 + c * cell, qy + 12 + r * cell, cell, cell);
        }
      }
    }

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 24px Segoe UI, sans-serif";
    ctx.fillText("ENTRY VERIFICATION QR CODE", 330, 888);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "18px Segoe UI, sans-serif";
    ctx.fillText("Present this QR code at the cinema entrance scanner.", 330, 928);
    ctx.fillText(`Code: ${booking.confirmationCode}`, 330, 965);
    ctx.fillText(`Razorpay Ref: ${booking.transactionId || "Confirmed"}`, 330, 1000);
    ctx.fillStyle = "#10b981";
    ctx.font = "bold 20px Segoe UI, sans-serif";
    ctx.fillText(`STATUS: ${String(booking.status || "CONFIRMED").toUpperCase()}`, 330, 1048);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.94);
    const pdfBlob = buildPdfFromJpegDataUrl(dataUrl, W, H);
    const url = URL.createObjectURL(pdfBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `IMOVIES-Ticket-${booking.confirmationCode || "E-Ticket"}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  window.IMoviesTicketPdf = {
    buildQrMatrix,
    renderQrSvg,
    buildPdfFromJpegDataUrl,
    downloadTicketPdf,
  };
})();
