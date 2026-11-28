import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import PasswordInput from "../components/PasswordInput";
import { Button, Field, Input } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { errorMessage, fieldErrors } from "../lib/api";
import { validateRegister } from "../lib/validation";

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const onChange = (k) => (e) => { setValues((v) => ({ ...v, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: undefined })); setFormError(""); };

  async function submit(e) {
    e.preventDefault();
    const found = validateRegister(values);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true); setFormError("");
    try {
      await register({ name: values.name.trim(), email: values.email.trim(), password: values.password });
      navigate("/", { replace: true });
    } catch (err) {
      const fe = fieldErrors(err);
      if (err.response?.status === 409) setErrors({ email: "An account with this email already exists" });
      else if (Object.keys(fe).length) setErrors(fe);
      else setFormError(errorMessage(err, "Couldn't create your account. Please try again."));
    } finally { setBusy(false); }
  }

  return (
    <AuthShell title="Create your account" subtitle="Organize your work in one calm place."
      footer={<>Already have an account? <Link to="/login" className="font-medium text-accent underline-offset-4 hover:underline">Sign in</Link></>}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        {formError && <div role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm text-danger">{formError}</div>}
        <Field label="Name" htmlFor="name" error={errors.name}>
          <Input id="name" autoComplete="name" autoFocus value={values.name} onChange={onChange("name")} error={errors.name} />
        </Field>
        <Field label="Email" htmlFor="email" error={errors.email}>
          <Input id="email" type="email" autoComplete="email" value={values.email} onChange={onChange("email")} error={errors.email} placeholder="you@example.com" />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password} hint="At least 8 characters, with a letter and a number.">
          <PasswordInput id="password" autoComplete="new-password" value={values.password} onChange={onChange("password")} error={errors.password} />
        </Field>
        <Button variant="primary" type="submit" loading={busy} className="mt-1 w-full">Create account</Button>
      </form>
    </AuthShell>
  );
}
