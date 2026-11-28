import { useCallback, useState } from "react";
import { AnimatePresence } from "motion/react";
import { taskApi, errorMessage } from "../lib/api";
import { useToast } from "../context/ToastContext";
import { useTaskEditor } from "../context/TaskEditorContext";
import { ConfirmDialog } from "../components/ui";

/** Complete/reopen and delete (with confirmation) shared by every screen that lists tasks. */
export function useTaskActions() {
  const toast = useToast();
  const { bump, openEdit } = useTaskEditor();
  const [busyId, setBusyId] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const toggle = useCallback(async (task) => {
    const done = task.status === "completed";
    setBusyId(task.id);
    try {
      await taskApi.setStatus(task.id, done ? "todo" : "completed");
      toast.success(done ? "Task reopened" : "Task completed");
      bump();
    } catch (err) { toast.error(errorMessage(err, "Couldn't update the task.")); }
    finally { setBusyId(null); }
  }, [toast, bump]);

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await taskApi.remove(pendingDelete.id);
      toast.success("Task deleted");
      setPendingDelete(null);
      bump();
    } catch (err) { toast.error(errorMessage(err, "Couldn't delete the task.")); }
    finally { setDeleting(false); }
  };

  const dialog = (
    <AnimatePresence>
      {pendingDelete && (
        <ConfirmDialog key="confirm-delete" title="Delete this task?" message={`"${pendingDelete.title}" will be permanently deleted. This can't be undone.`}
          loading={deleting} onConfirm={confirmDelete} onClose={() => !deleting && setPendingDelete(null)} />
      )}
    </AnimatePresence>
  );
  return { busyId, toggle, edit: openEdit, askDelete: setPendingDelete, dialog };
}
