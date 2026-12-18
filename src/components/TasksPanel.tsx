import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { formatUkDate } from "../format";

export function TasksPanel({
  onOpen,
}: {
  onOpen: (id: Id<"licences">, tab: "move_in" | "move_out") => void;
}) {
  const tasks = useQuery(api.checklists.dueSoon);
  if (!tasks || tasks.length === 0) return null;
  const overdue = tasks.filter((t) => t.overdue).length;

  return (
    <section className="card tasks-panel">
      <h2>
        Move-in / move-out tasks due this week ({tasks.length})
        {overdue > 0 && <span className="badge expired">{overdue} overdue</span>}
      </h2>
      <ul>
        {tasks.map((t) => (
          <li key={t._id} className={t.overdue ? "overdue" : ""}>
            <span className={`badge ${t.kind === "move_in" ? "upcoming" : "expiring"}`}>
              {t.kind === "move_in" ? "Move in" : "Move out"}
            </span>
            <button className="link" onClick={() => onOpen(t.licenceId, t.kind)}>
              <strong>{t.companyName}</strong> ({t.siteName} room {t.room}): {t.title}
              {t.blocked && <span className="muted"> · waiting on earlier steps</span>}
            </button>
            <span className="muted small">{t.owner}</span>
            <span className={`small ${t.overdue ? "overdue-text" : "muted"}`}>
              {t.overdue ? "Overdue " : "Due "}
              {formatUkDate(t.dueDate)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
