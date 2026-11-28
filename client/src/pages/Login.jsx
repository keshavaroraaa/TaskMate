import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import PasswordInput from "../components/PasswordInput";
import { Button, Field, Input } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { errorMessage, fieldErrors } from "../lib/api";
import { validateLogin } from "../lib/validation";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const onChange = (k) => (e) => { setValues((v) => ({ ...v, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: undefined })); setFormError(""); };

  async function submit(e) {
    e.preventDefault();
    const found = validateLogin(values);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true); setFormError("");
    try {
      await login({ email: values.email.trim(), password: values.password });
      navigate(location.state?.from || "/", { replace: true });
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) setErrors(fe); else setFormError(errorMessage(err, "Couldn't sign you in. Please try again."));
    } finally { setBusy(false); }
  }

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to pick up where you left off."
      footer={<>New to TaskMate? <Link to="/register" className="font-medium text-accent underline-offset-4 hover:underline">Create an account</Link></>}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        {formError && <div role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm text-danger">{formError}</div>}
        <Field label="Email" htmlFor="email" error={errors.email}>
          <Input id="email" type="email" autoComplete="email" autoFocus value={values.email} onChange={onChange("email")} error={errors.email} placeholder="you@example.com" />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password}>
          <PasswordInput id="password" autoComplete="current-password" value={values.password} onChange={onChange("password")} error={errors.password} />
        </Field>
        <Button variant="primary" type="submit" loading={busy} className="mt-1 w-full">Sign in</Button>
      </form>
    </AuthShell>
  );
}
