const Activity = require("../models/Activity");

// Activity logging is best-effort: a failure here must never fail the user's actual action.
async function log(userId, taskId, action, details) {
  try {
    await Activity.create({ user: userId, task: taskId || null, action, details: String(details || "").slice(0, 300) });
  } catch (err) {
    console.error("[activity] failed to log", err.message);
  }
}

// Paginated history, newest first. Served by the {user, createdAt:-1} index.
async function list(userId, { page = 1, limit = 15 } = {}) {
  const [items, total] = await Promise.all([
    Activity.find({ user: userId }).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    Activity.countDocuments({ user: userId }),
  ]);
  return { items, meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } };
}

module.exports = { log, list };
