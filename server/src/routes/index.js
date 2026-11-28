const express = require("express");
const rateLimit = require("express-rate-limit");
const config = require("../config/env");
const { protect } = require("../middleware/auth");
const { validate, validateIdParam } = require("../middleware/validate");
const s = require("../validators/schemas");
const auth = require("../controllers/authController");
const user = require("../controllers/userController");
const task = require("../controllers/taskController");
const stats = require("../controllers/analyticsController");

const router = express.Router();

// NOTE: counters live in each instance's memory. On serverless this limits per warm instance, not globally (see docs).
const limiterOpts = { standardHeaders: true, legacyHeaders: false, skip: () => config.isTest };
const authLimiter = rateLimit({ ...limiterOpts, windowMs: 15 * 60 * 1000, limit: 30, message: { success: false, error: { code: "RATE_LIMITED", message: "Too many attempts. Try again in a few minutes." } } });
const apiLimiter = rateLimit({ ...limiterOpts, windowMs: 15 * 60 * 1000, limit: 600, message: { success: false, error: { code: "RATE_LIMITED", message: "Too many requests. Slow down a little." } } });

router.use(apiLimiter);

router.post("/auth/register", authLimiter, validate(s.register), auth.register);
router.post("/auth/login", authLimiter, validate(s.login), auth.login);
router.get("/auth/me", protect, auth.me);

router.patch("/users/me", protect, validate(s.profile), user.updateProfile);
router.patch("/users/me/password", protect, authLimiter, validate(s.changePassword), user.changePassword);

router.use("/tasks", protect);
router.get("/tasks", validate(s.listTasks, "query"), task.list);
router.get("/tasks/categories", task.categories);
router.post("/tasks", validate(s.createTask), task.create);
router.get("/tasks/:id", validateIdParam, task.get);
router.patch("/tasks/:id", validateIdParam, validate(s.updateTask), task.update);
router.patch("/tasks/:id/status", validateIdParam, validate(s.setStatus), task.setStatus);
router.delete("/tasks/:id", validateIdParam, task.remove);

router.get("/analytics/summary", protect, validate(s.analyticsQuery, "query"), stats.summary);
router.get("/analytics/trends", protect, validate(s.analyticsQuery, "query"), stats.trends);
router.get("/activity", protect, validate(s.activityQuery, "query"), stats.activity);

module.exports = router;
