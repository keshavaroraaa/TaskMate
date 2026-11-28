import { addDaysStr, diffDays, formatDue, greeting, isOverdue, plural, timeAgo, toDateStr, fromDateStr } from "../lib/format";

describe("dates", () => {
  it("round-trips date strings without shifting the day", () => {
    for (const s of ["2030-01-01", "2030-03-10", "2030-11-03", "2030-12-31"]) expect(toDateStr(fromDateStr(s))).toBe(s);
  });
  it("adds days across month and year boundaries", () => {
    expect(addDaysStr("2030-01-31", 1)).toBe("2030-02-01");
    expect(addDaysStr("2030-12-31", 1)).toBe("2031-01-01");
    expect(addDaysStr("2030-03-01", -1)).toBe("2030-02-28");
  });
  it("diffs days", () => expect(diffDays("2030-03-05", "2030-03-01")).toBe(4));
});

describe("formatDue", () => {
  const today = "2030-06-15";
  it("uses relative words near today", () => {
    expect(formatDue("2030-06-15", today)).toBe("Today");
    expect(formatDue("2030-06-16", today)).toBe("Tomorrow");
    expect(formatDue("2030-06-14", today)).toBe("Yesterday");
  });
  it("returns an empty string for no date", () => expect(formatDue(null, today)).toBe(""));
  it("includes the year for other years", () => expect(formatDue("2031-01-02", today)).toMatch(/2031/));
});

describe("isOverdue", () => {
  const today = "2030-06-15";
  it("is overdue only when past due and not completed", () => {
    expect(isOverdue({ dueDate: "2030-06-14", status: "todo" }, today)).toBe(true);
    expect(isOverdue({ dueDate: "2030-06-14", status: "completed" }, today)).toBe(false);
    expect(isOverdue({ dueDate: "2030-06-15", status: "todo" }, today)).toBe(false);
    expect(isOverdue({ dueDate: null, status: "todo" }, today)).toBe(false);
  });
});

describe("misc", () => {
  it("greets by time of day", () => {
    expect(greeting(new Date(2030, 0, 1, 9))).toBe("Good morning");
    expect(greeting(new Date(2030, 0, 1, 14))).toBe("Good afternoon");
    expect(greeting(new Date(2030, 0, 1, 20))).toBe("Good evening");
  });
  it("pluralises", () => { expect(plural(1, "task")).toBe("1 task"); expect(plural(2, "task")).toBe("2 tasks"); });
  it("formats relative time", () => {
    const now = Date.now();
    expect(timeAgo(new Date(now - 5000).toISOString(), now)).toBe("just now");
    expect(timeAgo(new Date(now - 5 * 60000).toISOString(), now)).toBe("5m ago");
    expect(timeAgo(new Date(now - 3 * 3600000).toISOString(), now)).toBe("3h ago");
  });
});
