const { z } = require("zod");
const { parseDateOnly } = require("../utils/dates");

const STATUSES = ["todo", "in_progress", "completed"];
const PRIORITIES = ["low", "medium", "high", "urgent"];

const dateOnly = z
  .string()
  .refine((s) => parseDateOnly(s) !== null, "Use a valid date in YYYY-MM-DD format");

const tags = z
  .array(z.string().trim().min(1).max(24))
  .max(10, "At most 10 tags")
  .transform((arr) => [...new Set(arr.map((t) => t.toLowerCase()))]);

const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address"));

// bcrypt only uses the first 72 bytes, so we cap the length instead of silently truncating.
const password = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must be at most 72 characters")
  .regex(/[A-Za-z]/, "Password must contain a letter")
  .regex(/[0-9]/, "Password must contain a number");

const register = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60),
  email,
  password,
});

const login = z.object({ email, password: z.string().min(1, "Password is required").max(72) });

const taskBody = {
  title: z.string().trim().min(1, "Title is required").max(120, "Title must be at most 120 characters"),
  description: z.string().trim().max(2000).optional(),
  status: z.enum(STATUSES),
  priority: z.enum(PRIORITIES),
  category: z.string().trim().min(1).max(40),
  tags,
  dueDate: dateOnly.nullable(),
};

const createTask = z.object({
  title: taskBody.title,
  description: taskBody.description,
  status: taskBody.status.optional(),
  priority: taskBody.priority.optional(),
  category: taskBody.category.optional(),
  tags: taskBody.tags.optional(),
  dueDate: taskBody.dueDate.optional(),
});

// strict(): unknown keys (e.g. `user`, `_id`) are rejected rather than silently ignored.
const updateTask = createTask.partial().strict().refine((o) => Object.keys(o).length > 0, "Nothing to update");
const createTaskStrict = createTask.strict();

const setStatus = z.object({ status: z.enum(STATUSES) }).strict();

const listTasks = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  category: z.string().trim().max(40).optional(),
  due: z.enum(["overdue", "today", "week", "none"]).optional(),
  dueFrom: dateOnly.optional(),
  dueTo: dateOnly.optional(),
  sort: z.enum(["createdAt", "dueDate", "priority"]).default("createdAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(20),
  tz: z.string().max(64).optional(),
});

const profile = z
  .object({
    name: z.string().trim().min(2).max(60).optional(),
    bio: z.string().trim().max(280).optional(),
    theme: z.enum(["light", "dark", "system"]).optional(),
  })
  .strict()
  .refine((o) => Object.keys(o).length > 0, "Nothing to update");

const changePassword = z
  .object({ currentPassword: z.string().min(1, "Current password is required").max(72), newPassword: password })
  .strict();

const analyticsQuery = z.object({
  tz: z.string().max(64).optional(),
  days: z.coerce.number().int().min(7).max(90).default(14),
});

const activityQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(15),
});

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

module.exports = {
  register, login, createTask: createTaskStrict, updateTask, setStatus, listTasks,
  profile, changePassword, analyticsQuery, activityQuery, objectId,
};
