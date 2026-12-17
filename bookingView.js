(() => {
  const ROWS = ["A", "B", "C", "D", "E", "F", "G"];
  const SEATS_PER_ROW = 10;

  const { escapeHtml, formatINR, resolveAssetUrl, getPosterSrc, getFallbackSrc } = window.IMoviesUI;
  const { VIP_ROWS, state, calculatePricing, getSelectedSnacksList } = window.IMoviesState;
  const DateUtil = window.IMoviesDate;

  function renderTheaterSelect(onChangeTheater) {
    const sel = document.getElementById("booking-theater-select");
    if (!sel) return;
    const theaters = state.theaters || [];
    if (!theaters.length) {
      sel.innerHTML = `<option value="default">IMOVIES Multiplex</option>`;
      return;
    }
    if (!state.bookingTheaterId) {
      state.bookingTheaterId =
        state.activeTheaterId && state.activeTheaterId !== "all" ? state.activeTheaterId : theaters[0].id;
    }
    sel.innerHTML = theaters
      .map(
        (t) =>
          `<option value="${escapeHtml(t.id)}"${t.id === state.bookingTheaterId ? " selected" : ""}>${escapeHtml(t.name)}</option>`
      )
      .join("");
    sel.onchange = () => onChangeTheater(sel.value);
  }

  function renderModalDatePills(onSelectDate) {
    const pillsEl = document.getElementById("modal-date-pills");
    const dateInput = document.getElementById("booking-date");
    if (!pillsEl || !DateUtil) return;

    const todayISO = DateUtil.getTodayISO();
    if (!state.selectedDate || DateUtil.isPastDateISO(state.selectedDate)) {
      state.selectedDate = todayISO;
    }

    const quickOptions = DateUtil.getQuickDateOptions();
    const isCustomUpcoming = !quickOptions.some((o) => o.iso === state.selectedDate);

    pillsEl.innerHTML =
      quickOptions
        .map(
          (opt) => `
      <button type="button" class="date-pill${state.selectedDate === opt.iso ? " active" : ""}" data-modal-date="${escapeHtml(opt.iso)}">
        <span class="dp-tag">${escapeHtml(opt.label)}</span>
        <span class="dp-main">${escapeHtml(opt.dayNum)} ${escapeHtml(opt.month)}</span>
        <span class="dp-sub">${escapeHtml(opt.weekday)}</span>
      </button>
    `
        )
        .join("") +
      (isCustomUpcoming
        ? `<button type="button" class="date-pill active" data-modal-date="${escapeHtml(state.selectedDate)}">
             <span class="dp-tag">Advance Date</span>
             <span class="dp-main">${escapeHtml(DateUtil.formatDisplayDate(state.selectedDate))}</span>
             <span class="dp-sub">Upcoming Show</span>
           </button>`
        : "");

    if (dateInput) {
      dateInput.min = todayISO;
      dateInput.value = state.selectedDate;
      dateInput.onchange = () => onSelectDate(dateInput.value);
    }

    pillsEl.querySelectorAll("[data-modal-date]").forEach((btn) => {
      btn.addEventListener("click", () => onSelectDate(btn.getAttribute("data-modal-date")));
    });
  }

  function renderShowtimes(onSelectShowtime) {
    const movie = state.activeMovie;
    const container = document.getElementById("modal-showtimes");
    const availMap = movie.availabilityByShowtime || {};
    container.innerHTML = movie.showtimes
      .map((st) => {
        const info = availMap[st.id];
        const occ = (movie.occupiedByShowtime && movie.occupiedByShowtime[st.id]) || [];
        const total = info ? info.totalSeats : 70;
        const avail = info ? info.availableSeats : Math.max(0, total - occ.length);
        const badgeClass = avail === 0 ? "full" : avail <= 25 ? "fast" : "open";
        const badgeText = avail === 0 ? "Sold Out" : `${avail}/${total} seats`;
        return `
      <button type="button" class="showtime-pill${st.id === state.activeShowtimeId ? " active" : ""}" data-showtime="${escapeHtml(st.id)}">
        <strong>${escapeHtml(st.time)}</strong>
        <span>${escapeHtml(st.screen)}</span>
        <span class="avail-badge ${badgeClass}">${escapeHtml(badgeText)}</span>
      </button>
    `;
      })
      .join("");

    container.querySelectorAll("[data-showtime]").forEach((btn) => {
      btn.addEventListener("click", () => onSelectShowtime(btn.getAttribute("data-showtime")));
    });
  }

  const stageCamera = {
    rx: 24,
    ry: 0,
    zoom: 1,
    is3d: true,
    mode: "front", // "front" | "side" | "top"
    wired: false,
    renderedKey: "",
  };

  function applyStageCamera(overrideRx, overrideRy) {
    const grid = document.getElementById("seat-grid");
    if (!grid) return;
    const rx = typeof overrideRx === "number" ? overrideRx : stageCamera.rx;
    const ry = typeof overrideRy === "number" ? overrideRy : stageCamera.ry;
    grid.style.setProperty("--stage-rx", `${rx.toFixed(1)}deg`);
    grid.style.setProperty("--stage-ry", `${ry.toFixed(1)}deg`);
    grid.style.setProperty("--stage-zoom", String(stageCamera.zoom));

    const zoomLabel = document.getElementById("seat-zoom-label");
    if (zoomLabel) zoomLabel.textContent = `${Math.round(stageCamera.zoom * 100)}%`;

    const view3dBtn = document.getElementById("seat-view-3d");
    const viewSideBtn = document.getElementById("seat-view-side");
    const view2dBtn = document.getElementById("seat-view-2d");
    if (view3dBtn) view3dBtn.classList.toggle("active", stageCamera.mode === "front");
    if (viewSideBtn) viewSideBtn.classList.toggle("active", stageCamera.mode === "side");
    if (view2dBtn) view2dBtn.classList.toggle("active", stageCamera.mode === "top");
  }

  function wireStageControls() {
    if (stageCamera.wired) return;
    stageCamera.wired = true;

    const view3dBtn = document.getElementById("seat-view-3d");
    const viewSideBtn = document.getElementById("seat-view-side");
    const view2dBtn = document.getElementById("seat-view-2d");
    const rotLeftBtn = document.getElementById("seat-rot-left");
    const rotRightBtn = document.getElementById("seat-rot-right");
    const rotResetBtn = document.getElementById("seat-rot-reset");
    const zoomInBtn = document.getElementById("seat-zoom-in");
    const zoomOutBtn = document.getElementById("seat-zoom-out");
    const viewport = document.getElementById("seat-stage-viewport");

    if (view3dBtn) {
      view3dBtn.addEventListener("click", () => {
        stageCamera.is3d = true;
        stageCamera.mode = "front";
        stageCamera.rx = 24;
        stageCamera.ry = 0;
        applyStageCamera();
      });
    }
    if (viewSideBtn) {
      viewSideBtn.addEventListener("click", () => {
        stageCamera.is3d = true;
        stageCamera.mode = "side";
        stageCamera.rx = 26;
        stageCamera.ry = -20;
        applyStageCamera();
      });
    }
    if (view2dBtn) {
      view2dBtn.addEventListener("click", () => {
        stageCamera.is3d = false;
        stageCamera.mode = "top";
        stageCamera.rx = 0;
        stageCamera.ry = 0;
        applyStageCamera();
      });
    }
    if (rotLeftBtn) {
      rotLeftBtn.addEventListener("click", () => {
        stageCamera.is3d = true;
        stageCamera.mode = "side";
        if (stageCamera.rx === 0) stageCamera.rx = 24;
        stageCamera.ry = Math.max(-28, stageCamera.ry - 10);
        applyStageCamera();
      });
    }
    if (rotRightBtn) {
      rotRightBtn.addEventListener("click", () => {
        stageCamera.is3d = true;
        stageCamera.mode = "side";
        if (stageCamera.rx === 0) stageCamera.rx = 24;
        stageCamera.ry = Math.min(28, stageCamera.ry + 10);
        applyStageCamera();
      });
    }
    if (rotResetBtn) {
      rotResetBtn.addEventListener("click", () => {
        stageCamera.is3d = true;
        stageCamera.mode = "front";
        stageCamera.rx = 24;
        stageCamera.ry = 0;
        stageCamera.zoom = 1;
        applyStageCamera();
      });
    }
    if (zoomInBtn) {
      zoomInBtn.addEventListener("click", () => {
        stageCamera.zoom = Math.min(1.28, Number((stageCamera.zoom + 0.1).toFixed(2)));
        applyStageCamera();
      });
    }
    if (zoomOutBtn) {
      zoomOutBtn.addEventListener("click", () => {
        stageCamera.zoom = Math.max(0.82, Number((stageCamera.zoom - 0.1).toFixed(2)));
        applyStageCamera();
      });
    }
    if (viewport) {
      viewport.addEventListener("mousemove", (e) => {
        if (!stageCamera.is3d) return;
        const rect = viewport.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        applyStageCamera(stageCamera.rx - ny * 6, stageCamera.ry + nx * 8);
      });
      viewport.addEventListener("mouseleave", () => {
        applyStageCamera();
      });
    }
  }

  function getIdleHoverText() {
    if (state.selectedSeats.length) {
      return `Selected ${state.selectedSeats.length} seat${state.selectedSeats.length === 1 ? "" : "s"}: ${state.selectedSeats.join(", ")}`;
    }
    return "Hover or tap any green seat to preview & select in 3D";
  }

  let lastSeatToggleCb = null;

  function renderSeatGrid(onToggleSeat) {
    lastSeatToggleCb = onToggleSeat;
    wireStageControls();
    const movie = state.activeMovie;
    const occupied = new Set((movie.occupiedByShowtime && movie.occupiedByShowtime[state.activeShowtimeId]) || []);
    const grid = document.getElementById("seat-grid");
    const hoverInfo = document.getElementById("seat-hover-info");
    if (!grid || !movie) return;

    if (window.IMoviesCinema3D && typeof window.IMoviesCinema3D.start === "function") {
      window.IMoviesCinema3D.start(() => ({
        movieTitle: state.activeMovie ? state.activeMovie.title : "IMOVIES 3D",
        selected: new Set(state.selectedSeats),
        occupied: new Set(
          (state.activeMovie &&
            state.activeMovie.occupiedByShowtime &&
            state.activeMovie.occupiedByShowtime[state.activeShowtimeId]) ||
            []
        ),
        onToggleSeat: (seatId) => lastSeatToggleCb && lastSeatToggleCb(seatId),
      }));
    }

    const occKey = Array.from(occupied).sort().join(",");
    const gridKey = `${movie.id}|${state.activeShowtimeId || ""}|${state.selectedDate || ""}|${occKey}`;

    if (hoverInfo) hoverInfo.textContent = getIdleHoverText();

    // Update selection classes in place when the same showtime layout is already rendered
    // so CSS 3D transitions animate smoothly on select and deselect.
    if (stageCamera.renderedKey === gridKey && grid.querySelectorAll("[data-seat]").length === ROWS.length * SEATS_PER_ROW) {
      grid.querySelectorAll("[data-seat]").forEach((btn) => {
        const seatId = btn.getAttribute("data-seat");
        const isSelected = state.selectedSeats.includes(seatId);
        btn.classList.toggle("selected", isSelected);
        btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
      });
      applyStageCamera();
      return;
    }

    stageCamera.renderedKey = gridKey;
    grid.innerHTML = ROWS.map((row, rowIdx) => {
      const isVip = VIP_ROWS.has(row);
      const seatsHtml = [];
      for (let num = 1; num <= SEATS_PER_ROW; num++) {
        if (num === 6) seatsHtml.push('<span class="seat-gap" aria-hidden="true"></span>');
        const seatId = `${row}${num}`;
        const isOccupied = occupied.has(seatId);
        const isSelected = state.selectedSeats.includes(seatId);
        const classes = ["seat"];
        if (isVip) classes.push("vip");
        if (isOccupied) classes.push("occupied");
        if (isSelected) classes.push("selected");
        seatsHtml.push(
          `<button type="button" class="${classes.join(" ")}" data-seat="${seatId}" aria-pressed="${
            isSelected ? "true" : "false"
          }" ${isOccupied ? "disabled" : ""} title="${seatId}${isVip ? " (VIP Recliner)" : ""}">${seatId}</button>`
        );
      }
      return `
        <div class="seat-row" style="--row-index: ${rowIdx};">
          <span class="row-label">${row}</span>
          ${seatsHtml.join("")}
          <span class="row-label">${row}</span>
        </div>
      `;
    }).join("");

    grid.querySelectorAll("[data-seat]").forEach((btn) => {
      const seatId = btn.getAttribute("data-seat");
      btn.addEventListener("click", () => onToggleSeat(seatId));
      const showPreview = () => {
        if (!hoverInfo) return;
        const isVip = VIP_ROWS.has(seatId[0]);
        const tierLabel = isVip ? "VIP Recliner" : "Standard";
        const seatPrice = isVip ? movie.vipPrice : movie.price;
        const isOcc = occupied.has(seatId);
        if (isOcc) {
          hoverInfo.textContent = `Seat ${seatId} • Already Booked`;
        } else {
          const isSel = state.selectedSeats.includes(seatId);
          hoverInfo.textContent = `Seat ${seatId} • ${tierLabel} (${formatINR(seatPrice)}) • ${
            isSel ? "Selected (click to remove)" : "Available (click to select)"
          }`;
        }
      };
      btn.addEventListener("mouseenter", showPreview);
      btn.addEventListener("focus", showPreview);
      btn.addEventListener("mouseleave", () => {
        if (hoverInfo) hoverInfo.textContent = getIdleHoverText();
      });
    });

    applyStageCamera();
  }

  function renderSnacksGrid(onChangeSnackQty) {
    const grid = document.getElementById("snacks-grid");
    const badge = document.getElementById("snacks-count-badge");
    if (!grid) return;

    const totalQty = getSelectedSnacksList().reduce((sum, s) => sum + s.qty, 0);
    if (badge) badge.textContent = `${totalQty} item${totalQty === 1 ? "" : "s"}`;

    grid.innerHTML = (state.snacks || [])
      .map((snack) => {
        const qty = Number(state.selectedSnacks[snack.id] || 0);
        return `
        <div class="snack-card" style="--snack-color: ${escapeHtml(snack.color || "#f59e0b")};">
          <div class="snack-head">
            <strong>${escapeHtml(snack.name)}</strong>
            <span class="pill" style="padding: 2px 7px; font-size: 0.68rem;">${escapeHtml(snack.tag || snack.category)}</span>
          </div>
          <p class="snack-desc">${escapeHtml(snack.description)}</p>
          <div class="snack-footer">
            <strong style="color: var(--accent-gold); font-size: 0.9rem;">${formatINR(snack.price)}</strong>
            <div class="snack-qty-controls">
              <button type="button" class="snack-qty-btn" data-snack-dec="${escapeHtml(snack.id)}" aria-label="Decrease ${escapeHtml(snack.name)}">−</button>
              <span style="min-width: 16px; text-align: center; font-weight: 700;">${qty}</span>
              <button type="button" class="snack-qty-btn" data-snack-inc="${escapeHtml(snack.id)}" aria-label="Increase ${escapeHtml(snack.name)}">+</button>
            </div>
          </div>
        </div>
      `;
      })
      .join("");

    grid.querySelectorAll("[data-snack-inc]").forEach((btn) => {
      btn.addEventListener("click", () => onChangeSnackQty(btn.getAttribute("data-snack-inc"), 1));
    });
    grid.querySelectorAll("[data-snack-dec]").forEach((btn) => {
      btn.addEventListener("click", () => onChangeSnackQty(btn.getAttribute("data-snack-dec"), -1));
    });
  }

  function renderPaymentFields(onSelectUpiApp) {
    const container = document.getElementById("payment-fields");
    document.querySelectorAll("[data-pay-method]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-pay-method") === state.paymentMethod);
    });

    if (state.paymentMethod === "Razorpay") {
      const qrSrc = resolveAssetUrl("images/payment-qr.jpg");
      container.innerHTML = `
        <div class="qr-payment-card">
          <div class="qr-image-frame">
            <img src="${escapeHtml(qrSrc)}" alt="PhonePe Scan & Pay QR Code" />
          </div>
          <div style="font-size: 0.78rem; color: var(--text-secondary);">
            <span class="razorpay-badge">Razorpay Gateway • PhonePe QR</span>
            <strong style="display: block; color: var(--text-primary); margin-bottom: 4px;">Scan & Pay via PhonePe / Any UPI</strong>
            <span>Scan the QR above or click Pay below to complete Razorpay instant checkout.</span>
          </div>
        </div>
        <input id="pay-rzp-ref" type="text" placeholder="Optional UPI Ref / Note (e.g. Paid via PhonePe)" />
      `;
    } else if (state.paymentMethod === "UPI") {
      const apps = ["PhonePe", "GPay", "Paytm", "BHIM"];
      const qrSrc = resolveAssetUrl("images/payment-qr.jpg");
      container.innerHTML = `
        <div class="upi-apps">
          ${apps
            .map(
              (app) =>
                `<button type="button" class="upi-chip${state.upiApp === app ? " active" : ""}" data-upi-app="${app}">${app}</button>`
            )
            .join("")}
        </div>
        <div class="qr-payment-card" style="padding: 8px 10px;">
          <div class="qr-image-frame" style="width: 72px; height: 72px;">
            <img src="${escapeHtml(qrSrc)}" alt="UPI QR" />
          </div>
          <div style="flex: 1;">
            <input id="pay-upi-id" type="text" placeholder="Enter UPI ID (e.g. aarav@ybl)" value="aarav@ybl" />
          </div>
        </div>
      `;
      container.querySelectorAll("[data-upi-app]").forEach((chip) => {
        chip.addEventListener("click", () => onSelectUpiApp(chip.getAttribute("data-upi-app")));
      });
    } else if (state.paymentMethod === "Card") {
      container.innerHTML = `
        <input id="pay-card-num" type="text" maxlength="19" placeholder="Card Number (e.g. 4532 8810 2231 4242)" value="4532 8810 2231 4242" />
        <div class="form-row-2">
          <input id="pay-card-exp" type="text" maxlength="5" placeholder="MM/YY" value="08/29" />
          <input id="pay-card-cvv" type="password" maxlength="4" placeholder="CVV" value="786" />
        </div>
      `;
    } else if (state.paymentMethod === "Net Banking") {
      container.innerHTML = `
        <select id="pay-bank">
          <option value="HDFC Bank">HDFC Bank</option>
          <option value="ICICI Bank">ICICI Bank</option>
          <option value="State Bank of India">State Bank of India (SBI)</option>
          <option value="Axis Bank">Axis Bank</option>
          <option value="Kotak Mahindra Bank">Kotak Mahindra Bank</option>
        </select>
      `;
    } else {
      container.innerHTML = `
        <select id="pay-wallet">
          <option value="PhonePe Wallet">PhonePe Wallet</option>
          <option value="Paytm Wallet">Paytm Wallet</option>
          <option value="Amazon Pay Balance">Amazon Pay Balance</option>
          <option value="IMOVIES Pay Credits">IMOVIES Pay Credits</option>
        </select>
      `;
    }
  }

  function updateSummary() {
    const movie = state.activeMovie;
    const st = movie.showtimes.find((s) => s.id === state.activeShowtimeId);
    const { subtotal, snacksSubtotal, fee, gstAmount, total } = calculatePricing(movie, state.selectedSeats);

    document.getElementById("summary-showtime").textContent = st ? `${st.time} (${st.format})` : "—";
    document.getElementById("summary-seats").textContent = state.selectedSeats.length
      ? state.selectedSeats.join(", ")
      : "None";
    document.getElementById("summary-subtotal").textContent = formatINR(subtotal);
    document.getElementById("summary-snacks").textContent = formatINR(snacksSubtotal);
    document.getElementById("summary-fee").textContent = formatINR(fee);
    document.getElementById("summary-gst").textContent = formatINR(gstAmount);
    document.getElementById("summary-total").textContent = formatINR(total);

    const authNotice = document.getElementById("booking-auth-notice");
    const confirmBtn = document.getElementById("confirm-booking-btn");

    if (!state.user) {
      authNotice.style.display = "block";
      authNotice.innerHTML = `Please <a href="login.html" style="text-decoration: underline; color: #fff;">sign in</a> or <a href="register.html" style="text-decoration: underline; color: #fff;">register</a> to issue e-tickets.`;
    } else {
      authNotice.style.display = "none";
    }

    confirmBtn.disabled = state.selectedSeats.length === 0;
    confirmBtn.textContent = state.user
      ? `Pay ${formatINR(total)} via Razorpay`
      : "Sign In to Pay & Book";
  }

  function openModal(movie) {
    document.getElementById("modal-movie-title").textContent = movie.title;
    document.getElementById("modal-movie-meta").textContent = `${movie.language} • ${movie.duration}`;
    const modalThumb = document.getElementById("modal-poster-thumb");
    const posterSrc = getPosterSrc(movie);
    if (posterSrc) {
      modalThumb.src = posterSrc;
      modalThumb.alt = `${movie.title} poster`;
      modalThumb.onerror = () => {
        modalThumb.onerror = null;
        modalThumb.src = getFallbackSrc(movie);
      };
      modalThumb.style.display = "block";
    } else {
      modalThumb.style.display = "none";
    }
    document.getElementById("legend-std-price").textContent = movie.price;
    document.getElementById("legend-vip-price").textContent = movie.vipPrice;

    const dateInput = document.getElementById("booking-date");
    const today = DateUtil ? DateUtil.getTodayISO() : new Date().toISOString().slice(0, 10);
    dateInput.min = today;
    dateInput.value = state.selectedDate && (!DateUtil || !DateUtil.isPastDateISO(state.selectedDate))
      ? state.selectedDate
      : today;

    stageCamera.renderedKey = "";
    stageCamera.rx = 24;
    stageCamera.ry = 0;
    stageCamera.zoom = 1;
    stageCamera.is3d = true;
    stageCamera.mode = "front";
    wireStageControls();
    applyStageCamera();

    document.getElementById("booking-modal-backdrop").classList.add("open");
  }

  function closeModal() {
    if (window.IMoviesCinema3D && typeof window.IMoviesCinema3D.stop === "function") {
      window.IMoviesCinema3D.stop();
    }
    document.getElementById("booking-modal-backdrop").classList.remove("open");
  }

  window.IMoviesBookingView = {
    renderTheaterSelect,
    renderModalDatePills,
    renderShowtimes,
    renderSeatGrid,
    renderSnacksGrid,
    renderPaymentFields,
    updateSummary,
    openModal,
    closeModal,
  };
})();
