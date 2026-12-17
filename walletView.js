(() => {
  const { escapeHtml, formatINR, resolveAssetUrl } = window.IMoviesUI;
  const { state } = window.IMoviesState;
  const TicketPdf = window.IMoviesTicketPdf;

  function renderTickets(onCancelBooking, onDownloadPdf) {
    const container = document.getElementById("tickets-container");
    if (!state.user) {
      container.innerHTML = `
        <div class="empty-state">
          <h3 style="margin-bottom: 8px; color: var(--text-primary);">Sign in to view your Digital Ticket Wallet</h3>
          <p style="margin-bottom: 18px;">All your confirmed seats, Razorpay receipts, QR verification codes, and PDF tickets appear here.</p>
          <a href="login.html" class="btn btn-primary btn-sm">Sign In Now</a>
          <a href="register.html" class="btn btn-ghost btn-sm" style="margin-left: 8px;">Create Account</a>
        </div>
      `;
      return;
    }

    if (state.bookings.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <h3 style="margin-bottom: 8px; color: var(--text-primary);">No tickets booked yet</h3>
          <p>Pick a movie from Now Showing and choose your seats to get started.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="tickets-grid">
        ${state.bookings
          .map((bk) => {
            const qrPayload =
              bk.qrPayload ||
              `IMOVIES|${bk.confirmationCode}|${bk.movieTitle}|${bk.theaterName || ""}|${(bk.seats || []).join(",")}|${bk.date}|${bk.showtimeLabel}`;
            const qrSvg = TicketPdf ? TicketPdf.renderQrSvg(qrPayload, 78) : "";
            const snacksText =
              Array.isArray(bk.snacks) && bk.snacks.length
                ? bk.snacks.map((s) => `${s.name} x${s.qty}`).join(", ")
                : "None";
            return `
          <article class="ticket-card">
            <div class="ticket-banner" style="background: ${escapeHtml(bk.posterGradient || "linear-gradient(135deg,#1b1464,#ff3366)")};">
              ${
                bk.posterUrl
                  ? `<img class="poster-img" src="${escapeHtml(resolveAssetUrl(bk.posterUrl))}" alt="" onerror="this.onerror=null; this.src='${escapeHtml(resolveAssetUrl(bk.fallbackPoster || ""))}';" />`
                  : ""
              }
              <div>
                <h3 style="font-family: var(--font-display); font-size: 1.2rem;">${escapeHtml(bk.movieTitle)}</h3>
                <p style="font-size: 0.78rem; color: rgba(255,255,255,0.88);">${escapeHtml(bk.theaterName || "IMOVIES Multiplex")}</p>
                <p style="font-size: 0.72rem; color: rgba(255,255,255,0.75);">${escapeHtml(bk.screen)}</p>
              </div>
              <span class="ticket-code">${escapeHtml(bk.confirmationCode)}</span>
            </div>
            <div class="ticket-details">
              <div><span>Date & Time</span><strong>${escapeHtml(bk.date)} • ${escapeHtml(bk.showtimeLabel)}</strong></div>
              <div><span>Seats</span><strong>${escapeHtml(bk.seats.join(", "))}</strong></div>
              <div><span>Snacks</span><strong>${escapeHtml(snacksText)}</strong></div>
              <div><span>GST (3%)</span><strong>${formatINR(bk.gstAmount || 0)}</strong></div>
              <div><span>Total Paid (${escapeHtml(bk.paymentMethod || "Razorpay")})</span><strong>${formatINR(bk.totalAmount)}</strong></div>
              <div><span>Razorpay Ref</span><strong>${escapeHtml(bk.transactionId || bk.id)}</strong></div>
            </div>
            <div class="ticket-qr-row">
              <div style="display: flex; align-items: center; gap: 10px;">
                ${qrSvg}
                <div style="font-size: 0.74rem; color: var(--text-secondary);">
                  <strong style="display: block; color: var(--text-primary);">Entry Verification QR</strong>
                  <span>Scan at cinema gate</span>
                </div>
              </div>
              <button type="button" class="btn btn-gold btn-sm" data-download-pdf="${escapeHtml(bk.id)}">
                Download PDF
              </button>
            </div>
            <div class="ticket-footer">
              <span class="status-badge ${escapeHtml(bk.status)}">${escapeHtml(bk.status)}</span>
              ${
                bk.status === "confirmed"
                  ? `<button type="button" class="btn btn-ghost btn-sm" data-cancel-booking="${escapeHtml(bk.id)}">Cancel Booking</button>`
                  : `<span style="font-size: 0.78rem; color: var(--text-muted);">Seats released</span>`
              }
            </div>
          </article>
        `;
          })
          .join("")}
      </div>
    `;

    container.querySelectorAll("[data-cancel-booking]").forEach((btn) => {
      btn.addEventListener("click", () => onCancelBooking(btn, btn.getAttribute("data-cancel-booking")));
    });
    container.querySelectorAll("[data-download-pdf]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const bk = state.bookings.find((b) => b.id === btn.getAttribute("data-download-pdf"));
        if (bk && onDownloadPdf) onDownloadPdf(bk);
      });
    });
  }

  window.IMoviesWalletView = {
    renderTickets,
  };
})();
