import { useState } from "react";
import { LogOut } from "lucide-react";
import PageHeader from "../components/PageHeader";
import PasswordInput from "../components/PasswordInput";
import { Button, Field, Input, Segmented, Textarea } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useToast } from "../context/ToastContext";
import { userApi, errorMessage, fieldErrors } from "../lib/api";
import { validatePasswordChange } from "../lib/validation";

function Section({ title, description, children }) {
  return (
    <section className="grid gap-5 border-b border-line py-8 first:pt-0 last:border-b-0 md:grid-cols-[220px_1fr] md:gap-10">
      <div><h2 className="text-[15px] font-semibold">{title}</h2>{description && <p className="mt-1 text-[13px] leading-relaxed text-muted">{description}</p>}</div>
      <div className="max-w-md">{children}</div>
    </section>
  );
}

function ProfileForm() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [bio, setBio] = useState(user.bio || "");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const dirty = name.trim() !== user.name || bio.trim() !== (user.bio || "");

  async function save(e) {
    e.preventDefault();
    const found = {};
    if (name.trim().length < 2) found.name = "Name must be at least 2 characters";
    if (bio.length > 280) found.bio = "Keep your bio under 280 characters";
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const { data } = await userApi.update({ name: name.trim(), bio: bio.trim() });
      setUser(data.user);
      toast.success("Profile saved");
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) setErrors(fe); else toast.error(errorMessage(err, "Couldn't save your profile."));
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={save} noValidate className="grid gap-4">
      <Field label="Display name" htmlFor="p-name" error={errors.name}><Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} autoComplete="name" /></Field>
      <Field label="Email" htmlFor="p-email" hint="Your email is your sign-in and can't be changed here."><Input id="p-email" value={user.email} readOnly disabled /></Field>
      <Field label="About you" htmlFor="p-bio" error={errors.bio} hint={`${bio.length}/280`}><Textarea id="p-bio" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} error={errors.bio} placeholder="A line about you or what you're working on" /></Field>
      <div><Button variant="primary" type="submit" loading={busy} disabled={!dirty}>Save profile</Button></div>
    </form>
  );
}

function PasswordForm() {
  const { startSession, user } = useAuth();
  const toast = useToast();
  const empty = { currentPassword: "", newPassword: "", confirm: "" };
  const [v, setV] = useState(empty);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const on = (k) => (e) => { setV((s) => ({ ...s, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: undefined })); };

  async function save(e) {
    e.preventDefault();
    const found = validatePasswordChange(v);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const { data } = await userApi.changePassword({ currentPassword: v.currentPassword, newPassword: v.newPassword });
      startSession({ user: data.user ?? user, token: data.token }); // old tokens are revoked server-side; keep this session alive with the new one
      setV(empty);
      toast.success("Password updated. Other devices have been signed out.");
    } catch (err) {
      if (err.response?.data?.error?.code === "WRONG_PASSWORD") setErrors({ currentPassword: "That isn't your current password" });
      else { const fe = fieldErrors(err); if (Object.keys(fe).length) setErrors(fe); else toast.error(errorMessage(err, "Couldn't change your password.")); }
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={save} noValidate className="grid gap-4">
      <Field label="Current password" htmlFor="pw-cur" error={errors.currentPassword}><PasswordInput id="pw-cur" autoComplete="current-password" value={v.currentPassword} onChange={on("currentPassword")} error={errors.currentPassword} /></Field>
      <Field label="New password" htmlFor="pw-new" error={errors.newPassword} hint="At least 8 characters, with a letter and a number."><PasswordInput id="pw-new" autoComplete="new-password" value={v.newPassword} onChange={on("newPassword")} error={errors.newPassword} /></Field>
      <Field label="Confirm new password" htmlFor="pw-conf" error={errors.confirm}><PasswordInput id="pw-conf" autoComplete="new-password" value={v.confirm} onChange={on("confirm")} error={errors.confirm} /></Field>
      <div><Button variant="primary" type="submit" loading={busy}>Update password</Button></div>
    </form>
  );
}

export default function SettingsPage() {
  const { logout, setUser, user } = useAuth();
  const { theme, setTheme } = useTheme();
  const toast = useToast();

  async function changeTheme(next) {
    setTheme(next); // applies instantly; saved to the account so it follows you across devices
    try { const { data } = await userApi.update({ theme: next }); setUser(data.user); }
    catch (err) { toast.error(`Theme applied here, but couldn't be saved to your account. ${errorMessage(err, "")}`.trim()); }
  }

  return (
    <>
      <PageHeader title="Settings" subtitle={`Signed in as ${user.email}`} />
      <Section title="Profile" description="How you appear in TaskMate."><ProfileForm /></Section>
      <Section title="Appearance" description="System follows your device setting.">
        <Segmented label="Theme" value={theme} onChange={changeTheme} options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "system", label: "System" }]} />
      </Section>
      <Section title="Password" description="Changing your password signs you out everywhere else."><PasswordForm /></Section>
      <Section title="Session" description="Sign out on this device."><Button onClick={logout}><LogOut size={15} />Sign out</Button></Section>
    </>
  );
}
