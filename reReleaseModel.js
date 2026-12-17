const crypto = require("crypto");
const { getCollection } = require("../config/database");
const { getLocalTodayISO, computeOccupiedSeats } = require("./movieModel");

function buildDefaultShowtimes(movieId) {
  const prefix = String(movieId || "rr").replace(/[^a-z0-9]/gi, "").slice(0, 8) || "rr";
  return [
    { id: `${prefix}-1`, time: "11:15 AM", screen: "IMAX Classic • Screen 1", format: "IMAX" },
    { id: `${prefix}-2`, time: "03:30 PM", screen: "Dolby Atmos • Screen 2", format: "2D" },
    { id: `${prefix}-3`, time: "07:45 PM", screen: "Gold Recliner • Screen 4", format: "VIP" },
  ];
}

function buildDefaultOccupied(showtimes) {
  return {
    [showtimes[0].id]: ["C4", "C5", "D5"],
    [showtimes[1].id]: ["D4", "D5", "E5"],
    [showtimes[2].id]: ["F4", "F5"],
  };
}

function normalizeReReleaseDoc(movie) {
  const price = Math.max(50, Number(movie.price) || 260);
  const vipPrice = Math.max(price + 80, Number(movie.vipPrice) || price + 180);
  const showtimes = Array.isArray(movie.showtimes) && movie.showtimes.length
    ? movie.showtimes
    : buildDefaultShowtimes(movie.id);
  const occupiedByShowtime =
    movie.occupiedByShowtime && Object.keys(movie.occupiedByShowtime).length
      ? movie.occupiedByShowtime
      : buildDefaultOccupied(showtimes);
  return {
    ...movie,
    price,
    vipPrice,
    duration: movie.duration || "2h 25m",
    rating: String(movie.rating || "8.7"),
    certificate: movie.certificate || "UA",
    language: movie.language || "English • Special Re-Release",
    synopsis:
      movie.synopsis ||
      `${movie.title} returns to IMOVIES big screens for a limited special encore run.`,
    showtimes,
    occupiedByShowtime,
  };
}

const DEFAULT_RE_RELEASES = [
  {
    id: "rr-interstellar",
    title: "Interstellar",
    wikiTitle: "Interstellar (film)",
    originalYear: 2014,
    reReleaseTag: "IMAX 70mm Anniversary Return",
    language: "English • IMAX Laser",
    genre: ["Sci-Fi", "Adventure"],
    price: 320,
    posterUrl: "/posters/interstellar.svg",
    fallbackPoster: "/posters/interstellar.svg",
    posterGradient: "linear-gradient(135deg, #0b1021 0%, #1d3557 52%, #f59e0b 100%)",
    selected: false,
    createdAt: "2026-12-01T10:00:00.000Z",
  },
  {
    id: "rr-inception",
    title: "Inception",
    wikiTitle: "Inception",
    originalYear: 2010,
    reReleaseTag: "Director's Cut Encore",
    language: "English • Dolby Atmos",
    genre: ["Sci-Fi", "Action", "Thriller"],
    price: 280,
    posterUrl: "/posters/inception.svg",
    fallbackPoster: "/posters/inception.svg",
    posterGradient: "linear-gradient(135deg, #0f172a 0%, #334155 50%, #38bdf8 100%)",
    selected: false,
    createdAt: "2026-12-01T10:05:00.000Z",
  },
  {
    id: "rr-rrr",
    title: "RRR",
    wikiTitle: "RRR (film)",
    originalYear: 2022,
    reReleaseTag: "Fan Celebration Screening",
    language: "Telugu / Hindi • IMAX",
    genre: ["Action", "Drama"],
    price: 260,
    posterUrl: "/posters/rrr.svg",
    fallbackPoster: "/posters/rrr.svg",
    posterGradient: "linear-gradient(135deg, #2b0909 0%, #991b1b 50%, #f59e0b 100%)",
    selected: false,
    createdAt: "2026-12-01T10:10:00.000Z",
  },
  {
    id: "rr-avatar-2",
    title: "Avatar: The Way of Water",
    wikiTitle: "Avatar: The Way of Water",
    originalYear: 2022,
    reReleaseTag: "3D Laser Re-Release",
    language: "English • IMAX 3D",
    genre: ["Sci-Fi", "Adventure"],
    price: 350,
    posterUrl: "/posters/avatar-way-of-water.svg",
    fallbackPoster: "/posters/avatar-way-of-water.svg",
    posterGradient: "linear-gradient(135deg, #042f2e 0%, #0e7490 50%, #22d3ee 100%)",
    selected: false,
    createdAt: "2026-12-01T10:15:00.000Z",
  },
  {
    id: "rr-top-gun-maverick",
    title: "Top Gun: Maverick",
    wikiTitle: "Top Gun: Maverick",
    originalYear: 2022,
    reReleaseTag: "4DX Special Run",
    language: "English • 4DX",
    genre: ["Action", "Drama"],
    price: 300,
    posterUrl: "/posters/top-gun-maverick.svg",
    fallbackPoster: "/posters/top-gun-maverick.svg",
    posterGradient: "linear-gradient(135deg, #1e1b4b 0%, #b45309 52%, #f97316 100%)",
    selected: false,
    createdAt: "2026-12-01T10:20:00.000Z",
  },
  {
    id: "rr-dune-part-two",
    title: "Dune: Part Two",
    wikiTitle: "Dune: Part Two",
    originalYear: 2024,
    reReleaseTag: "IMAX Encore Week",
    language: "English • IMAX",
    genre: ["Sci-Fi", "Adventure"],
    price: 340,
    posterUrl: "/posters/dune-part-two.svg",
    fallbackPoster: "/posters/dune-part-two.svg",
    posterGradient: "linear-gradient(135deg, #1c1917 0%, #9a3412 52%, #fbbf24 100%)",
    selected: false,
    createdAt: "2026-12-01T10:25:00.000Z",
  },
];

let initialSeedAttempted = false;

async function ensureSeededIfFirstRun() {
  if (initialSeedAttempted) return;
  initialSeedAttempted = true;
  const col = getCollection("rereleases");
  const count = await col.countDocuments();
  if (count === 0) {
    await col.insertMany(DEFAULT_RE_RELEASES.map((m) => ({ ...m })));
  }
}

async function listReReleases(targetDate = getLocalTodayISO()) {
  await ensureSeededIfFirstRun();
  const cleanDate = String(targetDate || getLocalTodayISO()).trim();
  const TOTAL_SEATS = 70;
  const [docs, bookings] = await Promise.all([
    getCollection("rereleases").find({}),
    getCollection("bookings").find({}),
  ]);

  return docs.map((raw) => {
    const movie = normalizeReReleaseDoc(raw);
    const occupiedMap = {};
    const availabilityByShowtime = {};
    for (const st of movie.showtimes) {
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

async function addReRelease(body = {}) {
  await ensureSeededIfFirstRun();
  const title = String(body.title || "").trim();
  if (title.length < 2) {
    const err = new Error("Please enter a Re-Release movie name (at least 2 characters).");
    err.status = 400;
    throw err;
  }

  const col = getCollection("rereleases");
  const all = await col.find({});
  const existing = all.find((m) => m.title.toLowerCase() === title.toLowerCase());
  if (existing) {
    return { movie: existing, alreadyExists: true };
  }

  const baseSlug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "classic";
  let id = `rr-${baseSlug}`;
  if (all.some((m) => m.id === id)) {
    id = `rr-${baseSlug}-${crypto.randomBytes(2).toString("hex")}`;
  }

  const genres = Array.isArray(body.genre)
    ? body.genre.map((g) => String(g).trim()).filter(Boolean)
    : String(body.genre || "Classic")
        .split(",")
        .map((g) => g.trim())
        .filter(Boolean);

  const posterUrl = String(body.posterUrl || "").trim();
  const fallbackPoster = String(body.fallbackPoster || posterUrl || "/posters/inception.svg").trim();
  const price = Math.max(50, Math.min(5000, Number(body.price) || 260));
  const vipPrice = Math.max(price + 80, Math.min(8000, Number(body.vipPrice) || price + 180));
  const originalYear = Number(body.originalYear) || 2015;
  const showtimes = buildDefaultShowtimes(id);
  const occupiedByShowtime = buildDefaultOccupied(showtimes);

  const entry = {
    id,
    title,
    wikiTitle: String(body.wikiTitle || title).trim(),
    originalYear,
    reReleaseTag: String(body.reReleaseTag || "Special Re-Release Screening").trim(),
    language: String(body.language || "English • Special Re-Release").trim(),
    genre: genres.length ? genres : ["Classic"],
    duration: String(body.duration || "2h 20m").trim(),
    rating: String(body.rating || "8.6").trim(),
    certificate: String(body.certificate || "UA").trim(),
    synopsis: String(body.synopsis || `${title} returns to IMOVIES screens for a special encore run.`).trim(),
    price,
    vipPrice,
    posterUrl: posterUrl || fallbackPoster,
    fallbackPoster,
    posterGradient:
      String(body.posterGradient || "").trim() ||
      "linear-gradient(135deg, #1b1464 0%, #7b1fa2 48%, #ff2e63 100%)",
    showtimes,
    occupiedByShowtime,
    selected: Boolean(body.selected),
    createdAt: new Date().toISOString(),
  };

  await col.insertOne(entry);
  return { movie: entry, alreadyExists: false };
}

async function setReReleaseSelected(movieId, selected) {
  await ensureSeededIfFirstRun();
  const id = String(movieId || "").trim();
  const col = getCollection("rereleases");
  const existing = await col.findOne({ id });
  if (!existing) {
    const err = new Error("Re-Release movie not found.");
    err.status = 404;
    throw err;
  }
  const nextSelected = typeof selected === "boolean" ? selected : !existing.selected;
  await col.updateOne({ id }, { $set: { selected: nextSelected } });
  return { ...existing, selected: nextSelected };
}

async function clearAllReReleaseSelections() {
  await ensureSeededIfFirstRun();
  const col = getCollection("rereleases");
  const all = await col.find({});
  for (const item of all) {
    if (item.selected) {
      await col.updateOne({ id: item.id }, { $set: { selected: false } });
    }
  }
  return col.find({});
}

async function removeReRelease(movieId) {
  await ensureSeededIfFirstRun();
  const id = String(movieId || "").trim();
  const col = getCollection("rereleases");
  const existing = await col.findOne({ id });
  if (!existing) {
    const err = new Error("Re-Release movie not found.");
    err.status = 404;
    throw err;
  }
  await col.deleteOne({ id });
  return existing;
}

module.exports = {
  DEFAULT_RE_RELEASES,
  normalizeReReleaseDoc,
  listReReleases,
  addReRelease,
  setReReleaseSelected,
  clearAllReReleaseSelections,
  removeReRelease,
};
