import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "./ui";

export default function PasswordInput({ id, error, ...rest }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={id} type={show ? "text" : "password"} error={error} className="pr-10" {...rest} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}
        className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-md text-muted hover:text-ink">
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}
