import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { CheckCircle2, AlertCircle, X } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { spring } from "../lib/motion";

const ToastContext = createContext(null);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const id = useRef(0);

  const dismiss = useCallback((tid) => setToasts((t) => t.filter((x) => x.id !== tid)), []);
  const push = useCallback((kind, message) => {
    const tid = ++id.current;
    setToasts((t) => [...t.slice(-3), { id: tid, kind, message }]);
    setTimeout(() => dismiss(tid), kind === "error" ? 6000 : 3500);
  }, [dismiss]);

  const api = useMemo(() => ({ success: (m) => push("success", m), error: (m) => push("error", m) }), [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" role="region" aria-label="Notifications" aria-live="polite">
        <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <m.div key={t.id} layout role={t.kind === "error" ? "alert" : "status"}
            initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.14 } }} transition={spring}
            className="pointer-events-auto flex max-w-md items-start gap-2.5 rounded-xl bg-surface py-2.5 pl-3 pr-2 text-sm shadow-pop">
            {t.kind === "error" ? <AlertCircle size={18} className="mt-0.5 shrink-0 text-danger" /> : <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-accent" />}
            <span className="py-0.5">{t.message}</span>
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss notification" className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink"><X size={14} /></button>
          </m.div>
        ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
