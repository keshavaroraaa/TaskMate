/**
 * Creates (or resets) a demo account with realistic tasks so the app is not empty on first launch.
 *   npm run seed
 * Login: demo@taskmate.dev / Demo1234
 * Dates are generated relative to today, so overdue / today / upcoming always look right.
 */
const config = require("../src/config/env");
const { connectDB, disconnectDB } = require("../src/config/db");
const User = require("../src/models/User");
const Task = require("../src/models/Task");
const Activity = require("../src/models/Activity");
const { toDateOnly, parseDateOnly, todayIn } = require("../src/utils/dates");

const EMAIL = "demo@taskmate.dev";
const PASSWORD = "Demo1234";
const DAY = 86400000;

async function main() {
  if (config.isProd && process.env.ALLOW_PROD_SEED !== "true") {
    throw new Error("Refusing to seed with NODE_ENV=production (set ALLOW_PROD_SEED=true to override).");
  }
  await connectDB();

  const existing = await User.findOne({ email: EMAIL });
  if (existing) {
    await Promise.all([Task.deleteMany({ user: existing._id }), Activity.deleteMany({ user: existing._id }), User.deleteOne({ _id: existing._id })]);
  }
  const user = await User.create({ name: "Demo User", email: EMAIL, passwordHash: await User.hashPassword(PASSWORD), bio: "Exploring TaskMate." });

  const today = parseDateOnly(todayIn("UTC"));
  const due = (n) => (n === null ? null : parseDateOnly(toDateOnly(new Date(today.getTime() + n * DAY))));
  const ago = (days, hour = 10) => new Date(Date.now() - days * DAY - (new Date().getUTCHours() - hour) * 3600000);

  // [title, status, priority, category, tags, dueOffsetDays, createdDaysAgo, completedDaysAgo]
  const rows = [
    ["Finalize Q4 roadmap draft", "in_progress", "urgent", "Work", ["planning"], 0, 6, null],
    ["Reply to design review comments", "todo", "high", "Work", ["design"], 0, 2, null],
    ["Prepare slides for Friday demo", "todo", "high", "Work", ["demo", "slides"], 2, 3, null],
    ["Fix login redirect bug", "in_progress", "urgent", "Work", ["bug"], -2, 8, null],
    ["Renew passport", "todo", "medium", "Personal", ["admin"], -5, 14, null],
    ["Book dentist appointment", "todo", "low", "Health", [], 5, 4, null],
    ["Plan weekend hike", "todo", "low", "Personal", ["outdoors"], 4, 1, null],
    ["Review pull request #142", "todo", "medium", "Work", ["code-review"], 1, 1, null],
    ["Write onboarding email sequence", "in_progress", "medium", "Work", ["writing"], 7, 5, null],
    ["Buy groceries", "todo", "low", "Home", [], 0, 0, null],
    ["Pay electricity bill", "todo", "high", "Home", ["bills"], -1, 5, null],
    ["Read chapter 6 of Designing Data-Intensive Applications", "todo", "low", "Learning", ["reading"], null, 9, null],
    ["Set up CI pipeline", "completed", "high", "Work", ["devops"], -3, 12, 4],
    ["Update résumé", "completed", "medium", "Personal", ["career"], -6, 13, 7],
    ["Morning run", "completed", "low", "Health", ["fitness"], -1, 4, 1],
    ["Submit expense report", "completed", "medium", "Work", [], -4, 9, 5],
    ["Refactor auth middleware", "completed", "high", "Work", ["backend"], -2, 7, 2],
    ["Call mom", "completed", "medium", "Personal", [], -1, 3, 1],
    ["Clean up inbox", "completed", "low", "Work", [], -7, 10, 8],
    ["Draft blog post outline", "completed", "medium", "Learning", ["writing"], -3, 8, 3],
    ["Fix flaky test in checkout", "completed", "urgent", "Work", ["bug", "testing"], -2, 6, 0],
    ["Meal prep for the week", "completed", "low", "Health", [], -4, 6, 4],
  ];

  const docs = rows.map(([title, status, priority, category, tags, dueOff, created, completed]) => ({
    user: user._id, title, status, priority, category, tags, description: "",
    dueDate: due(dueOff), createdAt: ago(created), updatedAt: ago(completed ?? created),
    completedAt: status === "completed" ? ago(completed ?? 0, 15) : null,
  }));
  const tasks = await Task.insertMany(docs, { timestamps: false }); // keep our back-dated timestamps

  await Activity.insertMany(
    tasks
      .filter((t) => t.status === "completed")
      .map((t) => ({ user: user._id, task: t._id, action: "completed", details: `Completed "${t.title}"`, createdAt: t.completedAt })),
    { timestamps: false }
  );

  console.log(`Seeded ${tasks.length} tasks for ${EMAIL}\nPassword: ${PASSWORD}`);
}

main()
  .catch((e) => { console.error("Seed failed:", e.message); process.exitCode = 1; })
  .finally(disconnectDB);
