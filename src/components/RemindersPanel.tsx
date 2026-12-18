import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { daysBetween, todayInUk } from "../../convex/lib/dates";
import { formatUkDate } from "../format";
import { useCanEdit } from "../lib/me";

function describeOffset(days: number) {
  if (days === 0) return "Ends today";
  if (days % 30 === 0) return `${days / 30} month${days === 30 ? "" : "s"} notice`;
  if (days % 7 === 0) return `${days / 7} week${days === 7 ? "" : "s"} notice`;
  return `${days} days notice`;
}

export function RemindersPanel({ onOpenLicence }: { onOpenLicence: (id: Id<"licences">) => void }) {
  const reminders = useQuery(api.reminders.listOpen);
  const acknowledge = useMutation(api.reminders.acknowledge);
  const canEdit = useCanEdit();
  if (!reminders || reminders.length === 0) return null;
  const today = todayInUk();

  return (
    <section className="card reminders">
      <h2>Reminders ({reminders.length})</h2>
      <ul>
        {reminders.map((r) => (
          <li key={r._id}>
            <button className="link" onClick={() => onOpenLicence(r.licenceId)}>
              <strong>{r.companyName}</strong> — {r.siteName}, floor {r.floor}, room {r.room}
            </button>
            <span className="muted">
              {describeOffset(r.daysBefore)} · ends {formatUkDate(r.endDate)} (
              {daysBetween(today, r.endDate)} days)
            </span>
            {canEdit && <button onClick={() => acknowledge({ id: r._id })}>Dismiss</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}
