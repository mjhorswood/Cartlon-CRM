import { useState, type FormEvent } from "react";
import { authClient } from "../lib/auth-client";
import { useMe } from "../lib/me";

const MIN_PASSWORD = 12;

export function AccountDialog({ onClose }: { onClose: () => void }) {
  const me = useMe();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (next.length < MIN_PASSWORD) return setMessage({ ok: false, text: `Use at least ${MIN_PASSWORD} characters.` });
    if (next !== confirm) return setMessage({ ok: false, text: "The new passwords don't match." });
    const { error } = await authClient.changePassword({
      currentPassword: current,
      newPassword: next,
      revokeOtherSessions: true,
    });
    if (error) {
      setMessage({
        ok: false,
        text: error.status === 429 ? "Too many attempts. Please wait a few minutes." : "Your current password is incorrect.",
      });
      return;
    }
    setCurrent("");
    setNext("");
    setConfirm("");
    setMessage({ ok: true, text: "Password changed. You've been signed out everywhere else." });
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={onSubmit}>
        <h2>Your account</h2>
        <p>
          {me.name} · {me.email} · <span className="badge upcoming">{me.role}</span>
        </p>
        <h3>Change password</h3>
        <div className="grid">
          <label className="full">
            Current password
            <input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          </label>
          <label>
            New password
            <input type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} />
          </label>
          <label>
            Confirm new password
            <input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
        </div>
        {message && <p className={message.ok ? "saved" : "error"}>{message.text}</p>}
        <div className="actions">
          <span className="spacer" />
          <button type="button" onClick={onClose}>
            Close
          </button>
          <button className="primary">Change password</button>
        </div>
      </form>
    </div>
  );
}
