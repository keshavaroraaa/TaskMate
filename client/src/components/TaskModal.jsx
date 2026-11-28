import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Modal, Button, Field, Input, Textarea, Select } from "./ui";
import { PRIORITIES, STATUSES } from "../lib/format";
import { taskApi, errorMessage, fieldErrors } from "../lib/api";
import { validateTask } from "../lib/validation";
import { useToast } from "../context/ToastContext";

const blank = { title: "", description: "", status: "todo", priority: "medium", category: "General", tags: [], dueDate: "" };

function TagInput({ id, tags, onChange, error }) {
  const [draft, setDraft] = useState("");
  const add = (raw) => {
    const t = raw.trim().toLowerCase().replace(/,/g, "");
    if (t && !tags.includes(t) && t.length <= 24) onChange([...tags, t]);
    setDraft("");
  };
  return (
    <div className={`flex flex-wrap items-center gap-1.5 rounded-lg border bg-surface px-2 py-1.5 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25 ${error ? "border-danger" : "border-line-strong"}`}>
      {tags.map((t) => (
        <span key={t} className="inline-flex items-center gap-1 rounded-md bg-sunken py-0.5 pl-2 pr-1 text-[13px]">
          {t}
          <button type="button" aria-label={`Remove tag ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))} className="rounded p-0.5 text-muted hover:text-ink"><X size={12} /></button>
        </span>
      ))}
      <input id={id} value={draft} placeholder={tags.length ? "" : "Add a tag and press Enter"} aria-label="Add tag"
        onChange={(e) => (e.target.value.endsWith(",") ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); add(draft); }
          else if (e.key === "Backspace" && !draft && tags.length) onChange(tags.slice(0, -1));
        }}
        onBlur={() => draft && add(draft)}
        className="min-w-24 flex-1 bg-transparent px-1 py-1 text-sm outline-none placeholder:text-muted" />
    </div>
  );
}

export default function TaskModal({ task, defaults, onClose, onSaved }) {
  const toast = useToast();
  const editing = !!task;
  const [values, setValues] = useState(() => (task ? { ...blank, ...task, description: task.description || "", dueDate: task.dueDate || "" } : { ...blank, ...defaults }));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    let live = true;
    taskApi.categories().then((r) => live && setCategories(r.data)).catch(() => {}); // suggestions only; failure is harmless
    return () => { live = false; };
  }, []);

  const set = (k) => (v) => { setValues((s) => ({ ...s, [k]: v })); if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined })); };
  const onInput = (k) => (e) => set(k)(e.target.value);

  async function submit(e) {
    e.preventDefault();
    const found = validateTask(values);
    setErrors(found);
    if (Object.keys(found).length) return;
    const body = {
      title: values.title.trim(), description: values.description.trim(), status: values.status, priority: values.priority,
      category: values.category.trim(), tags: values.tags, dueDate: values.dueDate || null,
    };
    setSaving(true);
    try {
      if (editing) await taskApi.update(task.id, body); else await taskApi.create(body);
      toast.success(editing ? "Task updated" : "Task created");
      onSaved();
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) setErrors(fe); else toast.error(errorMessage(err, "Couldn't save the task. Please try again."));
    } finally { setSaving(false); }
  }

  return (
    <Modal title={editing ? "Edit task" : "New task"} onClose={saving ? () => {} : onClose} width="max-w-xl"
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button variant="primary" type="submit" form="task-form" loading={saving}>{editing ? "Save changes" : "Create task"}</Button></>}>
      <form id="task-form" onSubmit={submit} noValidate className="grid gap-4 py-1">
        <Field label="Title" htmlFor="t-title" error={errors.title}>
          <Input id="t-title" data-autofocus value={values.title} onChange={onInput("title")} error={errors.title} placeholder="What needs doing?" maxLength={140} />
        </Field>
        <Field label="Description" htmlFor="t-desc" error={errors.description}>
          <Textarea id="t-desc" value={values.description} onChange={onInput("description")} error={errors.description} placeholder="Add details, links or notes (optional)" rows={3} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Status" htmlFor="t-status">
            <Select id="t-status" value={values.status} onChange={onInput("status")}>{STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>
          </Field>
          <Field label="Priority" htmlFor="t-pri">
            <Select id="t-pri" value={values.priority} onChange={onInput("priority")}>{PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select>
          </Field>
          <Field label="Category" htmlFor="t-cat" error={errors.category}>
            <Input id="t-cat" list="t-cats" value={values.category} onChange={onInput("category")} error={errors.category} maxLength={40} />
            <datalist id="t-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          </Field>
          <Field label="Due date" htmlFor="t-due" error={errors.dueDate}>
            <div className="flex gap-2">
              <Input id="t-due" type="date" value={values.dueDate} onChange={onInput("dueDate")} error={errors.dueDate} />
              {values.dueDate && <Button size="sm" variant="ghost" className="h-10" onClick={() => set("dueDate")("")} aria-label="Clear due date">Clear</Button>}
            </div>
          </Field>
        </div>
        <Field label="Tags" htmlFor="t-tags" error={errors.tags}>
          <TagInput id="t-tags" tags={values.tags} onChange={set("tags")} error={errors.tags} />
        </Field>
      </form>
    </Modal>
  );
}
