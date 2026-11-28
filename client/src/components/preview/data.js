import { addDaysStr, todayStr } from "../../lib/format";

// Illustrative sample content for the marketing page and the sign-in backdrop.
// A signed-out visitor has no data, so this is NOT fetched and is labelled "sample data" wherever it appears.
export function sampleData() {
  const today = todayStr();
  const t = (id, title, status, priority, category, off, tags = []) => ({
    id, title, status, priority, category, tags, description: "", dueDate: off === null ? null : addDaysStr(today, off), createdAt: "", completedAt: null,
  });
  return {
    today,
    todayTasks: [
      t("s1", "Finalize Q4 roadmap draft", "in_progress", "urgent", "Work", 0, ["planning"]),
      t("s2", "Reply to design review comments", "todo", "high", "Work", 0, ["design"]),
      t("s3", "Buy groceries", "todo", "low", "Home", 0),
    ],
    columns: {
      todo: [t("b1", "Prepare slides for Friday demo", "todo", "high", "Work", 2), t("b2", "Pay electricity bill", "todo", "high", "Home", -1), t("b3", "Plan weekend hike", "todo", "low", "Personal", 4)],
      in_progress: [t("b4", "Write onboarding emails", "in_progress", "medium", "Work", 6), t("b5", "Fix login redirect bug", "in_progress", "urgent", "Work", -2)],
      completed: [t("b6", "Set up CI pipeline", "completed", "high", "Work", -3), t("b7", "Submit expense report", "completed", "medium", "Work", -4), t("b8", "Call mom", "completed", "medium", "Personal", -1)],
    },
    travelling: t("b9", "Review pull request #142", "todo", "medium", "Work", 1),
  };
}
