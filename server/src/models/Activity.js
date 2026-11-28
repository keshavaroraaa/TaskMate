const mongoose = require("mongoose");

const ACTIONS = ["created", "updated", "completed", "reopened", "moved", "deleted"];

const activitySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // Not required: the task may be deleted later; `details` keeps a readable snapshot.
    task: { type: mongoose.Schema.Types.ObjectId, ref: "Task", default: null },
    action: { type: String, enum: ACTIONS, required: true },
    details: { type: String, maxlength: 300, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

activitySchema.index({ user: 1, createdAt: -1 });

activitySchema.set("toJSON", {
  transform: (_doc, ret) => {
    ret.id = String(ret._id);
    ret.user = String(ret.user);
    ret.task = ret.task ? String(ret.task) : null;
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

const Activity = mongoose.model("Activity", activitySchema);
Activity.ACTIONS = ACTIONS;
module.exports = Activity;
