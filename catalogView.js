(() => {
  const { escapeHtml, formatINR, getPosterSrc, getFallbackSrc } = window.IMoviesUI;
  const { state, isImaxEnglishMovie, movieMatchesQuery, getFilteredMovies } = window.IMoviesState;
  const DateUtil = window.IMoviesDate;

  function applyTheme(theme) {
    if (!theme || theme === "default") {
      document.documentElement.removeAttribute("data-theme");
    } else {
      document.documentElement.setAttribute("data-theme", theme);
    }
    document.querySelectorAll("[data-theme-pick]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-theme-pick") === (theme || "default"));
    });
  }

  function renderNavbarAuth(onSignOut) {
    const container = document.getElementById("nav-auth");
    if (!state.user) {
      container.innerHTML = `
        <a href="login.html" class="btn btn-ghost btn-sm">Sign In</a>
        <a href="register.html" class="btn btn-primary btn-sm">Register</a>
      `;
      return;
    }

    const initials = state.user.name
      .split(" ")
      .map((part) => part[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();

    container.innerHTML = `
      <div class="user-pill">
        <span class="user-avatar">${escapeHtml(initials || "IM")}</span>
        <span class="user-meta">
          <strong>${escapeHtml(state.user.name)}</strong>
          <span>${escapeHtml(state.user.tier || "Premiere Member")}</span>
        </span>
      </div>
      <button id="sign-out-btn" class="btn btn-ghost btn-sm" type="button">Sign Out</button>
    `;

    document.getElementById("sign-out-btn").addEventListener("click", onSignOut);
  }

  let lastHeroMovieId = null;

  function renderHero(movie, onBook) {
    if (!movie) return;
    const heroCard = document.querySelector(".hero-card");
    if (heroCard && lastHeroMovieId && lastHeroMovieId !== movie.id) {
      heroCard.classList.add("is-fading");
      window.setTimeout(() => heroCard.classList.remove("is-fading"), 220);
    }
    lastHeroMovieId = movie.id;
    const heroBackdrop = document.getElementById("hero-backdrop");
    const posterSrc = getPosterSrc(movie);
    heroBackdrop.style.background = posterSrc
      ? `url("${posterSrc}") center / cover no-repeat, ${movie.posterGradient}`
      : movie.posterGradient;
    document.getElementById("hero-poster").style.background = movie.posterGradient;
    const heroPosterImg = document.getElementById("hero-poster-img");
    if (posterSrc) {
      heroPosterImg.src = posterSrc;
      heroPosterImg.alt = `${movie.title} poster`;
      heroPosterImg.onerror = () => {
        heroPosterImg.onerror = null;
        heroPosterImg.src = getFallbackSrc(movie);
      };
      heroPosterImg.style.display = "block";
    } else {
      heroPosterImg.style.display = "none";
    }
    document.getElementById("hero-title").textContent = movie.title;
    document.getElementById("hero-poster-title").textContent = movie.title;
    document.getElementById("hero-tagline").textContent = movie.tagline || "";
    document.getElementById("hero-synopsis").textContent = movie.synopsis;
    document.getElementById("hero-lang").textContent = movie.language;
    document.getElementById("hero-rating").textContent = `★ ${movie.rating}`;
    document.getElementById("hero-duration").textContent = `${movie.duration} • ${movie.certificate}`;
    document.getElementById("hero-book-btn").onclick = () => onBook(movie.id);
  }

  function renderHeroSliderDots(slidesCount, activeIndex, onPickSlide) {
    const dotsWrap = document.getElementById("hero-slider-dots");
    if (!dotsWrap) return;
    if (!slidesCount || slidesCount <= 1) {
      dotsWrap.innerHTML = "";
      return;
    }
    dotsWrap.innerHTML = Array.from({ length: slidesCount }, (_, idx) => {
      const isActive = idx === activeIndex;
      return `<button type="button" class="hero-dot ${isActive ? "active" : ""}" data-hero-dot="${idx}" aria-label="Go to slide ${idx + 1}" aria-pressed="${isActive}"></button>`;
    }).join("");
    dotsWrap.querySelectorAll("[data-hero-dot]").forEach((dotBtn) => {
      dotBtn.addEventListener("click", () => {
        const idx = Number(dotBtn.getAttribute("data-hero-dot"));
        if (!Number.isNaN(idx)) onPickSlide(idx);
      });
    });
  }

  function renderUpdatedMoviesScroller(onBook) {
    const scroller = document.getElementById("updated-movies-scroller");
    if (!scroller) return;
    scroller.innerHTML = state.movies
      .map((movie) => {
        const posterSrc = getPosterSrc(movie);
        const fallbackSrc = getFallbackSrc(movie);
        const accent = movie.accent || "#ff2e63";
        return `
        <div class="scroller-card" style="--card-accent: ${escapeHtml(accent)};" data-scroll-book="${escapeHtml(movie.id)}">
          <div class="scroller-poster" style="background: ${escapeHtml(movie.posterGradient)};">
            ${
              posterSrc
                ? `<img class="poster-img" src="${escapeHtml(posterSrc)}" alt="${escapeHtml(movie.title)}" loading="lazy" onerror="this.onerror=null; this.src='${escapeHtml(fallbackSrc)}';" />`
                : ""
            }
            <div class="poster-top">
              <span class="rating-badge">★ ${escapeHtml(movie.rating)}</span>
              <span class="cert-badge">${isImaxEnglishMovie(movie) ? "IMAX" : escapeHtml(movie.certificate)}</span>
            </div>
            <div class="poster-bottom">
              <h3 style="font-size: 1rem;">${escapeHtml(movie.title)}</h3>
              <p style="font-size: 0.72rem;">${escapeHtml((movie.genre || []).slice(0, 2).join(" • "))}</p>
            </div>
          </div>
          <div class="scroller-info">
            <strong style="color: var(--accent-gold);">${formatINR(movie.price)}</strong>
            <span class="pill" style="padding: 3px 9px; font-size: 0.72rem;">Book</span>
          </div>
        </div>
      `;
      })
      .join("");

    scroller.querySelectorAll("[data-scroll-book]").forEach((card) => {
      card.addEventListener("click", () => onBook(card.getAttribute("data-scroll-book")));
    });
  }

  function renderTheatersStrip(onSelectTheater) {
    const strip = document.getElementById("theaters-strip");
    const hint = document.getElementById("active-theater-hint");
    if (!strip) return;

    const allCard = `
      <button type="button" class="theater-card${state.activeTheaterId === "all" ? " active" : ""}" data-theater-id="all">
        <strong>All Nearby Theaters (${state.theaters.length})</strong>
        <span>Showing screens across the city</span>
        <span style="color: var(--accent-gold); margin-top: 4px;">IMAX Laser • Dolby Atmos • 4DX</span>
      </button>
    `;

    const cards = state.theaters
      .map(
        (t) => `
      <button type="button" class="theater-card${state.activeTheaterId === t.id ? " active" : ""}" data-theater-id="${escapeHtml(t.id)}">
        <strong>${escapeHtml(t.name)}</strong>
        <span>${escapeHtml(t.location)}</span>
        <span style="color: var(--accent-cyan); margin-top: 4px;">${escapeHtml((t.formats || []).join(" • "))} • ${escapeHtml(t.distance || "3 km")}</span>
      </button>
    `
      )
      .join("");

    strip.innerHTML = allCard + cards;
    const active = state.theaters.find((t) => t.id === state.activeTheaterId);
    if (hint) {
      hint.textContent = active ? `Selected Theater: ${active.name}` : "Click any theater to pre-select for booking";
    }

    strip.querySelectorAll("[data-theater-id]").forEach((btn) => {
      btn.addEventListener("click", () => onSelectTheater(btn.getAttribute("data-theater-id")));
    });
  }

  function renderDateSelectorBar(onSelectDate) {
    const pillsEl = document.getElementById("home-date-pills");
    const pickerEl = document.getElementById("home-date-picker");
    const labelEl = document.getElementById("home-selected-date-label");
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
      <button type="button" class="date-pill${state.selectedDate === opt.iso ? " active" : ""}" data-home-date="${escapeHtml(opt.iso)}">
        <span class="dp-tag">${escapeHtml(opt.label)}</span>
        <span class="dp-main">${escapeHtml(opt.dayNum)} ${escapeHtml(opt.month)}</span>
        <span class="dp-sub">${escapeHtml(opt.weekday)}</span>
      </button>
    `
        )
        .join("") +
      (isCustomUpcoming
        ? `<button type="button" class="date-pill active" data-home-date="${escapeHtml(state.selectedDate)}">
             <span class="dp-tag">Advance Date</span>
             <span class="dp-main">${escapeHtml(DateUtil.formatDisplayDate(state.selectedDate))}</span>
             <span class="dp-sub">Upcoming Show</span>
           </button>`
        : "");

    if (pickerEl) {
      pickerEl.min = todayISO;
      pickerEl.value = state.selectedDate;
      pickerEl.onchange = () => onSelectDate(pickerEl.value);
    }

    if (labelEl) {
      labelEl.textContent = `Showing showtimes & live seat availability for ${DateUtil.formatDisplayDate(state.selectedDate)}`;
    }

    pillsEl.querySelectorAll("[data-home-date]").forEach((btn) => {
      btn.addEventListener("click", () => onSelectDate(btn.getAttribute("data-home-date")));
    });
  }

  function renderGenreChips(onSelectGenre) {
    const genres = ["All", "IMAX English", ...new Set(state.movies.flatMap((m) => m.genre))];
    const container = document.getElementById("genre-chips");
    container.innerHTML = genres
      .map(
        (genre) =>
          `<button type="button" class="chip${state.activeGenre === genre ? " active" : ""}" data-genre="${escapeHtml(genre)}">${escapeHtml(genre)}</button>`
      )
      .join("");

    container.querySelectorAll("[data-genre]").forEach((btn) => {
      btn.addEventListener("click", () => onSelectGenre(btn.getAttribute("data-genre")));
    });
  }

  function renderSearchDropdown(handlers) {
    const dropdown = document.getElementById("search-dropdown");
    const clearBtn = document.getElementById("search-clear-btn");
    const q = state.searchQuery.trim();
    clearBtn.classList.toggle("visible", q.length > 0);

    if (!q) {
      dropdown.classList.remove("open");
      dropdown.innerHTML = "";
      return;
    }

    const matches = state.movies.filter((m) => movieMatchesQuery(m, q.toLowerCase())).slice(0, 6);
    if (matches.length === 0) {
      dropdown.innerHTML = `
        <div style="padding: 12px 14px; font-size: 0.84rem; color: var(--text-secondary); border-bottom: 1px solid var(--border-subtle);">
          "${escapeHtml(q)}" not found in Now Showing
        </div>
        <button type="button" class="search-result-item" data-dd-add>
          <span>+ Add "${escapeHtml(q)}" as New Movie</span>
          <span class="pill">Create</span>
        </button>
        <button type="button" class="search-result-item" data-dd-request>
          <span>Request "${escapeHtml(q)}" for Theater</span>
          <span class="pill">Save Request</span>
        </button>
      `;
      dropdown.classList.add("open");
      dropdown.querySelector("[data-dd-add]").addEventListener("click", () => handlers.onAddMovie(q));
      dropdown.querySelector("[data-dd-request]").addEventListener("click", () => handlers.onRequestMovie(q));
      return;
    }

    dropdown.innerHTML = matches
      .map(
        (movie) => `
      <button type="button" class="search-result-item" data-pick-movie="${escapeHtml(movie.id)}">
        <span class="search-result-left">
          <span class="search-thumb" style="background: ${escapeHtml(movie.posterGradient)};">
            ${
              getPosterSrc(movie)
                ? `<img src="${escapeHtml(getPosterSrc(movie))}" alt="" onerror="this.onerror=null; this.src='${escapeHtml(getFallbackSrc(movie))}'" />`
                : ""
            }
          </span>
          <span class="search-result-meta">
            <strong>${escapeHtml(movie.title)}</strong>
            <span>${escapeHtml(movie.genre.join(" • "))} • ★ ${escapeHtml(movie.rating)}</span>
          </span>
        </span>
        <span class="pill pill-gold">${formatINR(movie.price)}</span>
      </button>
    `
      )
      .join("");
    dropdown.classList.add("open");

    dropdown.querySelectorAll("[data-pick-movie]").forEach((item) => {
      item.addEventListener("click", () => handlers.onPickMovie(item.getAttribute("data-pick-movie")));
    });
  }

  function renderMoviesGrid(handlers) {
    const grid = document.getElementById("movies-grid");
    const countEl = document.getElementById("movies-count");
    const headingEl = document.getElementById("movies-heading");
    const list = getFilteredMovies();
    const trimmed = state.searchQuery.trim();

    if (trimmed) {
      headingEl.textContent = `Search Results for "${trimmed}"`;
    } else if (state.activeGenre === "IMAX English") {
      headingEl.textContent = "IMAX English Experience";
    } else {
      headingEl.textContent = "Now Showing in Theaters";
    }
    countEl.textContent = `${list.length} movie${list.length === 1 ? "" : "s"} found`;

    if (list.length === 0) {
      const label = trimmed || state.activeGenre;
      const popular = state.movies.slice(0, 4);
      const requestsHtml = state.requests.length
        ? `<div class="requested-box">
             <span style="font-size: 0.78rem; color: var(--text-secondary);">Requested Movies:</span>
             ${state.requests
               .slice(0, 6)
               .map((r) => `<span class="request-pill">${escapeHtml(r.title)} (${r.votes || 1})</span>`)
               .join("")}
           </div>`
        : "";

      grid.innerHTML = `
        <div class="not-found-panel">
          <div class="not-found-icon">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </div>
          <h3 style="font-family: var(--font-display); font-size: 1.4rem; margin-bottom: 6px;">
            Movie "${escapeHtml(label)}" Not Found
          </h3>
          <p style="color: var(--text-secondary); max-width: 520px; margin: 0 auto;">
            It isn't in our current theater schedule yet—add it immediately or save a movie request below.
          </p>
          <div class="not-found-actions">
            ${
              trimmed
                ? `<button type="button" id="nf-add-movie" class="btn btn-gold btn-sm">+ Add "${escapeHtml(trimmed)}" Now</button>
                   <button type="button" id="nf-request-movie" class="btn btn-ghost btn-sm">Request "${escapeHtml(trimmed)}"</button>`
                : ""
            }
            <button type="button" id="reset-filters-btn" class="btn btn-ghost btn-sm">Show All ${state.movies.length} Movies</button>
          </div>
          <div style="margin-top: 10px;">
            <span style="font-size: 0.78rem; color: var(--text-muted); display: block; margin-bottom: 8px;">Popular on IMOVIES:</span>
            <div class="genre-chips" style="justify-content: center;">
              ${popular
                .map(
                  (m) =>
                    `<button type="button" class="chip" data-nf-suggest="${escapeHtml(m.title)}">${escapeHtml(m.title)}</button>`
                )
                .join("")}
            </div>
          </div>
          ${requestsHtml}
        </div>
      `;

      const addBtn = document.getElementById("nf-add-movie");
      if (addBtn) addBtn.addEventListener("click", () => handlers.onAddMovie(trimmed));
      const reqBtn = document.getElementById("nf-request-movie");
      if (reqBtn) reqBtn.addEventListener("click", () => handlers.onRequestMovie(trimmed));
      document.getElementById("reset-filters-btn").addEventListener("click", handlers.onResetFilters);
      grid.querySelectorAll("[data-nf-suggest]").forEach((btn) => {
        btn.addEventListener("click", () => handlers.onSuggest(btn.getAttribute("data-nf-suggest")));
      });
      return;
    }

    grid.innerHTML = list
      .map((movie) => {
        const posterSrc = getPosterSrc(movie);
        const fallbackSrc = getFallbackSrc(movie);
        const accent = movie.accent || "#ff2e63";
        const availMap = movie.availabilityByShowtime || {};
        const totalOpen = (movie.showtimes || []).reduce((sum, st) => {
          const info = availMap[st.id];
          if (info) return sum + info.availableSeats;
          const occ = (movie.occupiedByShowtime && movie.occupiedByShowtime[st.id]) || [];
          return sum + Math.max(0, 70 - occ.length);
        }, 0);
        const timesPreview = (movie.showtimes || []).map((s) => s.time).join(" • ");
        return `
      <article class="movie-card" style="--card-accent: ${escapeHtml(accent)};">
        <div class="movie-poster" style="background: ${escapeHtml(movie.posterGradient)};">
          ${
            posterSrc
              ? `<img class="poster-img" src="${escapeHtml(posterSrc)}" alt="${escapeHtml(movie.title)} poster" loading="lazy" onerror="this.onerror=null; this.src='${escapeHtml(fallbackSrc)}';" />`
              : ""
          }
          <div class="poster-top">
            <span class="rating-badge">★ ${escapeHtml(movie.rating)}</span>
            <span class="cert-badge">${isImaxEnglishMovie(movie) ? "IMAX ENGLISH" : escapeHtml(movie.certificate)}</span>
          </div>
          <div class="poster-bottom">
            <h3>${escapeHtml(movie.title)}</h3>
            <p>${escapeHtml(movie.duration)} • ${escapeHtml(movie.language)}</p>
          </div>
        </div>
        <div class="movie-body">
          <div class="genre-badge-list">
            ${(movie.genre || [])
              .map((g) => `<span class="genre-badge" data-genre="${escapeHtml(g)}">${escapeHtml(g)}</span>`)
              .join("")}
          </div>
          <div style="font-size: 0.76rem; color: var(--text-secondary);">
            <span style="color: #6ee7b7; font-weight: 700;">${totalOpen} seats available</span> • ${escapeHtml(timesPreview)}
          </div>
          <p class="movie-synopsis">${escapeHtml(movie.synopsis)}</p>
          <div class="movie-footer">
            <div class="price-tag">
              <strong>${formatINR(movie.price)}</strong> <span>onwards</span>
            </div>
            <div style="display: flex; gap: 6px; align-items: center;">
              ${
                state.manageMoviesMode
                  ? `<button type="button" class="remove-movie-btn" data-remove-movie="${escapeHtml(movie.id)}">Remove</button>`
                  : ""
              }
              <button type="button" class="btn btn-primary btn-sm" data-book-movie="${escapeHtml(movie.id)}">
                Select Seats
              </button>
            </div>
          </div>
        </div>
      </article>
    `;
      })
      .join("");

    grid.querySelectorAll("[data-book-movie]").forEach((btn) => {
      btn.addEventListener("click", () => handlers.onBookMovie(btn.getAttribute("data-book-movie")));
    });
    grid.querySelectorAll("[data-remove-movie]").forEach((btn) => {
      btn.addEventListener("click", () => handlers.onRemoveMovie(btn.getAttribute("data-remove-movie")));
    });
  }

  function renderReReleases(handlers) {
    const grid = document.getElementById("rerelease-grid");
    const dropdown = document.getElementById("rerelease-select-dropdown");
    const countPill = document.getElementById("rerelease-count-pill");
    const selectionBar = document.getElementById("rerelease-selection-bar");
    const bookSelBtn = document.getElementById("rerelease-book-selected-btn");
    const removeSelBtn = document.getElementById("rerelease-remove-selected-btn");
    const clearSelBtn = document.getElementById("rerelease-clear-selection-btn");
    if (!grid) return;

    const { escapeHtml, formatINR } = window.IMoviesUI;
    const list = window.IMoviesState.state.reReleases || [];
    const selectedList = list.filter((m) => m.selected);

    if (countPill) {
      countPill.textContent = `${list.length} Movie${list.length === 1 ? "" : "s"}`;
    }

    if (dropdown) {
      const currentVal = dropdown.value;
      dropdown.innerHTML = [
        `<option value="">-- Choose a Re-Release Movie (${list.length}) --</option>`,
        ...list.map(
          (m) =>
            `<option value="${escapeHtml(m.id)}">${escapeHtml(m.title)}${m.selected ? " (Selected ✓)" : ""}</option>`
        ),
      ].join("");
      if (currentVal && list.some((m) => m.id === currentVal)) {
        dropdown.value = currentVal;
      }
    }

    if (selectionBar) {
      if (selectedList.length > 0) {
        selectionBar.style.display = "flex";
        selectionBar.innerHTML = [
          `<span class="rerelease-sel-label">Selected (${selectedList.length}):</span>`,
          ...selectedList.map(
            (m) =>
              `<span class="rerelease-sel-chip">${escapeHtml(m.title)} <button type="button" data-deselect-rerelease="${escapeHtml(m.id)}" aria-label="Deselect ${escapeHtml(m.title)}">✕</button></span>`
          ),
        ].join("");
        selectionBar.querySelectorAll("[data-deselect-rerelease]").forEach((btn) => {
          btn.addEventListener("click", () => handlers.onToggleSelect(btn.getAttribute("data-deselect-rerelease"), false));
        });
      } else {
        selectionBar.style.display = "none";
        selectionBar.innerHTML = "";
      }
    }

    if (bookSelBtn) bookSelBtn.style.display = selectedList.length > 0 ? "inline-flex" : "none";
    if (removeSelBtn) removeSelBtn.style.display = selectedList.length > 0 ? "inline-flex" : "none";
    if (clearSelBtn) clearSelBtn.style.display = selectedList.length > 0 ? "inline-flex" : "none";

    if (!list.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">No Re-Release movies right now. Click "+ Add Re-Release Movie" above to add classics!</div>`;
      return;
    }

    grid.innerHTML = list
      .map((m) => {
        const posterSrc = getPosterSrc(m);
        const fallbackSrc = getFallbackSrc(m);
        const genreText = Array.isArray(m.genre) ? m.genre.slice(0, 2).join(" • ") : m.genre || "Classic";
        return `
        <article class="rerelease-card ${m.selected ? "is-selected" : ""}" data-rerelease-card="${escapeHtml(m.id)}">
          <div class="rerelease-poster" style="background:${m.posterGradient || "linear-gradient(135deg,#1b1464,#ff2e63)"}">
            ${posterSrc ? `<img src="${escapeHtml(posterSrc)}" alt="${escapeHtml(m.title)} poster" loading="lazy" onerror="this.onerror=null;this.src='${escapeHtml(fallbackSrc)}';">` : ""}
            <span class="rerelease-year-badge">${escapeHtml(m.originalYear || "Classic")}</span>
            ${m.selected ? `<span class="rerelease-selected-badge">Selected ✓</span>` : ""}
          </div>
          <div class="rerelease-body">
            <h4>${escapeHtml(m.title)}</h4>
            <p class="rerelease-meta">${escapeHtml(m.reReleaseTag || "Re-Release")}</p>
            <p class="rerelease-meta">${escapeHtml(genreText)} • From ${formatINR(m.price || 260)}</p>
            <div class="rerelease-actions">
              <button type="button" class="btn btn-primary btn-sm rerelease-book-btn" data-book-rerelease="${escapeHtml(m.id)}">Book Seats</button>
              <button type="button" class="btn ${m.selected ? "btn-primary" : "btn-ghost"} btn-sm" data-select-rerelease="${escapeHtml(m.id)}">${m.selected ? "Selected ✓" : "Select"}</button>
              <button type="button" class="btn btn-danger-ghost btn-sm" data-remove-rerelease="${escapeHtml(m.id)}">Remove</button>
            </div>
          </div>
        </article>`;
      })
      .join("");

    grid.querySelectorAll("[data-book-rerelease]").forEach((btn) => {
      btn.addEventListener("click", () => handlers.onBook && handlers.onBook(btn.getAttribute("data-book-rerelease")));
    });
    grid.querySelectorAll("[data-select-rerelease]").forEach((btn) => {
      btn.addEventListener("click", () => handlers.onToggleSelect(btn.getAttribute("data-select-rerelease")));
    });
    grid.querySelectorAll("[data-remove-rerelease]").forEach((btn) => {
      btn.addEventListener("click", () => handlers.onRemove(btn.getAttribute("data-remove-rerelease")));
    });
  }

  window.IMoviesCatalogView = {
    applyTheme,
    renderNavbarAuth,
    renderHero,
    renderHeroSliderDots,
    renderUpdatedMoviesScroller,
    renderTheatersStrip,
    renderDateSelectorBar,
    renderGenreChips,
    renderSearchDropdown,
    renderMoviesGrid,
    renderReReleases,
  };
})();
