(() => {
  const { escapeHtml, showToast } = window.IMoviesUI;
  const {
    THEME_KEY,
    state,
    calculatePricing,
    getSelectedSnacksList,
    applyCachedPosters,
    hydrateRealPosters,
  } = window.IMoviesState;
  const CatalogView = window.IMoviesCatalogView;
  const BookingView = window.IMoviesBookingView;
  const WalletView = window.IMoviesWalletView;
  const TicketPdf = window.IMoviesTicketPdf;
  const DateUtil = window.IMoviesDate;

  let heroSlideTimer = null;
  const HERO_SLIDE_INTERVAL_MS = 4500;

  function getHeroSlides() {
    return (state.movies || []).slice(0, 6);
  }

  function renderActiveHeroSlide() {
    const slides = getHeroSlides();
    if (!slides.length) return;
    if (state.heroSlideIndex < 0 || state.heroSlideIndex >= slides.length) {
      state.heroSlideIndex = 0;
    }
    CatalogView.renderHero(slides[state.heroSlideIndex], openBookingModal);
    CatalogView.renderHeroSliderDots(slides.length, state.heroSlideIndex, (idx) => {
      goToHeroSlide(idx, true);
    });
  }

  function goToHeroSlide(index, resetTimer = false) {
    const slides = getHeroSlides();
    if (!slides.length) return;
    state.heroSlideIndex = ((index % slides.length) + slides.length) % slides.length;
    renderActiveHeroSlide();
    if (resetTimer) startHeroAutoSlide();
  }

  function nextHeroSlide(resetTimer = false) {
    goToHeroSlide(state.heroSlideIndex + 1, resetTimer);
  }

  function prevHeroSlide(resetTimer = false) {
    goToHeroSlide(state.heroSlideIndex - 1, resetTimer);
  }

  function stopHeroAutoSlide() {
    if (heroSlideTimer) {
      clearInterval(heroSlideTimer);
      heroSlideTimer = null;
    }
  }

  function startHeroAutoSlide() {
    stopHeroAutoSlide();
    if (getHeroSlides().length <= 1) return;
    heroSlideTimer = setInterval(() => {
      nextHeroSlide(false);
    }, HERO_SLIDE_INTERVAL_MS);
  }

  function renderReReleasesView() {
    CatalogView.renderReReleases({
      onBook: openBookingModal,
      onToggleSelect: handleToggleReReleaseSelect,
      onRemove: handleRemoveReRelease,
    });
  }

  async function handleToggleReReleaseSelect(movieId, forceSelected) {
    if (!movieId) return;
    try {
      const updated = await window.IMoviesAPI.selectReRelease(movieId, forceSelected);
      state.reReleases = state.reReleases.map((m) => (m.id === movieId ? { ...m, selected: updated.selected } : m));
      renderReReleasesView();
      showToast(`${updated.selected ? "Selected" : "Deselected"} "${updated.title}" in Re-Release Movies.`);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function handleRemoveReRelease(movieId) {
    const target = state.reReleases.find((m) => m.id === movieId);
    if (!target) return;
    try {
      await window.IMoviesAPI.removeReRelease(movieId);
      state.reReleases = state.reReleases.filter((m) => m.id !== movieId);
      renderReReleasesView();
      showToast(`Removed "${target.title}" from Re-Release Movies.`);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function handleClearReReleaseSelection() {
    try {
      state.reReleases = await window.IMoviesAPI.clearReReleaseSelection();
      applyCachedPosters();
      renderReReleasesView();
      showToast("Cleared Re-Release movie selection.");
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function handleRemoveSelectedReReleases() {
    const picked = state.reReleases.filter((m) => m.selected);
    if (!picked.length) return;
    try {
      await Promise.all(picked.map((m) => window.IMoviesAPI.removeReRelease(m.id)));
      const removedIds = new Set(picked.map((m) => m.id));
      state.reReleases = state.reReleases.filter((m) => !removedIds.has(m.id));
      renderReReleasesView();
      showToast(`Removed ${picked.length} selected movie${picked.length === 1 ? "" : "s"} from Re-Release.`);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function refreshCatalog() {
    renderActiveHeroSlide();
    CatalogView.renderUpdatedMoviesScroller(openBookingModal);
    CatalogView.renderTheatersStrip(handleSelectTheater);
    CatalogView.renderDateSelectorBar(handleSelectDate);
    CatalogView.renderGenreChips(handleSelectGenre);
    CatalogView.renderMoviesGrid(catalogHandlers);
    renderReReleasesView();
  }

  async function handleSelectDate(newDate) {
    const todayISO = DateUtil.getTodayISO();
    if (!newDate || DateUtil.isPastDateISO(newDate)) {
      showToast("Past dates cannot be booked. Please select today or an upcoming date.", true);
      state.selectedDate = state.selectedDate && !DateUtil.isPastDateISO(state.selectedDate) ? state.selectedDate : todayISO;
      CatalogView.renderDateSelectorBar(handleSelectDate);
      if (state.activeMovie) {
        BookingView.renderModalDatePills(handleSelectDate);
      }
      return;
    }

    state.selectedDate = newDate;
    state.selectedSeats = [];
    try {
      const [movies, reReleases] = await Promise.all([
        window.IMoviesAPI.fetchMovies(state.selectedDate),
        window.IMoviesAPI.fetchReReleases(state.selectedDate).catch(() => state.reReleases),
      ]);
      state.movies = movies;
      state.reReleases = reReleases;
      applyCachedPosters();
    } catch (err) {
      showToast(err.message, true);
    }

    CatalogView.renderDateSelectorBar(handleSelectDate);
    CatalogView.renderMoviesGrid(catalogHandlers);
    renderReReleasesView();

    if (state.activeMovie) {
      const updated =
        state.movies.find((m) => m.id === state.activeMovie.id) ||
        state.reReleases.find((m) => m.id === state.activeMovie.id);
      if (updated) state.activeMovie = updated;
      BookingView.renderModalDatePills(handleSelectDate);
      BookingView.renderShowtimes(handleSelectShowtime);
      BookingView.renderSeatGrid(handleToggleSeat);
      BookingView.updateSummary();
    }
  }

  function handleSelectTheater(theaterId) {
    state.activeTheaterId = theaterId;
    if (theaterId !== "all") {
      state.bookingTheaterId = theaterId;
    }
    CatalogView.renderTheatersStrip(handleSelectTheater);
  }

  function handleSelectGenre(genre) {
    state.activeGenre = genre;
    CatalogView.renderGenreChips(handleSelectGenre);
    CatalogView.renderMoviesGrid(catalogHandlers);
  }

  function clearSearch() {
    state.searchQuery = "";
    document.getElementById("movie-search").value = "";
    document.getElementById("search-dropdown").classList.remove("open");
    document.getElementById("search-clear-btn").classList.remove("visible");
    CatalogView.renderMoviesGrid(catalogHandlers);
  }

  async function handleRequestMissingMovie(title) {
    document.getElementById("search-dropdown").classList.remove("open");
    try {
      const res = await window.IMoviesAPI.requestMissingMovie(title);
      state.requests = res.requests || [];
      showToast(`Requested "${res.request.title}"! Added to theater wishlist.`);
      CatalogView.renderMoviesGrid(catalogHandlers);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function handleRemoveMovie(movieId) {
    const target = state.movies.find((m) => m.id === movieId);
    if (!target) return;
    try {
      await window.IMoviesAPI.removeMovie(movieId);
      state.movies = await window.IMoviesAPI.fetchMovies();
      applyCachedPosters();
      refreshCatalog();
      showToast(`Removed "${target.title}" from Now Showing.`);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  const catalogHandlers = {
    onBookMovie: (movieId) => openBookingModal(movieId),
    onRemoveMovie: (movieId) => handleRemoveMovie(movieId),
    onAddMovie: (query) => {
      document.getElementById("search-dropdown").classList.remove("open");
      openAddMovieModal(query);
    },
    onRequestMovie: (query) => handleRequestMissingMovie(query),
    onResetFilters: () => {
      state.activeGenre = "All";
      CatalogView.renderGenreChips(handleSelectGenre);
      clearSearch();
    },
    onSuggest: (title) => {
      state.searchQuery = title;
      document.getElementById("movie-search").value = title;
      CatalogView.renderMoviesGrid(catalogHandlers);
    },
    onPickMovie: (movieId) => {
      const picked = state.movies.find((m) => m.id === movieId);
      if (!picked) return;
      state.searchQuery = picked.title;
      document.getElementById("movie-search").value = picked.title;
      document.getElementById("search-dropdown").classList.remove("open");
      CatalogView.renderMoviesGrid(catalogHandlers);
      document.getElementById("movies-section-head").scrollIntoView({ behavior: "smooth", block: "start" });
    },
  };

  function openBookingModal(movieId) {
    const movie = state.movies.find((m) => m.id === movieId) || state.reReleases.find((m) => m.id === movieId);
    if (!movie) return;

    state.activeMovie = movie;
    state.activeShowtimeId = movie.showtimes[0]?.id || null;
    state.selectedSeats = [];
    state.selectedSnacks = {};
    if (state.activeTheaterId && state.activeTheaterId !== "all") {
      state.bookingTheaterId = state.activeTheaterId;
    } else if (!state.bookingTheaterId && state.theaters.length) {
      state.bookingTheaterId = state.theaters[0].id;
    }

    BookingView.openModal(movie);
    BookingView.renderTheaterSelect((theaterId) => {
      state.bookingTheaterId = theaterId;
    });
    BookingView.renderModalDatePills(handleSelectDate);
    BookingView.renderShowtimes(handleSelectShowtime);
    BookingView.renderSeatGrid(handleToggleSeat);
    BookingView.renderSnacksGrid(handleChangeSnackQty);
    BookingView.renderPaymentFields(handleSelectUpiApp);
    BookingView.updateSummary();
  }

  function closeBookingModal() {
    BookingView.closeModal();
    state.activeMovie = null;
    state.selectedSeats = [];
    state.selectedSnacks = {};
  }

  function handleSelectShowtime(showtimeId) {
    state.activeShowtimeId = showtimeId;
    state.selectedSeats = [];
    BookingView.renderShowtimes(handleSelectShowtime);
    BookingView.renderSeatGrid(handleToggleSeat);
    BookingView.updateSummary();
  }

  function handleToggleSeat(seatId) {
    const idx = state.selectedSeats.indexOf(seatId);
    if (idx >= 0) {
      state.selectedSeats.splice(idx, 1);
    } else {
      if (state.selectedSeats.length >= 8) {
        return showToast("You can reserve up to 8 seats per booking.", true);
      }
      state.selectedSeats.push(seatId);
    }
    state.selectedSeats.sort();
    BookingView.renderSeatGrid(handleToggleSeat);
    BookingView.updateSummary();
  }

  function handleChangeSnackQty(snackId, delta) {
    const current = Number(state.selectedSnacks[snackId] || 0);
    const next = Math.max(0, Math.min(10, current + delta));
    if (next === 0) {
      delete state.selectedSnacks[snackId];
    } else {
      state.selectedSnacks[snackId] = next;
    }
    BookingView.renderSnacksGrid(handleChangeSnackQty);
    BookingView.updateSummary();
  }

  function handleSelectUpiApp(app) {
    state.upiApp = app;
    BookingView.renderPaymentFields(handleSelectUpiApp);
  }

  function validateAndGetPaymentSummary() {
    if (state.paymentMethod === "Razorpay") {
      const ref = (document.getElementById("pay-rzp-ref")?.value || "").trim();
      return ref ? `Razorpay PhonePe QR • ${ref}` : "Razorpay PhonePe QR Scan";
    }
    if (state.paymentMethod === "UPI") {
      const upiId = (document.getElementById("pay-upi-id")?.value || "").trim();
      if (!upiId.includes("@") || upiId.length < 5) {
        throw new Error("Please enter a valid UPI ID (example: aarav@ybl).");
      }
      return `Razorpay UPI (${state.upiApp}) • ${upiId}`;
    }
    if (state.paymentMethod === "Card") {
      const num = (document.getElementById("pay-card-num")?.value || "").replace(/\s+/g, "");
      const exp = (document.getElementById("pay-card-exp")?.value || "").trim();
      const cvv = (document.getElementById("pay-card-cvv")?.value || "").trim();
      if (num.length < 12 || !/^\d+$/.test(num)) {
        throw new Error("Please enter a valid 12–16 digit card number.");
      }
      if (!/^\d{2}\/\d{2}$/.test(exp)) {
        throw new Error("Please enter card expiry in MM/YY format.");
      }
      if (cvv.length < 3) {
        throw new Error("Please enter a valid 3-digit CVV.");
      }
      return `Razorpay Card •••• ${num.slice(-4)}`;
    }
    if (state.paymentMethod === "Net Banking") {
      const bank = document.getElementById("pay-bank")?.value || "HDFC Bank";
      return `Razorpay NetBanking • ${bank}`;
    }
    const wallet = document.getElementById("pay-wallet")?.value || "PhonePe Wallet";
    return `Razorpay Wallet • ${wallet}`;
  }

  async function handleConfirmBooking() {
    if (!state.user) {
      window.location.href = "login.html";
      return;
    }
    if (!state.activeMovie || state.selectedSeats.length === 0) return;

    let paymentSummary;
    try {
      paymentSummary = validateAndGetPaymentSummary();
    } catch (err) {
      return showToast(err.message, true);
    }

    const btn = document.getElementById("confirm-booking-btn");
    btn.disabled = true;
    btn.textContent = "Connecting to Razorpay Gateway...";

    try {
      const { total } = calculatePricing(state.activeMovie, state.selectedSeats);
      const rzpOrder = await window.IMoviesAPI.createRazorpayOrder(total);
      const razorpayPaymentId = `pay_${Math.random().toString(36).slice(2, 11)}`;

      btn.textContent = "Confirming Booking & Generating Ticket...";
      const date = document.getElementById("booking-date").value;
      if (DateUtil.isPastDateISO(date)) {
        throw new Error("Past dates cannot be booked. Please select today or an upcoming date.");
      }
      const theater = state.theaters.find((t) => t.id === state.bookingTheaterId);

      const booking = await window.IMoviesAPI.createBooking({
        movieId: state.activeMovie.id,
        showtimeId: state.activeShowtimeId,
        theaterId: theater ? theater.id : state.bookingTheaterId,
        theaterName: theater ? theater.name : "IMOVIES Multiplex",
        date,
        seats: state.selectedSeats,
        snacks: getSelectedSnacksList().map((s) => ({ id: s.id, qty: s.qty })),
        paymentMethod: state.paymentMethod,
        paymentSummary,
        razorpayOrderId: rzpOrder.orderId,
        razorpayPaymentId,
      });

      const [movies, reReleases] = await Promise.all([
        window.IMoviesAPI.fetchMovies(state.selectedDate),
        window.IMoviesAPI.fetchReReleases(state.selectedDate).catch(() => state.reReleases),
      ]);
      state.movies = movies;
      state.reReleases = reReleases;
      applyCachedPosters();
      renderReReleasesView();
      closeBookingModal();
      showToast(`Confirmed! Ticket ${booking.confirmationCode} ready (PDF & QR available).`);
      await loadTickets();
      switchView("tickets");
    } catch (err) {
      showToast(err.message, true);
      btn.disabled = false;
      BookingView.updateSummary();
    }
  }

  async function loadTickets() {
    if (state.user) {
      try {
        state.bookings = await window.IMoviesAPI.fetchBookings();
      } catch {
        state.bookings = [];
      }
    } else {
      state.bookings = [];
    }
    WalletView.renderTickets(handleCancelBooking, (booking) => {
      if (TicketPdf) {
        TicketPdf.downloadTicketPdf(booking);
        showToast(`Downloaded PDF ticket ${booking.confirmationCode}`);
      }
    });
  }

  async function handleCancelBooking(btn, bookingId) {
    btn.disabled = true;
    try {
      await window.IMoviesAPI.cancelBooking(bookingId);
      const [movies, reReleases] = await Promise.all([
        window.IMoviesAPI.fetchMovies(state.selectedDate),
        window.IMoviesAPI.fetchReReleases(state.selectedDate).catch(() => state.reReleases),
      ]);
      state.movies = movies;
      state.reReleases = reReleases;
      applyCachedPosters();
      renderReReleasesView();
      await loadTickets();
      showToast("Booking cancelled and seats released.");
    } catch (err) {
      showToast(err.message, true);
      btn.disabled = false;
    }
  }

  function openAddMovieModal(prefillTitle = "") {
    const titleInput = document.getElementById("new-movie-title");
    if (prefillTitle) titleInput.value = prefillTitle;
    document.getElementById("add-movie-modal-backdrop").classList.add("open");
  }

  function closeAddMovieModal() {
    document.getElementById("add-movie-modal-backdrop").classList.remove("open");
  }

  function switchView(view) {
    const catalog = document.getElementById("catalog-section");
    const tickets = document.getElementById("tickets-section");
    const tabMovies = document.getElementById("tab-movies");
    const tabReRelease = document.getElementById("tab-rerelease");
    const tabTickets = document.getElementById("tab-tickets");

    catalog.classList.add("hidden");
    tickets.classList.remove("active");
    tabMovies.classList.remove("active");
    if (tabReRelease) tabReRelease.classList.remove("active");
    tabTickets.classList.remove("active");

    if (view === "tickets") {
      tickets.classList.add("active");
      tabTickets.classList.add("active");
      loadTickets();
    } else if (view === "rerelease") {
      catalog.classList.remove("hidden");
      if (tabReRelease) tabReRelease.classList.add("active");
      renderReReleasesView();
      const sec = document.getElementById("rerelease-section");
      if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      catalog.classList.remove("hidden");
      tabMovies.classList.add("active");
      CatalogView.renderMoviesGrid(catalogHandlers);
    }
  }

  function handleSignOut() {
    window.IMoviesAPI.clearSession();
    state.user = null;
    state.bookings = [];
    CatalogView.renderNavbarAuth(handleSignOut);
    switchView("movies");
    showToast("Signed out safely.");
  }

  async function init() {
    const savedTheme = localStorage.getItem(THEME_KEY) || "default";
    CatalogView.applyTheme(savedTheme);
    document.querySelectorAll("[data-theme-pick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const picked = btn.getAttribute("data-theme-pick");
        localStorage.setItem(THEME_KEY, picked);
        CatalogView.applyTheme(picked);
      });
    });

    state.user = await window.IMoviesAPI.fetchCurrentUser();
    CatalogView.renderNavbarAuth(handleSignOut);

    state.selectedDate = DateUtil.getTodayISO();

    const [movies, theaters, snacks, reReleases] = await Promise.all([
      window.IMoviesAPI.fetchMovies(state.selectedDate),
      window.IMoviesAPI.fetchTheaters(),
      window.IMoviesAPI.fetchSnacks(),
      window.IMoviesAPI.fetchReReleases(state.selectedDate).catch(() => []),
    ]);
    state.movies = movies;
    state.theaters = theaters;
    state.snacks = snacks;
    state.reReleases = reReleases;

    // Auto-update dates if browser stays open past midnight
    let lastKnownToday = DateUtil.getTodayISO();
    setInterval(() => {
      const currentToday = DateUtil.getTodayISO();
      if (currentToday !== lastKnownToday) {
        lastKnownToday = currentToday;
        if (DateUtil.isPastDateISO(state.selectedDate)) {
          state.selectedDate = currentToday;
        }
        handleSelectDate(state.selectedDate);
      }
    }, 60000);

    try {
      state.requests = await window.IMoviesAPI.fetchMovieRequests();
    } catch {
      state.requests = [];
    }
    applyCachedPosters();
    refreshCatalog();
    hydrateRealPosters(refreshCatalog);
    startHeroAutoSlide();

    const heroPrevBtn = document.getElementById("hero-prev-btn");
    const heroNextBtn = document.getElementById("hero-next-btn");
    const heroCardEl = document.querySelector(".hero-card");
    if (heroPrevBtn) heroPrevBtn.addEventListener("click", () => prevHeroSlide(true));
    if (heroNextBtn) heroNextBtn.addEventListener("click", () => nextHeroSlide(true));
    if (heroCardEl) {
      heroCardEl.addEventListener("mouseenter", stopHeroAutoSlide);
      heroCardEl.addEventListener("mouseleave", startHeroAutoSlide);
    }

    // Home page horizontal scroller buttons
    const scroller = document.getElementById("updated-movies-scroller");
    document.getElementById("scroll-movies-left").addEventListener("click", () => {
      scroller.scrollBy({ left: -460, behavior: "smooth" });
    });
    document.getElementById("scroll-movies-right").addEventListener("click", () => {
      scroller.scrollBy({ left: 460, behavior: "smooth" });
    });

    // Manage / Remove Movies toggle
    const manageBtn = document.getElementById("toggle-manage-movies-btn");
    manageBtn.addEventListener("click", () => {
      state.manageMoviesMode = !state.manageMoviesMode;
      manageBtn.classList.toggle("active", state.manageMoviesMode);
      manageBtn.textContent = state.manageMoviesMode ? "Done Removing" : "Remove Movies";
      switchView("movies");
      CatalogView.renderMoviesGrid(catalogHandlers);
    });

    const searchInput = document.getElementById("movie-search");
    const searchForm = document.getElementById("movie-search-form");
    const searchClearBtn = document.getElementById("search-clear-btn");
    const searchDropdown = document.getElementById("search-dropdown");

    searchInput.addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      if (state.searchQuery.trim() && state.activeGenre !== "All") {
        state.activeGenre = "All";
        CatalogView.renderGenreChips(handleSelectGenre);
      }
      CatalogView.renderSearchDropdown(catalogHandlers);
      CatalogView.renderMoviesGrid(catalogHandlers);
    });

    searchForm.addEventListener("submit", (e) => {
      e.preventDefault();
      state.searchQuery = searchInput.value;
      searchDropdown.classList.remove("open");
      CatalogView.renderMoviesGrid(catalogHandlers);
      document.getElementById("movies-section-head").scrollIntoView({ behavior: "smooth", block: "start" });
    });

    searchClearBtn.addEventListener("click", clearSearch);
    document.addEventListener("click", (e) => {
      if (!searchForm.contains(e.target)) searchDropdown.classList.remove("open");
    });

    document.querySelectorAll("[data-pay-method]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.paymentMethod = btn.getAttribute("data-pay-method");
        BookingView.renderPaymentFields(handleSelectUpiApp);
      });
    });

    document.getElementById("tab-movies").addEventListener("click", () => switchView("movies"));
    const tabReReleaseEl = document.getElementById("tab-rerelease");
    if (tabReReleaseEl) tabReReleaseEl.addEventListener("click", () => switchView("rerelease"));

    // Re-Release Movies section controls
    const rrAddPanel = document.getElementById("rerelease-add-panel");
    const rrToggleAddBtn = document.getElementById("toggle-add-rerelease-btn");
    const rrCancelAddBtn = document.getElementById("rr-cancel-add-btn");
    const rrSelectDropdown = document.getElementById("rerelease-select-dropdown");
    const rrDropdownBtn = document.getElementById("rerelease-dropdown-select-btn");
    const rrClearSelBtn = document.getElementById("rerelease-clear-selection-btn");
    const rrBookSelBtn = document.getElementById("rerelease-book-selected-btn");
    const rrRemoveSelBtn = document.getElementById("rerelease-remove-selected-btn");
    const rrAddForm = document.getElementById("rerelease-add-form");

    if (rrToggleAddBtn && rrAddPanel) {
      rrToggleAddBtn.addEventListener("click", () => {
        const isOpen = rrAddPanel.style.display !== "none";
        rrAddPanel.style.display = isOpen ? "none" : "block";
      });
    }
    if (rrCancelAddBtn && rrAddPanel) {
      rrCancelAddBtn.addEventListener("click", () => {
        rrAddPanel.style.display = "none";
      });
    }
    if (rrSelectDropdown) {
      rrSelectDropdown.addEventListener("change", () => {
        const pickedId = rrSelectDropdown.value;
        if (pickedId) {
          handleToggleReReleaseSelect(pickedId, true);
        }
      });
    }
    if (rrDropdownBtn && rrSelectDropdown) {
      rrDropdownBtn.addEventListener("click", () => {
        const pickedId = rrSelectDropdown.value;
        if (!pickedId) {
          return showToast("Please pick a movie from the selection list first.", true);
        }
        handleToggleReReleaseSelect(pickedId);
      });
    }
    if (rrBookSelBtn) {
      rrBookSelBtn.addEventListener("click", () => {
        const picked = state.reReleases.find((m) => m.selected);
        if (!picked) {
          return showToast("Please select a Re-Release movie first.", true);
        }
        openBookingModal(picked.id);
      });
    }
    if (rrClearSelBtn) rrClearSelBtn.addEventListener("click", handleClearReReleaseSelection);
    if (rrRemoveSelBtn) rrRemoveSelBtn.addEventListener("click", handleRemoveSelectedReReleases);
    if (rrAddForm) {
      rrAddForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const submitBtn = document.getElementById("rr-submit-btn");
        submitBtn.disabled = true;
        submitBtn.textContent = "Adding...";
        try {
          const created = await window.IMoviesAPI.addReRelease({
            title: document.getElementById("rr-movie-title").value,
            posterUrl: document.getElementById("rr-movie-poster").value,
            originalYear: document.getElementById("rr-movie-year").value,
            genre: document.getElementById("rr-movie-genre").value,
            reReleaseTag: document.getElementById("rr-movie-tag").value,
          });
          state.reReleases = await window.IMoviesAPI.fetchReReleases(state.selectedDate);
          applyCachedPosters();
          renderReReleasesView();
          hydrateRealPosters(refreshCatalog);
          e.target.reset();
          if (rrAddPanel) rrAddPanel.style.display = "none";
          showToast(`"${created.title}" added to Re-Release Movies!`);
        } catch (err) {
          showToast(err.message, true);
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = "Add Movie to Re-Release";
        }
      });
    }
    document.getElementById("tab-tickets").addEventListener("click", () => switchView("tickets"));
    document.getElementById("hero-tickets-btn").addEventListener("click", () => switchView("tickets"));
    document.getElementById("back-to-movies").addEventListener("click", () => switchView("movies"));

    document.getElementById("open-add-movie-btn").addEventListener("click", () => openAddMovieModal(""));
    document.getElementById("close-add-movie-modal").addEventListener("click", closeAddMovieModal);
    document.getElementById("add-movie-modal-backdrop").addEventListener("click", (e) => {
      if (e.target.id === "add-movie-modal-backdrop") closeAddMovieModal();
    });
    document.getElementById("add-movie-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("submit-add-movie-btn");
      btn.disabled = true;
      btn.textContent = "Adding Movie...";
      try {
        const created = await window.IMoviesAPI.addMovie({
          title: document.getElementById("new-movie-title").value,
          genre: document.getElementById("new-movie-genre").value,
          duration: document.getElementById("new-movie-duration").value,
          language: document.getElementById("new-movie-language").value,
          price: document.getElementById("new-movie-price").value,
          posterUrl: document.getElementById("new-movie-poster").value,
          synopsis: document.getElementById("new-movie-synopsis").value,
        });
        state.movies = await window.IMoviesAPI.fetchMovies();
        applyCachedPosters();
        state.activeGenre = "All";
        state.searchQuery = "";
        document.getElementById("movie-search").value = "";
        refreshCatalog();
        hydrateRealPosters(refreshCatalog);
        e.target.reset();
        closeAddMovieModal();
        switchView("movies");
        showToast(`"${created.title}" added to IMOVIES!`);
      } catch (err) {
        showToast(err.message, true);
      } finally {
        btn.disabled = false;
        btn.textContent = "Add Movie & Show in Catalog";
      }
    });

    document.getElementById("close-booking-modal").addEventListener("click", closeBookingModal);
    document.getElementById("booking-modal-backdrop").addEventListener("click", (e) => {
      if (e.target.id === "booking-modal-backdrop") closeBookingModal();
    });
    document.getElementById("confirm-booking-btn").addEventListener("click", handleConfirmBooking);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
