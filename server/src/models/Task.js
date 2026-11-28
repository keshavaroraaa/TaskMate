const mongoose = require("mongoose");
const { toDateOnly } = require("../utils/dates");

const STATUSES = ["todo", "in_progress", "completed"];
const PRIORITIES = ["low", "medium", "high", "urgent"];
const PRIORITY_RANK = { low: 0, medium: 1, high: 2, urgent: 3 };

const taskSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    status: { type: String, enum: STATUSES, default: "todo" },
    priority: { type: String, enum: PRIORITIES, default: "medium" },
    // Denormalised numeric copy of priority so we can sort by it in MongoDB.
    priorityRank: { type: Number, default: 1 },
    category: { type: String, trim: true, maxlength: 40, default: "General" },
    tags: { type: [{ type: String, trim: true, lowercase: true, maxlength: 24 }], default: [], validate: [(v) => v.length <= 10, "A task can have at most 10 tags"] },
    dueDate: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

taskSchema.pre("validate", function () {
  this.priorityRank = PRIORITY_RANK[this.priority];
});

// Every query is scoped by `user`, so `user` is always the index prefix.
taskSchema.index({ user: 1, status: 1, dueDate: 1 }); // board columns, overdue/upcoming
taskSchema.index({ user: 1, dueDate: 1 });            // calendar range queries, sort by due date
taskSchema.index({ user: 1, createdAt: -1 });         // default list order
taskSchema.index({ user: 1, priorityRank: -1, createdAt: -1 }); // sort by priority
taskSchema.index({ user: 1, category: 1 });           // category filter / distinct
taskSchema.index({ user: 1, completedAt: 1 });        // productivity trends

taskSchema.set("toJSON", {
  transform: (_doc, ret) => {
    ret.id = String(ret._id);
    ret.user = String(ret.user);
    ret.dueDate = toDateOnly(ret.dueDate);
    delete ret._id;
    delete ret.__v;
    delete ret.priorityRank;
    return ret;
  },
});

const Task = mongoose.model("Task", taskSchema);
Task.STATUSES = STATUSES;
Task.PRIORITIES = PRIORITIES;
module.exports = Task;
