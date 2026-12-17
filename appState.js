(() => {
  const VIP_ROWS = new Set(["F", "G"]);
  const FEE_PER_SEAT = 30;
  const GST_RATE = 0.03;
  const THEME_KEY = "imovies_theme";
  const POSTER_CACHE_KEY = "imovies_poster_cache";

  const state = {
    user: null,
    movies: [],
    theaters: [],
    snacks: [],
    bookings: [],
    requests: [],
    selectedDate: "",
    heroSlideIndex: 0,
    reReleases: [],
    activeGenre: "All",
    activeTheaterId: "all",
    searchQuery: "",
    manageMoviesMode: false,
    activeMovie: null,
    activeShowtimeId: null,
    bookingTheaterId: "",
    selectedSeats: [],
    selectedSnacks: {},
    paymentMethod: "Razorpay",
    upiApp: "PhonePe",
  };

  function isImaxEnglishMovie(movie) {
    if (typeof movie.isImaxEnglish === "boolean") return movie.isImaxEnglish;
    return /imax/i.test(movie.language || "") && /english/i.test(movie.language || "");
  }

  function movieMatchesQuery(movie, q) {
    if (!q) return true;
    const formats = (movie.showtimes || []).map((st) => `${st.format} ${st.screen}`);
    const haystack = [
      movie.title,
      movie.tagline,
      movie.synopsis,
      movie.language,
      movie.certificate,
      movie.director || "",
      ...(movie.genre || []),
      ...(movie.cast || []),
      ...formats,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  }

  function getFilteredMovies() {
    const q = state.searchQuery.trim().toLowerCase();
    return state.movies.filter((movie) => {
      let genreOk = true;
      if (!q) {
        if (state.activeGenre === "IMAX English") {
          genreOk = isImaxEnglishMovie(movie);
        } else if (state.activeGenre !== "All") {
          genreOk = movie.genre.includes(state.activeGenre);
        }
      }
      return genreOk && movieMatchesQuery(movie, q);
    });
  }

  function getSelectedSnacksList() {
    const items = [];
    for (const snack of state.snacks) {
      const qty = Number(state.selectedSnacks[snack.id] || 0);
      if (qty > 0) {
        items.push({ id: snack.id, name: snack.name, price: snack.price, qty, lineTotal: snack.price * qty });
      }
    }
    return items;
  }

  function calculatePricing(movie, seats) {
    if (!movie) return { subtotal: 0, snacksSubtotal: 0, fee: 0, gstAmount: 0, total: 0 };
    const subtotal = seats.reduce(
      (sum, seat) => sum + (VIP_ROWS.has(seat[0]) ? movie.vipPrice : movie.price),
      0
    );
    const snacksSubtotal = getSelectedSnacksList().reduce((sum, item) => sum + item.lineTotal, 0);
    const fee = seats.length * FEE_PER_SEAT;
    const taxable = subtotal + snacksSubtotal + fee;
    const gstAmount = Number((taxable * GST_RATE).toFixed(2));
    const total = Number((taxable + gstAmount).toFixed(2));
    return { subtotal, snacksSubtotal, fee, gstAmount, total };
  }

  function readPosterCache() {
    try {
      return JSON.parse(localStorage.getItem(POSTER_CACHE_KEY)) || {};
    } catch {
      return {};
    }
  }

  function writePosterCache(cache) {
    localStorage.setItem(POSTER_CACHE_KEY, JSON.stringify(cache));
  }

  function applyCachedPosters() {
    const cache = readPosterCache();
    for (const movie of [...state.movies, ...state.reReleases]) {
      if (cache[movie.id]) movie.posterUrl = cache[movie.id];
    }
  }

  async function hydrateRealPosters(onUpdated) {
    const cache = readPosterCache();
    const candidates = [...state.movies, ...state.reReleases].filter(
      (m) => (!m.posterUrl || m.posterUrl.startsWith("posters/") || m.posterUrl.startsWith("/posters/")) && !cache[m.id]
    );
    if (!candidates.length) return;

    let updated = false;
    await Promise.allSettled(
      candidates.map(async (movie) => {
        try {
          const wikiSlug = encodeURIComponent(movie.wikiTitle || movie.title);
          const wikiRes = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${wikiSlug}`);
          if (wikiRes.ok) {
            const data = await wikiRes.json();
            const img =
              (data.originalimage && data.originalimage.source) ||
              (data.thumbnail && data.thumbnail.source);
            if (img) {
              movie.posterUrl = img;
              cache[movie.id] = img;
              updated = true;
              return;
            }
          }
          const itunesRes = await fetch(
            `https://itunes.apple.com/search?media=movie&entity=movie&limit=1&term=${encodeURIComponent(movie.title)}`
          );
          if (itunesRes.ok) {
            const itData = await itunesRes.json();
            const item = itData.results && itData.results[0];
            if (item && item.artworkUrl100) {
              const hiRes = item.artworkUrl100.replace("100x100bb", "600x600bb");
              movie.posterUrl = hiRes;
              cache[movie.id] = hiRes;
              updated = true;
            }
          }
        } catch {
          // Keep SVG fallback when offline.
        }
      })
    );

    if (updated) {
      writePosterCache(cache);
      if (typeof onUpdated === "function") onUpdated();
    }
  }

  window.IMoviesState = {
    VIP_ROWS,
    FEE_PER_SEAT,
    GST_RATE,
    THEME_KEY,
    state,
    isImaxEnglishMovie,
    movieMatchesQuery,
    getFilteredMovies,
    getSelectedSnacksList,
    calculatePricing,
    applyCachedPosters,
    hydrateRealPosters,
  };
})();
