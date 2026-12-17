(() => {
  const TOKEN_KEY = "imovies_token";
  const USER_KEY = "imovies_user";
  const LOCAL_USERS_KEY = "imovies_local_users";
  const LOCAL_BOOKINGS_KEY = "imovies_local_bookings";
  const LOCAL_MOVIES_KEY = "imovies_local_movies";
  const LOCAL_REMOVED_MOVIES_KEY = "imovies_local_removed";
  const LOCAL_REQUESTS_KEY = "imovies_local_requests";
  const LOCAL_OTP_KEY = "imovies_local_otps";
  const LOCAL_RERELEASES_KEY = "imovies_local_rereleases";

  const DEFAULT_LOCAL_RERELEASES = [
    { id: "rr-interstellar", title: "Interstellar", originalYear: 2014, reReleaseTag: "IMAX 70mm Anniversary Return", genre: ["Sci-Fi", "Adventure"], posterUrl: "/posters/interstellar.svg", fallbackPoster: "/posters/interstellar.svg", posterGradient: "linear-gradient(135deg, #0b1021 0%, #1d3557 52%, #f59e0b 100%)", selected: false },
    { id: "rr-inception", title: "Inception", originalYear: 2010, reReleaseTag: "Director's Cut Encore", genre: ["Sci-Fi", "Action"], posterUrl: "/posters/inception.svg", fallbackPoster: "/posters/inception.svg", posterGradient: "linear-gradient(135deg, #0f172a 0%, #334155 50%, #38bdf8 100%)", selected: false },
    { id: "rr-rrr", title: "RRR", originalYear: 2022, reReleaseTag: "Fan Celebration Screening", genre: ["Action", "Drama"], posterUrl: "/posters/rrr.svg", fallbackPoster: "/posters/rrr.svg", posterGradient: "linear-gradient(135deg, #2b0909 0%, #991b1b 50%, #f59e0b 100%)", selected: false },
    { id: "rr-avatar-2", title: "Avatar: The Way of Water", originalYear: 2022, reReleaseTag: "3D Laser Re-Release", genre: ["Sci-Fi", "Adventure"], posterUrl: "/posters/avatar-way-of-water.svg", fallbackPoster: "/posters/avatar-way-of-water.svg", posterGradient: "linear-gradient(135deg, #042f2e 0%, #0e7490 50%, #22d3ee 100%)", selected: false },
    { id: "rr-top-gun-maverick", title: "Top Gun: Maverick", originalYear: 2022, reReleaseTag: "4DX Special Run", genre: ["Action", "Drama"], posterUrl: "/posters/top-gun-maverick.svg", fallbackPoster: "/posters/top-gun-maverick.svg", posterGradient: "linear-gradient(135deg, #1e1b4b 0%, #b45309 52%, #f97316 100%)", selected: false },
    { id: "rr-dune-part-two", title: "Dune: Part Two", originalYear: 2024, reReleaseTag: "IMAX Encore Week", genre: ["Sci-Fi", "Adventure"], posterUrl: "/posters/dune-part-two.svg", fallbackPoster: "/posters/dune-part-two.svg", posterGradient: "linear-gradient(135deg, #1c1917 0%, #9a3412 52%, #fbbf24 100%)", selected: false },
  ];

  const FALLBACK_MOVIES = Array.isArray(window.IMOVIES_CATALOG) ? window.IMOVIES_CATALOG : [];
  const FALLBACK_THEATERS = Array.isArray(window.IMOVIES_THEATERS) ? window.IMOVIES_THEATERS : [];
  const FALLBACK_SNACKS = Array.isArray(window.IMOVIES_SNACKS) ? window.IMOVIES_SNACKS : [];

  const useServerApi = window.location.protocol.startsWith("http");

  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || "";
  }

  function getUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  async function apiRequest(path, options = {}) {
    const headers = {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(path, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || "Request failed");
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function readLocal(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) || fallback;
    } catch {
      return fallback;
    }
  }

  function writeLocal(key, val) {
    localStorage.setItem(key, JSON.stringify(val));
  }

  function normalizeMobileLocal(phone) {
    let digits = String(phone || "").replace(/\D/g, "");
    if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
    else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      throw new Error("Please enter a valid 10-digit Indian mobile number (starting with 6–9).");
    }
    return digits;
  }

  async function sendOtp(phone) {
    if (useServerApi) {
      return apiRequest("/api/auth/send-otp", {
        method: "POST",
        body: JSON.stringify({ phone }),
      });
    }
    const mobile = normalizeMobileLocal(phone);
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const store = readLocal(LOCAL_OTP_KEY, {});
    store[mobile] = { otp, expiresAt: Date.now() + 5 * 60 * 1000, verified: false };
    writeLocal(LOCAL_OTP_KEY, store);
    return { mobile: `+91 ${mobile}`, expiresInSeconds: 300, demoOtp: otp };
  }

  async function verifyOtp(phone, otp) {
    if (useServerApi) {
      return apiRequest("/api/auth/verify-otp", {
        method: "POST",
        body: JSON.stringify({ phone, otp }),
      });
    }
    const mobile = normalizeMobileLocal(phone);
    const cleanOtp = String(otp || "").trim();
    const store = readLocal(LOCAL_OTP_KEY, {});
    const entry = store[mobile];
    if (!entry || entry.otp !== cleanOtp || Date.now() > entry.expiresAt) {
      throw new Error("Invalid or expired OTP. Please request a new OTP.");
    }
    entry.verified = true;
    writeLocal(LOCAL_OTP_KEY, store);
    return { verified: true, mobile: `+91 ${mobile}`, otpToken: `local_otp_${mobile}` };
  }

  async function register({ name, email, phone, password, otpToken, otp }) {
    if (useServerApi) {
      const res = await apiRequest("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ name, email, phone, password, otpToken, otp }),
      });
      saveSession(res.token, res.user);
      return res;
    }

    const mobile = normalizeMobileLocal(phone);
    const store = readLocal(LOCAL_OTP_KEY, {});
    const otpValid =
      otpToken === `local_otp_${mobile}` ||
      (store[mobile] && store[mobile].otp === String(otp || "").trim() && Date.now() <= store[mobile].expiresAt);
    if (!otpValid) {
      throw new Error("Mobile OTP verification is mandatory before creating an account.");
    }

    const users = readLocal(LOCAL_USERS_KEY, []);
    const cleanEmail = email.trim().toLowerCase();
    if (users.some((u) => u.email === cleanEmail)) {
      throw new Error("An account with this email already exists.");
    }
    if (users.some((u) => u.phone === `+91 ${mobile}`)) {
      throw new Error("An account with this mobile number already exists.");
    }

    const user = {
      id: `usr_${Date.now()}`,
      name: name.trim(),
      email: cleanEmail,
      phone: `+91 ${mobile}`,
      phoneVerified: true,
      tier: "Premiere Member",
      password,
    };
    users.push(user);
    writeLocal(LOCAL_USERS_KEY, users);
    const safeUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      phoneVerified: true,
      tier: user.tier,
    };
    const token = `local_${btoa(cleanEmail)}`;
    saveSession(token, safeUser);
    return { token, user: safeUser };
  }

  async function login({ email, password }) {
    if (useServerApi) {
      const res = await apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      saveSession(res.token, res.user);
      return res;
    }

    const users = readLocal(LOCAL_USERS_KEY, []);
    const cleanEmail = email.trim().toLowerCase();
    const user = users.find((u) => u.email === cleanEmail && u.password === password);
    if (!user) throw new Error("Invalid email or password.");
    const safeUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      phoneVerified: Boolean(user.phoneVerified),
      tier: user.tier,
    };
    const token = `local_${btoa(cleanEmail)}`;
    saveSession(token, safeUser);
    return { token, user: safeUser };
  }

  async function fetchCurrentUser() {
    if (!getToken()) return null;
    if (!useServerApi) return getUser();
    try {
      const res = await apiRequest("/api/auth/me");
      localStorage.setItem(USER_KEY, JSON.stringify(res.user));
      return res.user;
    } catch {
      clearSession();
      return null;
    }
  }

  function getLocalMovies() {
    const custom = readLocal(LOCAL_MOVIES_KEY, []);
    const removed = new Set(readLocal(LOCAL_REMOVED_MOVIES_KEY, []));
    const seen = new Set(custom.map((m) => m.id));
    return [
      ...custom.filter((m) => !removed.has(m.id)),
      ...FALLBACK_MOVIES.filter((m) => !seen.has(m.id) && !removed.has(m.id)),
    ];
  }

  function getLocalTodayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  async function fetchMovies(targetDate = "") {
    const todayISO = getLocalTodayISO();
    const cleanDate = String(targetDate || todayISO).trim();
    if (useServerApi) {
      const qs = cleanDate ? `?date=${encodeURIComponent(cleanDate)}` : "";
      const res = await apiRequest(`/api/movies${qs}`);
      return res.movies;
    }
    const bookings = readLocal(LOCAL_BOOKINGS_KEY, []);
    const TOTAL_SEATS = 70;
    return getLocalMovies().map((movie) => {
      const occupiedMap = {};
      const availabilityByShowtime = {};
      for (const st of movie.showtimes) {
        const base =
          cleanDate === todayISO ? (movie.occupiedByShowtime && movie.occupiedByShowtime[st.id]) || [] : [];
        const extra = bookings
          .filter(
            (b) =>
              b.movieId === movie.id &&
              b.showtimeId === st.id &&
              b.status !== "cancelled" &&
              (!b.date || b.date === cleanDate)
          )
          .flatMap((b) => b.seats);
        const occ = Array.from(new Set([...base, ...extra]));
        occupiedMap[st.id] = occ;
        availabilityByShowtime[st.id] = {
          totalSeats: TOTAL_SEATS,
          occupiedSeats: occ.length,
          availableSeats: Math.max(0, TOTAL_SEATS - occ.length),
        };
      }
      return { ...movie, selectedDate: cleanDate, occupiedByShowtime: occupiedMap, availabilityByShowtime };
    });
  }

  async function fetchTheaters() {
    if (useServerApi) {
      const res = await apiRequest("/api/theaters");
      return res.theaters || [];
    }
    return FALLBACK_THEATERS;
  }

  async function fetchSnacks() {
    if (useServerApi) {
      const res = await apiRequest("/api/snacks");
      return res.snacks || [];
    }
    return FALLBACK_SNACKS;
  }

  async function addMovie(movieData) {
    if (useServerApi) {
      const res = await apiRequest("/api/movies", {
        method: "POST",
        body: JSON.stringify(movieData),
      });
      return res.movie;
    }

    const title = String(movieData.title || "").trim();
    if (title.length < 2) throw new Error("Please enter a movie title.");
    const all = getLocalMovies();
    const existing = all.find((m) => m.title.toLowerCase() === title.toLowerCase());
    if (existing) return existing;

    const id = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `mv-${Date.now()}`;
    const prefix = id.replace(/[^a-z0-9]/g, "").slice(0, 4) || "mv";
    const price = Math.max(50, Number(movieData.price) || 280);
    const vipPrice = Math.max(price + 80, Number(movieData.vipPrice) || price + 180);
    const genres = Array.isArray(movieData.genre)
      ? movieData.genre
      : String(movieData.genre || "Drama").split(",").map((g) => g.trim()).filter(Boolean);
    const language = movieData.language || "English • IMAX Laser";
    const isImaxEnglish =
      typeof movieData.isImaxEnglish === "boolean"
        ? movieData.isImaxEnglish
        : /imax/i.test(language) && /english/i.test(language);

    const newMovie = {
      id,
      title,
      tagline: movieData.tagline || "Now showing in IMOVIES theaters.",
      genre: genres.length ? genres : ["Drama"],
      isImaxEnglish,
      duration: movieData.duration || "2h 10m",
      rating: String(movieData.rating || "8.5"),
      certificate: movieData.certificate || "UA",
      language,
      releaseYear: Number(movieData.releaseYear) || 2026,
      price,
      vipPrice,
      posterUrl: movieData.posterUrl || "",
      fallbackPoster: movieData.fallbackPoster || "",
      accent: movieData.accent || "#ff2e63",
      posterGradient:
        movieData.posterGradient || "linear-gradient(135deg, #1b1464 0%, #7b1fa2 48%, #ff3366 100%)",
      director: movieData.director || "Featured Director",
      cast: movieData.cast || [],
      synopsis: movieData.synopsis || "Experience this feature presentation on IMAX and Dolby Atmos.",
      showtimes: [
        { id: `${prefix}-1`, time: "11:30 AM", screen: "IMAX Laser • Screen 1", format: "IMAX" },
        { id: `${prefix}-2`, time: "03:45 PM", screen: "Dolby Atmos • Screen 3", format: "2D" },
        { id: `${prefix}-3`, time: "08:00 PM", screen: "Gold Recliner • Screen 5", format: "VIP" },
      ],
      occupiedByShowtime: {
        [`${prefix}-1`]: ["C4", "C5", "D5"],
        [`${prefix}-2`]: ["D4", "D5", "E5"],
        [`${prefix}-3`]: ["F4", "F5"],
      },
    };
    const custom = readLocal(LOCAL_MOVIES_KEY, []);
    custom.unshift(newMovie);
    writeLocal(LOCAL_MOVIES_KEY, custom);
    const removed = readLocal(LOCAL_REMOVED_MOVIES_KEY, []).filter((x) => x !== id);
    writeLocal(LOCAL_REMOVED_MOVIES_KEY, removed);
    return newMovie;
  }

  async function removeMovie(movieId) {
    if (useServerApi) {
      const res = await apiRequest(`/api/movies/${encodeURIComponent(movieId)}`, {
        method: "DELETE",
      });
      return res.removed;
    }
    const custom = readLocal(LOCAL_MOVIES_KEY, []).filter((m) => m.id !== movieId);
    writeLocal(LOCAL_MOVIES_KEY, custom);
    const removed = Array.from(new Set([...readLocal(LOCAL_REMOVED_MOVIES_KEY, []), movieId]));
    writeLocal(LOCAL_REMOVED_MOVIES_KEY, removed);
    return { id: movieId };
  }

  async function createRazorpayOrder(amount) {
    if (useServerApi) {
      const res = await apiRequest("/api/payments/razorpay-order", {
        method: "POST",
        body: JSON.stringify({ amount }),
      });
      return res.order;
    }
    return {
      orderId: `order_${Date.now().toString(36)}`,
      amountPaise: Math.round(amount * 100),
      currency: "INR",
      gateway: "Razorpay",
      keyId: "rzp_test_IMoviesDemoKey",
    };
  }

  async function fetchBookings() {
    const user = getUser();
    const localBookings = user
      ? readLocal(LOCAL_BOOKINGS_KEY, []).filter((b) => b.userId === user.id)
      : [];
    if (useServerApi) {
      const res = await apiRequest("/api/bookings");
      const serverList = res.bookings || [];
      const seen = new Set(serverList.map((b) => b.id));
      return [...serverList, ...localBookings.filter((b) => !seen.has(b.id))];
    }
    return localBookings;
  }

  async function createBooking(payload) {
    if (useServerApi) {
      try {
        const res = await apiRequest("/api/bookings", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        return res.booking;
      } catch (err) {
        if (err.status !== 404) throw err;
      }
    }
    const user = getUser();
    if (!user) throw new Error("Please sign in to complete your booking.");
    const todayISO = getLocalTodayISO();
    const bookingDate = String(payload.date || todayISO).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bookingDate) || bookingDate < todayISO) {
      throw new Error("Past dates cannot be booked. Please select today or an upcoming date.");
    }
    const rrMatch = readLocalReReleases().map(ensureBookableReRelease).find((m) => m.id === payload.movieId);
    const movie = getLocalMovies().find((m) => m.id === payload.movieId) || rrMatch;
    if (!movie) throw new Error("Selected movie was not found.");
    const showtime = (movie.showtimes || []).find((s) => s.id === payload.showtimeId);
    if (!showtime) throw new Error("Selected showtime was not found.");
    const ticketSubtotal = payload.seats.reduce(
      (sum, seat) => sum + (["F", "G"].includes(seat[0]) ? movie.vipPrice : movie.price),
      0
    );
    const cleanSnacks = [];
    let snacksSubtotal = 0;
    for (const item of payload.snacks || []) {
      const found = FALLBACK_SNACKS.find((s) => s.id === item.id);
      if (found && item.qty > 0) {
        const lineTotal = found.price * item.qty;
        snacksSubtotal += lineTotal;
        cleanSnacks.push({ id: found.id, name: found.name, price: found.price, qty: item.qty, lineTotal });
      }
    }
    const convenienceFee = Number((payload.seats.length * 30).toFixed(2));
    const taxableBase = ticketSubtotal + snacksSubtotal + convenienceFee;
    const gstAmount = Number((taxableBase * 0.03).toFixed(2));
    const totalAmount = Number((taxableBase + gstAmount).toFixed(2));
    const confirmationCode = `IMV-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const resolvedTheater = payload.theaterName || (FALLBACK_THEATERS[0] && FALLBACK_THEATERS[0].name) || "PVR ICON";

    const booking = {
      id: `bk_${Date.now()}`,
      confirmationCode,
      transactionId: payload.razorpayPaymentId || `pay_${Math.random().toString(36).slice(2, 10)}`,
      razorpayOrderId: payload.razorpayOrderId || `order_${Date.now().toString(36)}`,
      gateway: "Razorpay",
      userId: user.id,
      userName: user.name,
      movieId: movie.id,
      movieTitle: movie.title,
      posterUrl: movie.posterUrl || "",
      fallbackPoster: movie.fallbackPoster || "",
      posterGradient: movie.posterGradient,
      theaterName: resolvedTheater,
      showtimeId: showtime.id,
      showtimeLabel: showtime.time,
      screen: showtime.screen,
      format: showtime.format,
      date: payload.date,
      seats: payload.seats,
      snacks: cleanSnacks,
      ticketSubtotal,
      snacksSubtotal,
      convenienceFee,
      gstRate: 3,
      gstAmount,
      totalAmount,
      currency: "INR",
      paymentMethod: payload.paymentMethod || "Razorpay / UPI QR",
      paymentSummary: payload.paymentSummary || "Razorpay UPI Instant",
      qrPayload: `IMOVIES|${confirmationCode}|${movie.title}|${resolvedTheater}|${payload.seats.join(",")}|${payload.date}|${showtime.time}|INR:${totalAmount}`,
      status: "confirmed",
      createdAt: new Date().toISOString(),
    };
    const bookings = readLocal(LOCAL_BOOKINGS_KEY, []);
    bookings.unshift(booking);
    writeLocal(LOCAL_BOOKINGS_KEY, bookings);
    return booking;
  }

  async function cancelBooking(bookingId) {
    if (useServerApi) {
      try {
        const res = await apiRequest(`/api/bookings/${encodeURIComponent(bookingId)}`, {
          method: "DELETE",
        });
        return res.booking;
      } catch (err) {
        if (err.status !== 404) throw err;
      }
    }
    const bookings = readLocal(LOCAL_BOOKINGS_KEY, []);
    const target = bookings.find((b) => b.id === bookingId);
    if (target) target.status = "cancelled";
    writeLocal(LOCAL_BOOKINGS_KEY, bookings);
    return target;
  }

  async function fetchMovieRequests() {
    if (useServerApi) {
      const res = await apiRequest("/api/movie-requests");
      return res.requests || [];
    }
    return readLocal(LOCAL_REQUESTS_KEY, []);
  }

  async function requestMissingMovie(title) {
    const clean = String(title || "").trim();
    if (clean.length < 2) throw new Error("Enter a movie name to request.");
    if (useServerApi) {
      const res = await apiRequest("/api/movie-requests", {
        method: "POST",
        body: JSON.stringify({ title: clean }),
      });
      return res;
    }
    const list = readLocal(LOCAL_REQUESTS_KEY, []);
    const existing = list.find((r) => r.title.toLowerCase() === clean.toLowerCase());
    if (existing) {
      existing.votes = (existing.votes || 1) + 1;
      writeLocal(LOCAL_REQUESTS_KEY, list);
      return { request: existing, requests: list };
    }
    const entry = {
      id: `req_${Date.now()}`,
      title: clean,
      votes: 1,
      status: "Requested",
      createdAt: new Date().toISOString(),
    };
    list.unshift(entry);
    writeLocal(LOCAL_REQUESTS_KEY, list);
    return { request: entry, requests: list };
  }

  function ensureBookableReRelease(m) {
    const price = Math.max(50, Number(m.price) || 260);
    const vipPrice = Math.max(price + 80, Number(m.vipPrice) || price + 180);
    const prefix = String(m.id || "rr").replace(/[^a-z0-9]/gi, "").slice(0, 8) || "rr";
    const showtimes =
      Array.isArray(m.showtimes) && m.showtimes.length
        ? m.showtimes
        : [
            { id: `${prefix}-1`, time: "11:15 AM", screen: "IMAX Classic • Screen 1", format: "IMAX" },
            { id: `${prefix}-2`, time: "03:30 PM", screen: "Dolby Atmos • Screen 2", format: "2D" },
            { id: `${prefix}-3`, time: "07:45 PM", screen: "Gold Recliner • Screen 4", format: "VIP" },
          ];
    const occupiedByShowtime =
      m.occupiedByShowtime && Object.keys(m.occupiedByShowtime).length
        ? m.occupiedByShowtime
        : {
            [showtimes[0].id]: ["C4", "C5", "D5"],
            [showtimes[1].id]: ["D4", "D5", "E5"],
            [showtimes[2].id]: ["F4", "F5"],
          };
    return {
      ...m,
      price,
      vipPrice,
      duration: m.duration || "2h 25m",
      rating: String(m.rating || "8.7"),
      certificate: m.certificate || "UA",
      language: m.language || "English • Special Re-Release",
      synopsis: m.synopsis || `${m.title} returns to IMOVIES screens for a limited special encore run.`,
      showtimes,
      occupiedByShowtime,
    };
  }

  function enrichReReleasesAvailability(list, targetDate = "") {
    const todayISO = getLocalTodayISO();
    const cleanDate = String(targetDate || todayISO).trim();
    const bookings = readLocal(LOCAL_BOOKINGS_KEY, []);
    const TOTAL_SEATS = 70;
    return list.map((raw) => {
      const movie = ensureBookableReRelease(raw);
      const occupiedMap = {};
      const availabilityByShowtime = {};
      for (const st of movie.showtimes) {
        const base =
          cleanDate === todayISO ? (movie.occupiedByShowtime && movie.occupiedByShowtime[st.id]) || [] : [];
        const extra = bookings
          .filter(
            (b) =>
              b.movieId === movie.id &&
              b.showtimeId === st.id &&
              b.status !== "cancelled" &&
              (!b.date || b.date === cleanDate)
          )
          .flatMap((b) => b.seats);
        const occ = Array.from(new Set([...base, ...extra]));
        occupiedMap[st.id] = occ;
        availabilityByShowtime[st.id] = {
          totalSeats: TOTAL_SEATS,
          occupiedSeats: occ.length,
          availableSeats: Math.max(0, TOTAL_SEATS - occ.length),
        };
      }
      return { ...movie, selectedDate: cleanDate, occupiedByShowtime: occupiedMap, availabilityByShowtime };
    });
  }

  function readLocalReReleases() {
    const stored = localStorage.getItem(LOCAL_RERELEASES_KEY);
    if (!stored) {
      const seeded = DEFAULT_LOCAL_RERELEASES.map(ensureBookableReRelease);
      writeLocal(LOCAL_RERELEASES_KEY, seeded);
      return seeded;
    }
    return readLocal(LOCAL_RERELEASES_KEY, []).map(ensureBookableReRelease);
  }

  async function fetchReReleases(targetDate = "") {
    const cleanDate = String(targetDate || getLocalTodayISO()).trim();
    if (useServerApi) {
      try {
        const qs = cleanDate ? `?date=${encodeURIComponent(cleanDate)}` : "";
        const res = await apiRequest(`/api/re-releases${qs}`);
        return (res.reReleases || []).map(ensureBookableReRelease);
      } catch (err) {
        if (err.status !== 404) throw err;
      }
    }
    return enrichReReleasesAvailability(readLocalReReleases(), cleanDate);
  }

  async function addReRelease(movieData) {
    const title = String(movieData.title || "").trim();
    if (title.length < 2) throw new Error("Enter a Re-Release movie name (at least 2 characters).");
    if (useServerApi) {
      try {
        const res = await apiRequest("/api/re-releases", {
          method: "POST",
          body: JSON.stringify(movieData),
        });
        return ensureBookableReRelease(res.movie);
      } catch (err) {
        if (err.status !== 404) throw err;
      }
    }
    const list = readLocalReReleases();
    const existing = list.find((m) => m.title.toLowerCase() === title.toLowerCase());
    if (existing) return existing;
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || Date.now();
    const entry = ensureBookableReRelease({
      id: `rr-${slug}`,
      title,
      wikiTitle: title,
      originalYear: Number(movieData.originalYear) || 2015,
      reReleaseTag: String(movieData.reReleaseTag || "Special Encore Screening").trim(),
      genre: String(movieData.genre || "Classic").split(",").map((g) => g.trim()).filter(Boolean),
      price: Number(movieData.price) || 260,
      posterUrl: String(movieData.posterUrl || "").trim() || "/posters/inception.svg",
      fallbackPoster: "/posters/inception.svg",
      posterGradient: "linear-gradient(135deg, #1b1464 0%, #7b1fa2 48%, #ff2e63 100%)",
      selected: false,
      createdAt: new Date().toISOString(),
    });
    list.push(entry);
    writeLocal(LOCAL_RERELEASES_KEY, list);
    return entry;
  }

  async function selectReRelease(movieId, selected) {
    if (useServerApi) {
      try {
        const res = await apiRequest(`/api/re-releases/${encodeURIComponent(movieId)}/select`, {
          method: "PATCH",
          body: JSON.stringify({ selected }),
        });
        return res.movie;
      } catch (err) {
        if (err.status !== 404) throw err;
      }
    }
    const list = readLocalReReleases();
    const target = list.find((m) => m.id === movieId);
    if (!target) throw new Error("Re-Release movie not found.");
    target.selected = typeof selected === "boolean" ? selected : !target.selected;
    writeLocal(LOCAL_RERELEASES_KEY, list);
    return target;
  }

  async function clearReReleaseSelection() {
    if (useServerApi) {
      try {
        const res = await apiRequest("/api/re-releases/clear-selection", {
          method: "POST",
          body: JSON.stringify({}),
        });
        return res.reReleases || [];
      } catch (err) {
        if (err.status !== 404) throw err;
      }
    }
    const list = readLocalReReleases().map((m) => ({ ...m, selected: false }));
    writeLocal(LOCAL_RERELEASES_KEY, list);
    return list;
  }

  async function removeReRelease(movieId) {
    if (useServerApi) {
      try {
        const res = await apiRequest(`/api/re-releases/${encodeURIComponent(movieId)}`, {
          method: "DELETE",
        });
        return res.removed;
      } catch (err) {
        if (err.status !== 404) throw err;
      }
    }
    const list = readLocalReReleases().filter((m) => m.id !== movieId);
    writeLocal(LOCAL_RERELEASES_KEY, list);
    return { id: movieId };
  }

  window.IMoviesAPI = {
    getToken,
    getUser,
    clearSession,
    sendOtp,
    verifyOtp,
    register,
    login,
    fetchCurrentUser,
    fetchMovies,
    fetchTheaters,
    fetchSnacks,
    addMovie,
    removeMovie,
    fetchReReleases,
    addReRelease,
    selectReRelease,
    clearReReleaseSelection,
    removeReRelease,
    createRazorpayOrder,
    fetchMovieRequests,
    requestMissingMovie,
    fetchBookings,
    createBooking,
    cancelBooking,
  };
  window.CineVaultAPI = window.IMoviesAPI;
})();
