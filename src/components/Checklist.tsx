import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { errorMessage } from "../lib/errors";
import { useCanEdit } from "../lib/me";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import { formatUkDate } from "../format";
import { buildMailAction, type MailContext } from "../mailto";

type Checklists = FunctionReturnType<typeof api.checklists.forLicence>;
type Task = NonNullable<Checklists["move_in"]>["tasks"][number];

export function Checklist({
  tasks,
  mail,
}: {
  tasks: Task[];
  mail: Omit<MailContext, "doorPhone">;
}) {
  const doorPhone = tasks.find((t) => t.stepKey === "door_phone")?.reference;
  const relevant = tasks.filter((t) => t.status !== "na");
  const done = relevant.filter((t) => t.status === "done").length;
  return (
    <div>
      <div className="progress">
        <div className="progress-bar" style={{ width: `${relevant.length ? (done / relevant.length) * 100 : 0}%` }} />
      </div>
      <p className="small muted">
        {done} of {relevant.length} steps done
        {tasks.length > relevant.length && ` · ${tasks.length - relevant.length} not needed`}
      </p>
      <ul className="checklist">
        {tasks.map((t) => (
          <TaskRow key={t._id} task={t} mail={{ ...mail, doorPhone }} />
        ))}
      </ul>
    </div>
  );
}

function TaskRow({ task: t, mail }: { task: Task; mail: MailContext }) {
  const canEdit = useCanEdit();
  const update = useMutation(api.checklists.updateTask);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(args: Omit<Parameters<typeof update>[0], "taskId">) {
    setError(null);
    try {
      await update({ taskId: t._id, ...args });
    } catch (e) {
      setError(errorMessage(e, "Couldn't save"));
    }
  }

  const blocked = t.blockedBy.length > 0;
  const action = t.action ? buildMailAction(t.action, mail) : null;

  return (
    <li className={`task ${t.status} ${t.overdue ? "overdue" : ""} ${t.critical ? "critical" : ""}`}>
      <div className="task-main">
        <input
          type="checkbox"
          aria-label={t.title}
          checked={t.status === "done"}
          disabled={!canEdit || t.status === "na" || (blocked && t.status !== "done")}
          title={blocked ? `Waiting for: ${t.blockedBy.join("; ")}` : undefined}
          onChange={(e) => run({ status: e.target.checked ? "done" : "todo" })}
        />
        <div className="task-body">
          <div className="task-title">
            {t.ref !== undefined && <span className="ref">{t.ref}</span>}
            <span>{t.title}</span>
            {t.critical && t.status === "todo" && <span className="badge expired">Must do</span>}
            {t.trackPayment && t.status === "done" && !t.paidDate && (
              <span className="badge expiring">Awaiting payment</span>
            )}
          </div>
          <div className="small muted task-meta">
            <span>{t.owner}</span>
            {t.status === "todo" && t.dueDate && (
              <span className={t.overdue ? "overdue-text" : ""}>
                {t.overdue ? "Overdue · was due " : "Due "}
                {formatUkDate(t.dueDate)}
              </span>
            )}
            {t.status === "done" && t.doneDate && <span>Done {formatUkDate(t.doneDate)}</span>}
            {t.paidDate && <span>Paid {formatUkDate(t.paidDate)}</span>}
            {t.reference && <span>{t.referenceLabel ?? "Ref"} {t.reference}</span>}
            {t.status === "na" && <span>Not needed</span>}
          </div>
          {t.detail && <div className="small task-detail">{t.detail}</div>}
          {blocked && t.status === "todo" && (
            <div className="small blocked">Waiting for: {t.blockedBy.join("; ")}</div>
          )}
          {t.autoNote && <div className="small auto-note">⚙ {t.autoNote}</div>}
          {t.notes && !open && <div className="small">📝 {t.notes}</div>}
          {error && <div className="small error">{error}</div>}
        </div>
        <div className="task-actions">
          {action &&
            (action.href ? (
              <a className="button" href={action.href}>
                ✉ {action.label}
              </a>
            ) : (
              <span className="small muted" title={action.missing}>
                ✉ {action.missing}
              </span>
            ))}
          {canEdit && <button className="small-btn" onClick={() => setOpen((o) => !o)}>
            {open ? "Close" : "Details"}
          </button>}
        </div>
      </div>
      {open && <TaskDetails task={t} onSave={run} onClose={() => setOpen(false)} />}
    </li>
  );
}

function TaskDetails({
  task: t,
  onSave,
  onClose,
}: {
  task: Task;
  onSave: (args: { status?: "todo" | "done" | "na"; doneDate?: string; paidDate?: string; reference?: string; notes?: string }) => Promise<void>;
  onClose: () => void;
}) {
  const [doneDate, setDoneDate] = useState(t.doneDate ?? "");
  const [paidDate, setPaidDate] = useState(t.paidDate ?? "");
  const [reference, setReference] = useState(t.reference ?? "");
  const [notes, setNotes] = useState(t.notes ?? "");

  return (
    <div className="task-details grid">
      {t.status === "done" && (
        <label>
          {t.trackPayment ? "Date issued" : "Date done"}
          <input type="date" value={doneDate} onChange={(e) => setDoneDate(e.target.value)} />
        </label>
      )}
      {t.trackPayment && t.status === "done" && (
        <label>
          Date paid
          <input type="date" value={paidDate} onChange={(e) => setPaidDate(e.target.value)} />
        </label>
      )}
      {t.referenceLabel && (
        <label>
          {t.referenceLabel}
          <input value={reference} onChange={(e) => setReference(e.target.value)} />
        </label>
      )}
      <label className="full">
        Notes
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <div className="full actions">
        {!t.critical && t.status !== "done" && (
          <button type="button" className="ghost" onClick={() => onSave({ status: t.status === "na" ? "todo" : "na" })}>
            {t.status === "na" ? "Needed after all" : "Not needed"}
          </button>
        )}
        <span className="spacer" />
        <button
          type="button"
          className="primary"
          onClick={async () => {
            await onSave({
              notes,
              reference: t.referenceLabel ? reference : undefined,
              doneDate: t.status === "done" && doneDate ? doneDate : undefined,
              paidDate: t.trackPayment && t.status === "done" ? paidDate : undefined,
            });
            onClose();
          }}
        >
          Save
        </button>
      </div>
    </div>
  );
}
