// Client-side validation mirrors the server rules (server/src/validators/schemas.js) for instant feedback.
// The server remains the authority; its field errors are shown too.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validatePassword(pw) {
  if (!pw) return "Password is required";
  if (pw.length < 8) return "Use at least 8 characters";
  if (pw.length > 72) return "Use at most 72 characters";
  if (!/[A-Za-z]/.test(pw)) return "Include at least one letter";
  if (!/[0-9]/.test(pw)) return "Include at least one number";
  return "";
}

export function validateLogin({ email, password }) {
  const e = {};
  if (!email.trim()) e.email = "Email is required";
  else if (!EMAIL_RE.test(email.trim())) e.email = "Enter a valid email address";
  if (!password) e.password = "Password is required";
  return e;
}

export function validateRegister({ name, email, password }) {
  const e = {};
  if (name.trim().length < 2) e.name = "Enter your name (at least 2 characters)";
  if (!email.trim()) e.email = "Email is required";
  else if (!EMAIL_RE.test(email.trim())) e.email = "Enter a valid email address";
  const pw = validatePassword(password);
  if (pw) e.password = pw;
  return e;
}

export function validateTask({ title, description, category, tags, dueDate }) {
  const e = {};
  if (!title.trim()) e.title = "Give the task a title";
  else if (title.trim().length > 120) e.title = "Keep the title under 120 characters";
  if ((description || "").length > 2000) e.description = "Keep the description under 2,000 characters";
  if (!category.trim()) e.category = "Choose or type a category";
  else if (category.trim().length > 40) e.category = "Keep the category under 40 characters";
  if (tags.length > 10) e.tags = "At most 10 tags";
  if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) e.dueDate = "Enter a valid date";
  return e;
}

export function validatePasswordChange({ currentPassword, newPassword, confirm }) {
  const e = {};
  if (!currentPassword) e.currentPassword = "Enter your current password";
  const pw = validatePassword(newPassword);
  if (pw) e.newPassword = pw;
  else if (newPassword === currentPassword) e.newPassword = "Choose a password you haven't used here";
  if (confirm !== newPassword) e.confirm = "Passwords don't match";
  return e;
}
