const userModel = require("../models/userModel");
const { sendJson, readJsonBody, handleError } = require("./httpHelpers");

async function sendOtp(req, res) {
  try {
    const body = await readJsonBody(req);
    const result = await userModel.sendMobileOtp(body.phone);
    return sendJson(res, 200, result);
  } catch (err) {
    return handleError(res, err);
  }
}

async function verifyOtp(req, res) {
  try {
    const body = await readJsonBody(req);
    const result = await userModel.verifyMobileOtp(body.phone, body.otp);
    return sendJson(res, 200, result);
  } catch (err) {
    return handleError(res, err);
  }
}

async function register(req, res) {
  try {
    const body = await readJsonBody(req);
    const result = await userModel.createUser(body);
    return sendJson(res, 201, result);
  } catch (err) {
    return handleError(res, err);
  }
}

async function login(req, res) {
  try {
    const body = await readJsonBody(req);
    const result = await userModel.authenticate(body);
    return sendJson(res, 200, result);
  } catch (err) {
    return handleError(res, err);
  }
}

async function me(req, res) {
  try {
    const user = await userModel.findFromAuthHeader(req.headers.authorization || "");
    if (!user) {
      return sendJson(res, 401, { error: "Unauthorized" });
    }
    return sendJson(res, 200, { user });
  } catch (err) {
    return handleError(res, err);
  }
}

module.exports = {
  sendOtp,
  verifyOtp,
  register,
  login,
  me,
};
