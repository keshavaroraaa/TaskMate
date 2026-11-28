const ApiError = require("../utils/ApiError");
const User = require("../models/User");
const asyncHandler = require("../utils/asyncHandler");
const { signToken } = require("../utils/token");

exports.updateProfile = asyncHandler(async (req, res) => {
  const { name, bio, theme } = req.body;
  if (name !== undefined) req.user.name = name;
  if (bio !== undefined) req.user.bio = bio;
  if (theme !== undefined) req.user.preferences.theme = theme;
  await req.user.save();
  res.json({ success: true, data: { user: req.user } });
});

exports.changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.user._id).select("+passwordHash");
  if (!(await user.comparePassword(currentPassword))) {
    throw new ApiError(400, "Current password is incorrect", "WRONG_PASSWORD");
  }
  user.passwordHash = await User.hashPassword(newPassword);
  user.tokenVersion += 1; // every token issued before this point now carries a stale "v" and is rejected
  await user.save();
  res.json({ success: true, data: { user, token: signToken(user) } });
});
