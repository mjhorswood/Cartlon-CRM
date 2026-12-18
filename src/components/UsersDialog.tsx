import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { errorMessage } from "../lib/errors";

type Role = "admin" | "staff" | "readonly";
const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin: everything, including users & settings",
  staff: "Staff: licences & checklists",
  readonly: "Read only",
};

export function UsersDialog({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<"users" | "audit">("users");
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <h2>Users &amp; activity</h2>
        <nav className="tabs">
          <button className={tab === "users" ? "active" : ""} onClick={() => setTab("users")}>
            Users
          </button>
          <button className={tab === "audit" ? "active" : ""} onClick={() => setTab("audit")}>
            Activity log
          </button>
        </nav>
        {tab === "users" ? <Users /> : <AuditLog />}
        <div className="actions">
          <span className="spacer" />
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

function Users() {
  const data = useQuery(api.members.list);
  const setRole = useMutation(api.members.setRole);
  const remove = useMutation(api.members.remove);
  const revoke = useMutation(api.members.revokeInvite);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  if (!data) return <p className="muted">Loading…</p>;
  return (
    <div>
      <InviteForm />
      {error && <p className="error">{error}</p>}
      <h3>People with access</h3>
      <table>
        <tbody>
          {data.members.map((m) => (
            <tr key={m._id}>
              <td>
                <strong>{m.name}</strong>
                {m.isMe && <span className="muted"> (you)</span>}
                <div className="small muted">{m.email}</div>
              </td>
              <td>
                <select
                  value={m.role}
                  onChange={(e) => run(() => setRole({ id: m._id, role: e.target.value as Role }))}
                >
                  <option value="admin">Admin</option>
                  <option value="staff">Staff</option>
                  <option value="readonly">Read only</option>
                </select>
              </td>
              <td>
                {!m.isMe && (
                  <button
                    className="ghost small-btn"
                    onClick={() => {
                      if (confirm(`Remove ${m.email}? They'll be signed out straight away.`)) {
                        void run(() => remove({ id: m._id }));
                      }
                    }}
                  >
                    Remove
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.invites.length > 0 && (
        <>
          <h3>Pending invitations</h3>
          <table>
            <tbody>
              {data.invites.map((i) => (
                <tr key={i._id}>
                  <td>
                    {i.email}
                    <div className="small muted">
                      {i.role} · expires {new Date(i.expiresAt).toLocaleDateString("en-GB")} · by {i.createdBy}
                    </div>
                  </td>
                  <td>
                    <button className="ghost small-btn" onClick={() => run(() => revoke({ id: i._id as Id<"invites"> }))}>
                      Cancel invite
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <p className="small muted">
        To reset someone&apos;s forgotten password, remove them and send a new invitation.
      </p>
    </div>
  );
}

function InviteForm() {
  const createInvite = useMutation(api.members.createInvite);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("staff");
  const [created, setCreated] = useState<{ email: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const { url } = await createInvite({ email, role });
      setCreated({ email: email.trim(), url });
      setCopied(false);
      setEmail("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  if (created) {
    const body = `Hi,\n\nYou've been invited to the Carlton Enterprises CRM. Open this link to set up your account (it works once and expires in 7 days):\n\n${created.url}\n`;
    return (
      <div className="invite-created">
        <strong>Invitation created for {created.email}</strong>
        <p className="small">
          Send them this link. It&apos;s only shown now, works once and expires in 7 days.
        </p>
        <input readOnly value={created.url} onFocus={(e) => e.target.select()} />
        <div className="actions">
          <button
            onClick={async () => {
              await navigator.clipboard.writeText(created.url);
              setCopied(true);
            }}
          >
            {copied ? "✓ Copied" : "Copy link"}
          </button>
          <a
            className="button"
            href={`mailto:${encodeURIComponent(created.email)}?subject=${encodeURIComponent("Your Carlton CRM invitation")}&body=${encodeURIComponent(body)}`}
          >
            ✉ Email it
          </a>
          <span className="spacer" />
          <button onClick={() => setCreated(null)}>Done</button>
        </div>
      </div>
    );
  }

  return (
    <form className="invite-form" onSubmit={onSubmit}>
      <input type="email" required placeholder="Email address to invite" value={email} onChange={(e) => setEmail(e.target.value)} />
      <select value={role} onChange={(e) => setRole(e.target.value as Role)} title={ROLE_LABEL[role]}>
        <option value="staff">Staff</option>
        <option value="readonly">Read only</option>
        <option value="admin">Admin</option>
      </select>
      <button className="primary">Invite</button>
      {error && <p className="error full">{error}</p>}
      <p className="small muted full">{ROLE_LABEL[role]}</p>
    </form>
  );
}

const ACTION_LABEL: Record<string, string> = {
  "auth.sign_in": "Signed in",
  "member.invite": "Invited a user",
  "member.invite_revoke": "Cancelled an invitation",
  "member.join": "Joined",
  "member.role_change": "Changed a role",
  "member.remove": "Removed a user",
  "settings.update": "Changed settings",
  "site.create": "Added a site",
  "site.update": "Changed a site",
  "licence.create": "Added a licence",
  "licence.update": "Edited a licence",
  "licence.archive": "Archived a licence",
  "licence.restore": "Restored a licence",
  "notice.give": "Recorded notice",
  "notice.withdraw": "Withdrew notice",
  "checklist.start": "Started a checklist",
  "checklist.task_update": "Updated a checklist step",
  "reminder.dismiss": "Dismissed a reminder",
};

function AuditLog() {
  const entries = useQuery(api.audit.list, { limit: 300 });
  if (!entries) return <p className="muted">Loading…</p>;
  if (entries.length === 0) return <p className="muted">Nothing recorded yet.</p>;
  return (
    <div className="table-wrap audit">
      <table>
        <thead>
          <tr>
            <th>When</th>
            <th>Who</th>
            <th>What</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e._id}>
              <td className="small">
                {new Date(e._creationTime).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
              </td>
              <td className="small">{e.actorEmail}</td>
              <td>{ACTION_LABEL[e.action] ?? e.action}</td>
              <td className="small muted">{e.summary}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
