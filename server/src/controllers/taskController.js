const asyncHandler = require("../utils/asyncHandler");
const tasks = require("../services/taskService");

// Every handler passes req.user._id (from the verified JWT) — never an id supplied by the client.
exports.list = asyncHandler(async (req, res) => {
  const { items, meta } = await tasks.list(req.user._id, req.validatedQuery);
  res.json({ success: true, data: items, meta });
});
exports.create = asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await tasks.create(req.user._id, req.body) });
});
exports.get = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await tasks.getOwned(req.user._id, req.params.id) });
});
exports.update = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await tasks.update(req.user._id, req.params.id, req.body) });
});
exports.setStatus = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await tasks.setStatus(req.user._id, req.params.id, req.body.status) });
});
exports.remove = asyncHandler(async (req, res) => {
  await tasks.remove(req.user._id, req.params.id);
  res.status(204).end();
});
exports.categories = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await tasks.categories(req.user._id) });
});
