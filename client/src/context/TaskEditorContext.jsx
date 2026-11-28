import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import TaskModal from "../components/TaskModal";

const Ctx = createContext(null);
export const useTaskEditor = () => useContext(Ctx);

/**
 * One task form for the whole app. Any page can call openCreate()/openEdit(); when a save succeeds
 * `version` increments and pages that depend on tasks refetch (they list `version` in their deps).
 */
export function TaskEditorProvider({ children }) {
  const [modal, setModal] = useState(null); // { task?, defaults? }
  const [version, setVersion] = useState(0);

  const openCreate = useCallback((defaults = {}) => setModal({ defaults }), []);
  const openEdit = useCallback((task) => setModal({ task }), []);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const value = useMemo(() => ({ openCreate, openEdit, version, bump }), [openCreate, openEdit, version, bump]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <AnimatePresence>
        {modal && <TaskModal key={modal.task?.id || "new"} task={modal.task} defaults={modal.defaults} onClose={() => setModal(null)} onSaved={() => { setModal(null); bump(); }} />}
      </AnimatePresence>
    </Ctx.Provider>
  );
}
