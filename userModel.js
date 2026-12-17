const crypto = require("crypto");
const { TOKEN_SECRET, getCollection } = require("../config/database");

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, key] = String(storedHash).split(":");
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function normalizeMobile(phoneInput) {
  let digits = String(phoneInput || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(digits)) {
    const err = new Error("Please enter a valid 10-digit Indian mobile number (starting with 6–9).");
    err.status = 400;
    throw err;
  }
  return digits;
}

function signPayload(obj) {
  const payload = Buffer.from(JSON.stringify(obj)).toString("base64url");
  const sig = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifySignedPayload(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function createToken(user) {
  return signPayload({
    sub: user.id,
    email: user.email,
    iat: Date.now(),
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });
}

async function sendMobileOtp(phoneInput) {
  const mobile = normalizeMobile(phoneInput);
  const otp = String(crypto.randomInt(100000, 999999));
  const otps = getCollection("otpchallenges");

  await otps.deleteMany({ mobile });
  await otps.insertOne({
    mobile,
    otp,
    verified: false,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });

  return {
    mobile: `+91 ${mobile}`,
    expiresInSeconds: 300,
    demoOtp: otp,
  };
}

async function verifyMobileOtp(phoneInput, otpInput) {
  const mobile = normalizeMobile(phoneInput);
  const otp = String(otpInput || "").trim();
  if (!/^\d{6}$/.test(otp)) {
    const err = new Error("Please enter the 6-digit OTP sent to your mobile number.");
    err.status = 400;
    throw err;
  }

  const otps = getCollection("otpchallenges");
  const match = await otps.findOne({ mobile, otp });
  if (!match) {
    const err = new Error("Invalid OTP. Please check the code and try again.");
    err.status = 400;
    throw err;
  }
  if (Date.now() > match.expiresAt) {
    const err = new Error("OTP has expired. Please request a new OTP.");
    err.status = 400;
    throw err;
  }

  await otps.updateOne({ mobile, otp }, { $set: { verified: true } });

  const otpToken = signPayload({
    kind: "mobile_otp",
    mobile,
    exp: Date.now() + 10 * 60 * 1000,
  });
  return { verified: true, mobile: `+91 ${mobile}`, otpToken };
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || "",
    phoneVerified: Boolean(user.phoneVerified),
    tier: user.tier || "Premiere Member",
    createdAt: user.createdAt,
  };
}

async function findById(userId) {
  const users = getCollection("users");
  const user = await users.findOne({ id: userId });
  return user ? sanitizeUser(user) : null;
}

async function findFromAuthHeader(authHeader = "") {
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const claims = verifySignedPayload(token);
  if (!claims || !claims.sub) return null;
  return findById(claims.sub);
}

async function createUser({ name, email, phone, password, otpToken, otp }) {
  const cleanName = String(name || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanPassword = String(password || "");
  const mobile = normalizeMobile(phone);

  if (cleanName.length < 2) {
    const err = new Error("Please enter your full name (at least 2 characters).");
    err.status = 400;
    throw err;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    const err = new Error("Please enter a valid email address.");
    err.status = 400;
    throw err;
  }
  if (cleanPassword.length < 6) {
    const err = new Error("Password must be at least 6 characters long.");
    err.status = 400;
    throw err;
  }

  let otpOk = false;
  if (otpToken) {
    const claims = verifySignedPayload(otpToken);
    if (claims && claims.kind === "mobile_otp" && claims.mobile === mobile) {
      otpOk = true;
    }
  }
  if (!otpOk && otp) {
    await verifyMobileOtp(mobile, otp);
    otpOk = true;
  }
  if (!otpOk) {
    const err = new Error("Mobile OTP verification is mandatory before creating an account.");
    err.status = 400;
    throw err;
  }

  const users = getCollection("users");
  if (await users.findOne({ email: cleanEmail })) {
    const err = new Error("An account with this email already exists.");
    err.status = 409;
    throw err;
  }
  if (await users.findOne({ phone: `+91 ${mobile}` })) {
    const err = new Error("An account with this mobile number already exists.");
    err.status = 409;
    throw err;
  }

  const user = {
    id: `usr_${crypto.randomBytes(6).toString("hex")}`,
    name: cleanName,
    email: cleanEmail,
    phone: `+91 ${mobile}`,
    phoneVerified: true,
    tier: "Premiere Member",
    passwordHash: hashPassword(cleanPassword),
    createdAt: new Date().toISOString(),
  };

  await users.insertOne(user);
  await getCollection("otpchallenges").deleteMany({ mobile });

  return { token: createToken(user), user: sanitizeUser(user) };
}

async function authenticate({ email, password }) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanPassword = String(password || "");
  if (!cleanEmail || !cleanPassword) {
    const err = new Error("Email and password are required.");
    err.status = 400;
    throw err;
  }

  const users = getCollection("users");
  const user = await users.findOne({ email: cleanEmail });
  if (!user || !verifyPassword(cleanPassword, user.passwordHash)) {
    const err = new Error("Invalid email or password.");
    err.status = 401;
    throw err;
  }

  return { token: createToken(user), user: sanitizeUser(user) };
}

module.exports = {
  normalizeMobile,
  sendMobileOtp,
  verifyMobileOtp,
  createUser,
  authenticate,
  findById,
  findFromAuthHeader,
};
