const crypto = require("crypto");
const { getCollection } = require("../config/database");

function getLocalTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function computeOccupiedSeats(movie, showtimeId, bookings, targetDate = getLocalTodayISO()) {
  const todayISO = getLocalTodayISO();
  const cleanDate = String(targetDate || todayISO).trim();
  const base = cleanDate === todayISO ? (movie.occupiedByShowtime && movie.occupiedByShowtime[showtimeId]) || [] : [];
  const booked = bookings
    .filter(
      (b) =>
        b.movieId === movie.id &&
        b.showtimeId === showtimeId &&
        b.status !== "cancelled" &&
        (!b.date || b.date === cleanDate)
    )
    .flatMap((b) => b.seats);
  return Array.from(new Set([...base, ...booked]));
}

async function getAllMovies(targetDate = getLocalTodayISO()) {
  const cleanDate = String(targetDate || getLocalTodayISO()).trim();
  const TOTAL_SEATS = 80;
  const [movies, bookings] = await Promise.all([
    getCollection("movies").find({}),
    getCollection("bookings").find({}),
  ]);

  return movies.map((movie) => {
    const occupiedMap = {};
    const availabilityByShowtime = {};
    for (const st of movie.showtimes || []) {
      const occ = computeOccupiedSeats(movie, st.id, bookings, cleanDate);
      occupiedMap[st.id] = occ;
      availabilityByShowtime[st.id] = {
        totalSeats: TOTAL_SEATS,
        occupiedSeats: occ.length,
        availableSeats: Math.max(0, TOTAL_SEATS - occ.length),
      };
    }
    return {
      ...movie,
      selectedDate: cleanDate,
      occupiedByShowtime: occupiedMap,
      availabilityByShowtime,
    };
  });
}

async function addMovie(body) {
  const title = String(body.title || "").trim();
  if (title.length < 2) {
    const err = new Error("Please provide a movie title (at least 2 characters).");
    err.status = 400;
    throw err;
  }

  const moviesCol = getCollection("movies");
  const allMovies = await moviesCol.find({});
  const existing = allMovies.find(
    (m) => m.id === body.id || m.title.toLowerCase() === title.toLowerCase()
  );
  if (existing) {
    return { movie: existing, alreadyExists: true };
  }

  const baseSlug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "movie";
  let id = baseSlug;
  if (allMovies.some((m) => m.id === id)) {
    id = `${baseSlug}-${crypto.randomBytes(2).toString("hex")}`;
  }

  const genres = Array.isArray(body.genre)
    ? body.genre.map((g) => String(g).trim()).filter(Boolean)
    : String(body.genre || "Drama")
        .split(",")
        .map((g) => g.trim())
        .filter(Boolean);

  const price = Math.max(50, Math.min(5000, Number(body.price) || 280));
  const vipPrice = Math.max(price + 80, Math.min(8000, Number(body.vipPrice) || price + 180));
  const prefix = id.replace(/[^a-z0-9]/g, "").slice(0, 4) || "mv";
  const language = String(body.language || "English • IMAX Laser").trim();
  const isImaxEnglish =
    typeof body.isImaxEnglish === "boolean"
      ? body.isImaxEnglish
      : /imax/i.test(language) && /english/i.test(language);

  const newMovie = {
    id,
    title,
    tagline: String(body.tagline || "Now showing in IMOVIES theaters.").trim(),
    genre: genres.length ? genres : ["Drama"],
    isImaxEnglish,
    duration: String(body.duration || "2h 10m").trim(),
    rating: String(body.rating || "8.5").trim(),
    certificate: String(body.certificate || "UA").trim(),
    language,
    releaseYear: Number(body.releaseYear) || 2026,
    price,
    vipPrice,
    posterUrl: String(body.posterUrl || "").trim(),
    fallbackPoster: String(body.fallbackPoster || "").trim(),
    accent: String(body.accent || "#ff2e63").trim(),
    posterGradient:
      String(body.posterGradient || "").trim() ||
      "linear-gradient(135deg, #1b1464 0%, #7b1fa2 48%, #ff3366 100%)",
    director: String(body.director || "Featured Director").trim(),
    cast: Array.isArray(body.cast) ? body.cast : [],
    synopsis: String(
      body.synopsis || "Experience this feature presentation on our IMAX and Dolby Atmos screens."
    ).trim(),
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
    createdAt: new Date().toISOString(),
  };

  await moviesCol.insertOne(newMovie);
  return { movie: newMovie, alreadyExists: false };
}

async function removeMovie(movieId) {
  const id = String(movieId || "").trim();
  const moviesCol = getCollection("movies");
  const existing = await moviesCol.findOne({ id });
  if (!existing) {
    const err = new Error("Movie not found.");
    err.status = 404;
    throw err;
  }
  await moviesCol.deleteOne({ id });
  return existing;
}

async function getTheaters() {
  return getCollection("theaters").find({});
}

async function getSnacks() {
  return getCollection("snacks").find({});
}

async function getMovieRequests() {
  return getCollection("movierequests").find({});
}

async function addMovieRequest(titleInput) {
  const title = String(titleInput || "").trim();
  if (title.length < 2) {
    const err = new Error("Enter a movie name to request.");
    err.status = 400;
    throw err;
  }
  const reqCol = getCollection("movierequests");
  const all = await reqCol.find({});
  const existing = all.find((r) => r.title.toLowerCase() === title.toLowerCase());
  if (existing) {
    const nextVotes = (existing.votes || 1) + 1;
    const updatedAt = new Date().toISOString();
    await reqCol.updateOne({ id: existing.id }, { $set: { votes: nextVotes, updatedAt } });
    existing.votes = nextVotes;
    existing.updatedAt = updatedAt;
    const requests = await reqCol.find({});
    return { request: existing, requests, created: false };
  }
  const entry = {
    id: `req_${crypto.randomBytes(4).toString("hex")}`,
    title,
    votes: 1,
    status: "Requested",
    createdAt: new Date().toISOString(),
  };
  await reqCol.insertOne(entry);
  const requests = await reqCol.find({});
  return { request: entry, requests, created: true };
}

module.exports = {
  getLocalTodayISO,
  computeOccupiedSeats,
  getAllMovies,
  addMovie,
  removeMovie,
  getTheaters,
  getSnacks,
  getMovieRequests,
  addMovieRequest,
};
