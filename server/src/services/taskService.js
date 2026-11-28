const Task = require("../models/Task");
const ApiError = require("../utils/ApiError");
const activity = require("./activityService");
const { parseDateOnly, todayIn, addDays } = require("../utils/dates");

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Builds the MongoDB filter. `user` is always the first clause: ownership is enforced here. */
function buildFilter(userId, q) {
  const filter = { user: userId };
  if (q.status) filter.status = q.status;
  if (q.priority) filter.priority = q.priority;
  if (q.category) filter.category = q.category;
  if (q.q) filter.title = { $regex: escapeRegex(q.q), $options: "i" }; // escaped: user input is never a regex

  const today = parseDateOnly(todayIn(q.tz));
  const due = {};
  if (q.due === "overdue") { due.$lt = today; filter.status = filter.status || { $ne: "completed" }; }
  else if (q.due === "today") { due.$gte = today; due.$lt = addDays(today, 1); }
  else if (q.due === "week") { due.$gte = today; due.$lt = addDays(today, 8); }
  else if (q.due === "none") filter.dueDate = null;

  if (q.dueFrom) due.$gte = parseDateOnly(q.dueFrom);
  if (q.dueTo) due.$lte = parseDateOnly(q.dueTo);
  if (Object.keys(due).length) filter.dueDate = due;
  return filter;
}

function buildSort(sort, order) {
  const dir = order === "asc" ? 1 : -1;
  if (sort === "priority") return { priorityRank: dir, createdAt: -1 };
  return { createdAt: dir, _id: dir };
}

async function list(userId, q) {
  const filter = buildFilter(userId, q);
  const skip = (q.page - 1) * q.limit;
  const dir = q.order === "asc" ? 1 : -1;

  const find =
    q.sort === "dueDate"
      ? // A plain sort puts null due dates first in ascending order. Tasks without a date should always come last,
        // so this path uses an aggregation with a computed "no due date" flag. The $match still uses the {user, ...} indexes.
        Task.aggregate([
          { $match: filter },
          { $addFields: { _noDue: { $cond: [{ $eq: [{ $ifNull: ["$dueDate", null] }, null] }, 1, 0] } } },
          { $sort: { _noDue: 1, dueDate: dir, createdAt: -1 } },
          { $skip: skip },
          { $limit: q.limit },
        ]).then((docs) => docs.map(({ _noDue, ...d }) => Task.hydrate(d)))
      : Task.find(filter).sort(buildSort(q.sort, q.order)).skip(skip).limit(q.limit);

  const [items, total] = await Promise.all([find, Task.countDocuments(filter)]);
  return { items, meta: { page: q.page, limit: q.limit, total, pages: Math.max(1, Math.ceil(total / q.limit)) } };
}

async function getOwned(userId, id) {
  // Ownership is part of the query: someone else's task is indistinguishable from a missing one (404, not 403).
  const task = await Task.findOne({ _id: id, user: userId });
  if (!task) throw ApiError.notFound("Task not found");
  return task;
}

function applyStatus(task, status) {
  task.status = status;
  task.completedAt = status === "completed" ? task.completedAt || new Date() : null;
}

async function create(userId, input) {
  const { dueDate, ...rest } = input;
  const task = new Task({ ...rest, user: userId, dueDate: dueDate ? parseDateOnly(dueDate) : null });
  if (task.status === "completed") task.completedAt = new Date();
  await task.save();
  await activity.log(userId, task._id, "created", `Created "${task.title}"`);
  return task;
}

async function update(userId, id, input) {
  const task = await getOwned(userId, id);
  const before = task.status;
  const { dueDate, status, ...rest } = input;
  task.set(rest);
  if (dueDate !== undefined) task.dueDate = dueDate ? parseDateOnly(dueDate) : null;
  if (status !== undefined && status !== before) applyStatus(task, status);
  await task.save(); // save() (not findOneAndUpdate) so validators and the priorityRank hook run

  if (status !== undefined && status !== before) await logStatusChange(userId, task, before);
  else await activity.log(userId, task._id, "updated", `Edited "${task.title}"`);
  return task;
}

async function setStatus(userId, id, status) {
  const task = await getOwned(userId, id);
  const before = task.status;
  if (before === status) return task;
  applyStatus(task, status);
  await task.save();
  await logStatusChange(userId, task, before);
  return task;
}

const LABEL = { todo: "To Do", in_progress: "In Progress", completed: "Completed" };
function logStatusChange(userId, task, before) {
  if (task.status === "completed") return activity.log(userId, task._id, "completed", `Completed "${task.title}"`);
  if (before === "completed") return activity.log(userId, task._id, "reopened", `Reopened "${task.title}" as ${LABEL[task.status]}`);
  return activity.log(userId, task._id, "moved", `Moved "${task.title}" to ${LABEL[task.status]}`);
}

async function remove(userId, id) {
  const task = await Task.findOneAndDelete({ _id: id, user: userId });
  if (!task) throw ApiError.notFound("Task not found");
  await activity.log(userId, null, "deleted", `Deleted "${task.title}"`);
}

const categories = (userId) => Task.distinct("category", { user: userId }).then((c) => c.sort((a, b) => a.localeCompare(b)));

module.exports = { list, create, update, setStatus, remove, getOwned, categories, buildFilter };
