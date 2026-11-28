const Task = require("../models/Task");
const { parseDateOnly, todayIn, addDays, toDateOnly, isValidTimeZone } = require("../utils/dates");

async function summary(userId, tz) {
  const todayStr = todayIn(tz);
  const today = parseDateOnly(todayStr);
  const weekEnd = addDays(today, 8);
  const open = { $ne: "completed" };

  // One round-trip for every count ($facet), plus two small indexed finds for the lists.
  const [facets] = await Task.aggregate([
    { $match: { user: userId } },
    {
      $facet: {
        byStatus: [{ $group: { _id: "$status", n: { $sum: 1 } } }],
        byPriority: [{ $group: { _id: "$priority", n: { $sum: 1 } } }],
        overdue: [{ $match: { status: open, dueDate: { $lt: today } } }, { $count: "n" }],
        dueToday: [{ $match: { dueDate: { $gte: today, $lt: addDays(today, 1) } } }, { $count: "n" }],
      },
    },
  ]);

  const count = (arr, key) => arr.find((x) => x._id === key)?.n || 0;
  const status = { todo: count(facets.byStatus, "todo"), in_progress: count(facets.byStatus, "in_progress"), completed: count(facets.byStatus, "completed") };
  const priority = { low: count(facets.byPriority, "low"), medium: count(facets.byPriority, "medium"), high: count(facets.byPriority, "high"), urgent: count(facets.byPriority, "urgent") };
  const total = status.todo + status.in_progress + status.completed;

  const [todayTasks, upcoming] = await Promise.all([
    Task.find({ user: userId, dueDate: { $gte: today, $lt: addDays(today, 1) } }).sort({ status: 1, priorityRank: -1 }).limit(20),
    Task.find({ user: userId, status: open, dueDate: { $gte: addDays(today, 1), $lt: weekEnd } }).sort({ dueDate: 1, priorityRank: -1 }).limit(8),
  ]);

  return {
    today: todayStr,
    totals: {
      total,
      completed: status.completed,
      pending: status.todo,
      inProgress: status.in_progress,
      overdue: facets.overdue[0]?.n || 0,
      dueToday: facets.dueToday[0]?.n || 0,
      completionRate: total ? Math.round((status.completed / total) * 100) : 0,
    },
    byStatus: status,
    byPriority: priority,
    todayTasks,
    upcoming,
  };
}

async function trends(userId, tz, days) {
  const zone = tz && isValidTimeZone(tz) ? tz : "UTC";
  const todayStr = todayIn(zone);
  const start = addDays(parseDateOnly(todayStr), -(days - 1));
  // Widen by a day on each side so time-zone offsets can't drop edge records; exact bucketing is done in $dateToString.
  const since = addDays(start, -1);

  const bucket = (field) => [
    { $match: { [field]: { $gte: since } } },
    { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: `$${field}`, timezone: zone } }, n: { $sum: 1 } } },
  ];
  // The leading $match (outside $facet) is the only one that can use the {user, createdAt} / {user, completedAt} indexes.
  const [facets] = await Task.aggregate([
    { $match: { user: userId, $or: [{ createdAt: { $gte: since } }, { completedAt: { $gte: since } }] } },
    { $facet: { created: bucket("createdAt"), completed: bucket("completedAt") } },
  ]);

  const map = (arr) => new Map(arr.map((x) => [x._id, x.n]));
  const created = map(facets.created);
  const completed = map(facets.completed);
  const series = [];
  for (let i = 0; i < days; i++) {
    const date = toDateOnly(addDays(start, i));
    series.push({ date, created: created.get(date) || 0, completed: completed.get(date) || 0 });
  }
  return { days, series, completedInRange: series.reduce((s, d) => s + d.completed, 0), createdInRange: series.reduce((s, d) => s + d.created, 0) };
}

module.exports = { summary, trends };
