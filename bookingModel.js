const crypto = require("crypto");
const { getCollection } = require("../config/database");
const { getLocalTodayISO, computeOccupiedSeats } = require("./movieModel");
const { normalizeReReleaseDoc } = require("./reReleaseModel");

const VIP_ROWS = new Set(["F", "G"]);
const CONVENIENCE_FEE_PER_SEAT = 30;
const GST_RATE = 0.03; // 3% GST

async function listByUser(userId) {
  const bookings = await getCollection("bookings").find({ userId });
  return bookings.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function createRazorpayOrder(amountInr) {
  const cleanAmount = Math.max(1, Number(amountInr) || 1);
  return {
    orderId: `order_${crypto.randomBytes(7).toString("hex")}`,
    amountPaise: Math.round(cleanAmount * 100),
    currency: "INR",
    gateway: "Razorpay",
    keyId: process.env.RAZORPAY_KEY_ID || "rzp_test_IMoviesDemoKey",
  };
}

async function createBooking(user, payload) {
  const {
    movieId,
    showtimeId,
    theaterId,
    theaterName,
    date,
    seats,
    snacks,
    paymentMethod,
    paymentSummary,
    razorpayOrderId,
    razorpayPaymentId,
  } = payload;

  let movie = await getCollection("movies").findOne({ id: movieId });
  if (!movie) {
    const rrMovie = await getCollection("rereleases").findOne({ id: movieId });
    if (rrMovie) {
      movie = normalizeReReleaseDoc(rrMovie);
    }
  }
  if (!movie) {
    const err = new Error("Selected movie was not found.");
    err.status = 404;
    throw err;
  }

  const showtime = (movie.showtimes || []).find((s) => s.id === showtimeId);
  if (!showtime) {
    const err = new Error("Selected showtime was not found.");
    err.status = 404;
    throw err;
  }

  if (!Array.isArray(seats) || seats.length === 0 || seats.length > 8) {
    const err = new Error("Select between 1 and 8 seats per booking.");
    err.status = 400;
    throw err;
  }

  const todayISO = getLocalTodayISO();
  const bookingDate = String(date || todayISO).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(bookingDate) || bookingDate < todayISO) {
    const err = new Error("Past dates cannot be booked. Please select today or an upcoming date.");
    err.status = 400;
    throw err;
  }

  const bookingsCol = getCollection("bookings");
  const allBookings = await bookingsCol.find({ movieId, showtimeId });
  const cleanSeats = Array.from(new Set(seats.map((s) => String(s).trim().toUpperCase())));
  const occupied = new Set(computeOccupiedSeats(movie, showtimeId, allBookings, bookingDate));
  const conflicts = cleanSeats.filter((seat) => occupied.has(seat));
  if (conflicts.length > 0) {
    const err = new Error(`Seat(s) ${conflicts.join(", ")} are already reserved. Please choose others.`);
    err.status = 409;
    throw err;
  }

  let ticketSubtotal = 0;
  for (const seat of cleanSeats) {
    const row = seat.charAt(0);
    ticketSubtotal += VIP_ROWS.has(row) ? movie.vipPrice : movie.price;
  }

  const snackCatalog = await getCollection("snacks").find({});
  const cleanSnacks = [];
  let snacksSubtotal = 0;
  if (Array.isArray(snacks)) {
    for (const item of snacks) {
      const qty = Math.max(0, Math.min(10, Number(item.qty) || 0));
      if (!qty) continue;
      const found = snackCatalog.find((s) => s.id === item.id);
      if (found) {
        const lineTotal = found.price * qty;
        snacksSubtotal += lineTotal;
        cleanSnacks.push({ id: found.id, name: found.name, price: found.price, qty, lineTotal });
      }
    }
  }

  const convenienceFee = Number((cleanSeats.length * CONVENIENCE_FEE_PER_SEAT).toFixed(2));
  const taxableBase = ticketSubtotal + snacksSubtotal + convenienceFee;
  const gstAmount = Number((taxableBase * GST_RATE).toFixed(2));
  const totalAmount = Number((taxableBase + gstAmount).toFixed(2));

  const theaters = await getCollection("theaters").find({});
  const matchedTheater = theaters.find((t) => t.id === theaterId);
  const resolvedTheater =
    (matchedTheater && matchedTheater.name) ||
    String(theaterName || "").trim() ||
    (theaters[0] && theaters[0].name) ||
    "PVR ICON: Phoenix Marketcity";

  const confirmationCode = `IMV-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const transactionId =
    String(razorpayPaymentId || "").trim() || `pay_${crypto.randomBytes(6).toString("hex")}`;
  const orderId =
    String(razorpayOrderId || "").trim() || `order_${crypto.randomBytes(6).toString("hex")}`;

  const booking = {
    id: `bk_${crypto.randomBytes(5).toString("hex")}`,
    confirmationCode,
    transactionId,
    razorpayOrderId: orderId,
    gateway: "Razorpay",
    userId: user.id,
    userName: user.name,
    userPhone: user.phone || "",
    movieId: movie.id,
    movieTitle: movie.title,
    posterUrl: movie.posterUrl || "",
    fallbackPoster: movie.fallbackPoster || "",
    posterGradient: movie.posterGradient,
    theaterId: (matchedTheater && matchedTheater.id) || String(theaterId || ""),
    theaterName: resolvedTheater,
    showtimeId: showtime.id,
    showtimeLabel: showtime.time,
    screen: showtime.screen,
    format: showtime.format,
    date: bookingDate,
    seats: cleanSeats,
    snacks: cleanSnacks,
    ticketSubtotal,
    snacksSubtotal,
    convenienceFee,
    gstRate: 3,
    gstAmount,
    totalAmount,
    currency: "INR",
    paymentMethod: String(paymentMethod || "Razorpay / UPI QR").trim(),
    paymentSummary: String(paymentSummary || "Razorpay UPI Instant").trim(),
    qrPayload: `IMOVIES|${confirmationCode}|${movie.title}|${resolvedTheater}|${cleanSeats.join(",")}|${bookingDate}|${showtime.time}|INR:${totalAmount}`,
    status: "confirmed",
    createdAt: new Date().toISOString(),
  };

  await bookingsCol.insertOne(booking);
  return booking;
}

async function cancelBooking(userId, bookingId) {
  const bookingsCol = getCollection("bookings");
  const booking = await bookingsCol.findOne({ id: bookingId, userId });
  if (!booking) {
    const err = new Error("Booking not found.");
    err.status = 404;
    throw err;
  }
  const cancelledAt = new Date().toISOString();
  await bookingsCol.updateOne({ id: bookingId, userId }, { $set: { status: "cancelled", cancelledAt } });
  booking.status = "cancelled";
  booking.cancelledAt = cancelledAt;
  return booking;
}

module.exports = {
  GST_RATE,
  CONVENIENCE_FEE_PER_SEAT,
  listByUser,
  createRazorpayOrder,
  createBooking,
  cancelBooking,
};
