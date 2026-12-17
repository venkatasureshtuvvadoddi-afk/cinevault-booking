const userModel = require("../models/userModel");
const bookingModel = require("../models/bookingModel");
const { sendJson, readJsonBody, handleError } = require("./httpHelpers");

async function listBookings(req, res) {
  try {
    const user = await userModel.findFromAuthHeader(req.headers.authorization || "");
    if (!user) {
      return sendJson(res, 401, { error: "Please sign in to view your bookings." });
    }
    const bookings = await bookingModel.listByUser(user.id);
    return sendJson(res, 200, { bookings });
  } catch (err) {
    return handleError(res, err);
  }
}

async function createRazorpayOrder(req, res) {
  try {
    const user = await userModel.findFromAuthHeader(req.headers.authorization || "");
    if (!user) {
      return sendJson(res, 401, { error: "Please sign in to initiate Razorpay checkout." });
    }
    const body = await readJsonBody(req);
    const order = bookingModel.createRazorpayOrder(body.amount);
    return sendJson(res, 201, { order });
  } catch (err) {
    return handleError(res, err);
  }
}

async function createBooking(req, res) {
  try {
    const user = await userModel.findFromAuthHeader(req.headers.authorization || "");
    if (!user) {
      return sendJson(res, 401, { error: "Please sign in to complete your booking." });
    }
    const body = await readJsonBody(req);
    const booking = await bookingModel.createBooking(user, body);
    return sendJson(res, 201, { booking });
  } catch (err) {
    return handleError(res, err);
  }
}

async function cancelBooking(req, res, pathname) {
  try {
    const user = await userModel.findFromAuthHeader(req.headers.authorization || "");
    if (!user) {
      return sendJson(res, 401, { error: "Unauthorized" });
    }
    const bookingId = pathname.slice("/api/bookings/".length).trim();
    const booking = await bookingModel.cancelBooking(user.id, bookingId);
    return sendJson(res, 200, { booking });
  } catch (err) {
    return handleError(res, err);
  }
}

module.exports = {
  listBookings,
  createRazorpayOrder,
  createBooking,
  cancelBooking,
};
