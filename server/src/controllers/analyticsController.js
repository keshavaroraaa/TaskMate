const asyncHandler = require("../utils/asyncHandler");
const analytics = require("../services/analyticsService");
const activity = require("../services/activityService");

exports.summary = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await analytics.summary(req.user._id, req.validatedQuery.tz) });
});
exports.trends = asyncHandler(async (req, res) => {
  const { tz, days } = req.validatedQuery;
  res.json({ success: true, data: await analytics.trends(req.user._id, tz, days) });
});
exports.activity = asyncHandler(async (req, res) => {
  const { items, meta } = await activity.list(req.user._id, req.validatedQuery);
  res.json({ success: true, data: items, meta });
});
