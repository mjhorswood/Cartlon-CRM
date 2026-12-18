import { useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Doc } from "../../../convex/_generated/dataModel";

export const ACTION_LABEL: Record<string, string> = {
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

type Entry = Doc<"auditLog">;

const FILTERS: { value: string; label: string }[] = [
  { value: "", label: "Everything" },
  { value: "licence", label: "Licences" },
  { value: "checklist", label: "Checklists" },
  { value: "task", label: "Checklist steps" },
  { value: "reminder", label: "Reminders" },
  { value: "site", label: "Sites" },
  { value: "settings", label: "Settings" },
  { value: "member", label: "Users & sign-ins" },
  { value: "invite", label: "Invitations" },
];

export function ActivityPage() {
  const [type, setType] = useState("");
  const [search, setSearch] = useState("");
  const entries = useQuery(api.audit.list, { limit: 500, resourceType: type || undefined });
  const term = search.trim().toLowerCase();
  const shown = (entries ?? []).filter(
    (e) =>
      !term ||
      [e.actorEmail, e.summary ?? "", ACTION_LABEL[e.action] ?? e.action].some((f) => f.toLowerCase().includes(term)),
  );
  return (
    <>
      <div className="page-head">
        <h2>Activity log</h2>
      </div>
      <section className="card">
        <div className="toolbar">
          <input type="search" placeholder="Search person, action or details…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
        {entries === undefined ? <p className="muted">Loading…</p> : <AuditTable entries={shown} />}
        <p className="small muted">Shows the most recent 500 entries{type ? " of this kind" : ""}.</p>
      </section>
    </>
  );
}

export function AuditTable({ entries }: { entries: Entry[] }) {
  if (entries.length === 0) return <p className="muted empty">Nothing recorded.</p>;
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
            <tr key={e._id} className="static">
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
