import { useMutation, useQuery } from "convex/react";
import { errorMessage } from "../lib/errors";
import { useCanEdit } from "../lib/me";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { earliestLeavingDate } from "../../convex/lib/agreement";
import { todayInUk } from "../../convex/lib/dates";
import { formatUkDate } from "../format";
import { Checklist } from "./Checklist";

export function LicenceChecklists({
  licenceId,
  kind,
  onDone,
}: {
  licenceId: Id<"licences">;
  kind: "move_in" | "move_out";
  onDone: () => void;
}) {
  const checklists = useQuery(api.checklists.forLicence, { licenceId });
  const licence = useQuery(api.licences.get, { id: licenceId });
  const sites = useQuery(api.sites.list);
  const settings = useQuery(api.settings.get);
  const startMoveIn = useMutation(api.checklists.startMoveIn);
  const withdraw = useMutation(api.checklists.withdrawNotice);
  const canEdit = useCanEdit();

  if (!checklists || !licence || !sites || !settings) return <p className="muted">Loading…</p>;
  const checklist = checklists[kind];
  const site = sites.find((s) => s._id === licence.siteId);

  if (!checklist) {
    return kind === "move_in" ? (
      <div className="empty-state">
        <p>No move-in checklist for this licence. Licences added for existing licensees don't have one.</p>
        {canEdit && (
          <button className="primary" onClick={() => startMoveIn({ licenceId })}>
            Start move-in checklist
          </button>
        )}
      </div>
    ) : canEdit ? (
      <GiveNotice licenceId={licenceId} noticeWeeks={licence.noticeWeeks} endDate={licence.endDate} />
    ) : (
      <p className="muted">No notice has been given for this licence.</p>
    );
  }

  return (
    <div>
      {kind === "move_out" && (
        <div className="notice-banner">
          <div>
            Notice given {formatUkDate(checklist.noticeDate!)} · leaving{" "}
            <strong>{formatUkDate(checklist.vacateDate!)}</strong>
          </div>
          {checklist.status === "open" && canEdit && (
            <button
              className="ghost"
              onClick={() => {
                if (confirm("Withdraw notice? The licensee is staying, and this deletes the move-out checklist.")) {
                  void withdraw({ licenceId });
                }
              }}
            >
              Withdraw notice
            </button>
          )}
        </div>
      )}
      {kind === "move_in" && licence.status !== "expired" && !checklists.move_in?.tasks.find((t) => t.stepKey === "licence_signed" && t.status === "done") && (
        <div className="keys-warning">🔑 Licence not signed yet: do not hand over any keys.</div>
      )}
      {checklist.status === "complete" && (
        <div className="complete-banner">
          ✓ Checklist complete
          {kind === "move_out" && " · licence archived"}
        </div>
      )}
      <Checklist
        tasks={checklist.tasks}
        mail={{
          kind,
          licence,
          site,
          settings,
          vacateDate: checklist.vacateDate,
        }}
      />
      <div className="actions">
        <span className="spacer" />
        <button onClick={onDone}>Close</button>
      </div>
    </div>
  );
}

function GiveNotice({
  licenceId,
  noticeWeeks,
  endDate,
}: {
  licenceId: Id<"licences">;
  noticeWeeks?: number;
  endDate: string;
}) {
  const giveNotice = useMutation(api.checklists.giveNotice);
  const [noticeDate, setNoticeDate] = useState(todayInUk());
  const [vacateDate, setVacateDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const earliest = noticeWeeks && noticeDate ? earliestLeavingDate(noticeDate, noticeWeeks, endDate) : undefined;

  return (
    <form
      className="empty-state"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try {
          await giveNotice({ licenceId, noticeDate, vacateDate });
        } catch (err) {
          setError(errorMessage(err, "Couldn't record notice"));
        }
      }}
    >
      <h3>Licensee gives notice</h3>
      <p className="small muted">
        Records the notice and starts the move-out checklist, with due dates worked out from the leaving date. It
        includes a reminder 2 weeks before to check they are still leaving.
      </p>
      <div className="grid">
        <label>
          Notice received
          <input type="date" required value={noticeDate} onChange={(e) => setNoticeDate(e.target.value)} />
        </label>
        <label>
          Leaving date
          <input type="date" required value={vacateDate} onChange={(e) => setVacateDate(e.target.value)} />
        </label>
      </div>
      {earliest && (
        <p className={`small ${vacateDate && vacateDate < earliest ? "error" : "muted"}`}>
          {noticeWeeks} weeks&apos; notice, and notice can&apos;t shorten a term ending {formatUkDate(endDate)}: earliest
          leaving date {formatUkDate(earliest)}.
          {vacateDate && vacateDate < earliest && " This is short notice. Check the licence terms."}
        </p>
      )}
      {!noticeWeeks && <p className="small muted">Add the notice period on the Details tab to have it checked automatically.</p>}
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <span className="spacer" />
        <button type="submit" className="primary">
          Record notice &amp; start move-out
        </button>
      </div>
    </form>
  );
}
