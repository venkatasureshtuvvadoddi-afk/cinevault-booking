const authController = require("../controllers/authController");
const movieController = require("../controllers/movieController");
const bookingController = require("../controllers/bookingController");
const viewController = require("../controllers/viewController");
const { getDatabaseInfo } = require("../config/database");
const { sendJson } = require("../controllers/httpHelpers");

function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const rawPathname = url.pathname;
  const pathname = rawPathname.length > 1 ? rawPathname.replace(/\/+$/, "") : rawPathname;
  const method = req.method;

  if (!pathname.startsWith("/api/")) {
    return viewController.serveViewOrAsset(req, res, pathname);
  }

  if (method === "GET" && pathname === "/api/health") {
    return sendJson(res, 200, {
      ok: true,
      service: "IMOVIES API",
      database: getDatabaseInfo(),
    });
  }

  // Auth & Mandatory Mobile OTP routes
  if (method === "POST" && pathname === "/api/auth/send-otp") {
    return authController.sendOtp(req, res);
  }
  if (method === "POST" && pathname === "/api/auth/verify-otp") {
    return authController.verifyOtp(req, res);
  }
  if (method === "POST" && pathname === "/api/auth/register") {
    return authController.register(req, res);
  }
  if (method === "POST" && pathname === "/api/auth/login") {
    return authController.login(req, res);
  }
  if (method === "GET" && pathname === "/api/auth/me") {
    return authController.me(req, res);
  }

  // Movie, Theater & Snack routes
  if (method === "GET" && pathname === "/api/movies") {
    return movieController.listMovies(req, res, url);
  }
  if (method === "POST" && pathname === "/api/movies") {
    return movieController.createMovie(req, res);
  }
  if (method === "DELETE" && pathname.startsWith("/api/movies/")) {
    return movieController.deleteMovie(req, res, pathname);
  }
  if (method === "GET" && pathname === "/api/theaters") {
    return movieController.listTheaters(req, res);
  }
  if (method === "GET" && pathname === "/api/snacks") {
    return movieController.listSnacks(req, res);
  }
  if (method === "GET" && pathname === "/api/movie-requests") {
    return movieController.listRequests(req, res);
  }
  if (method === "POST" && pathname === "/api/movie-requests") {
    return movieController.createRequest(req, res);
  }

  // Re-Release Movies routes
  if (method === "GET" && pathname === "/api/re-releases") {
    return movieController.listReReleases(req, res, url);
  }
  if (method === "POST" && pathname === "/api/re-releases") {
    return movieController.createReRelease(req, res);
  }
  if (method === "POST" && pathname === "/api/re-releases/clear-selection") {
    return movieController.clearReReleaseSelections(req, res);
  }
  if (method === "PATCH" && pathname.startsWith("/api/re-releases/") && pathname.endsWith("/select")) {
    return movieController.selectReRelease(req, res, pathname);
  }
  if (method === "DELETE" && pathname.startsWith("/api/re-releases/")) {
    return movieController.deleteReRelease(req, res, pathname);
  }

  // Booking & Razorpay Payment routes
  if (method === "POST" && pathname === "/api/payments/razorpay-order") {
    return bookingController.createRazorpayOrder(req, res);
  }
  if (method === "GET" && pathname === "/api/bookings") {
    return bookingController.listBookings(req, res);
  }
  if (method === "POST" && pathname === "/api/bookings") {
    return bookingController.createBooking(req, res);
  }
  if (method === "DELETE" && pathname.startsWith("/api/bookings/")) {
    return bookingController.cancelBooking(req, res, pathname);
  }

  return sendJson(res, 404, { error: "Endpoint not found" });
}

module.exports = {
  handleRequest,
};
