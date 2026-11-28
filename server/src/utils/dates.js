// Due dates are calendar dates, not instants. They are stored as UTC midnight of the chosen
// YYYY-MM-DD and serialised back to the same string, so they never shift with time zones.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDateOnly(s) {
  if (!DATE_RE.test(s)) return null;
  const d = new Date(`${s}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : d;
}

const toDateOnly = (d) => (d ? d.toISOString().slice(0, 10) : null);

function isValidTimeZone(tz) {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

// "Today" as a YYYY-MM-DD string in the caller's time zone (client sends an IANA name).
function todayIn(tz = "UTC") {
  const zone = isValidTimeZone(tz) ? tz : "UTC";
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

const addDays = (d, n) => new Date(d.getTime() + n * 86400000);

module.exports = { parseDateOnly, toDateOnly, isValidTimeZone, todayIn, addDays };
