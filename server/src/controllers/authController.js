const bcrypt = require("bcryptjs");
const User = require("../models/User");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { signToken } = require("../utils/token");

// Compared against when the email is unknown, so response time does not reveal whether the account exists.
const DUMMY_HASH = bcrypt.hashSync("taskmate-dummy-password", 10);

const ok = (res, status, user) => res.status(status).json({ success: true, data: { user, token: signToken(user) } });

exports.register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  if (await User.exists({ email })) throw ApiError.conflict("An account with this email already exists");
  const passwordHash = await User.hashPassword(password);
  // The unique index is the real guard against a race between two simultaneous sign-ups (E11000 -> 409).
  const user = await User.create({ name, email, passwordHash });
  ok(res, 201, user);
});

// Same message for "unknown email" and "wrong password" so the endpoint cannot be used to discover accounts.
exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select("+passwordHash");
  const valid = user ? await user.comparePassword(password) : await bcrypt.compare(password, DUMMY_HASH);
  if (!user || !valid) throw new ApiError(401, "Incorrect email or password", "INVALID_CREDENTIALS");
  ok(res, 200, user);
});


exports.me = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { user: req.user } });
});
