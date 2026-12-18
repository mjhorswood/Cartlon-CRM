import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { daysBetween, todayInUk } from "../../convex/lib/dates";
import { formatRental, formatUkDate, STATUS_LABEL } from "../format";

type Licence = FunctionReturnType<typeof api.licences.list>[number];

export function LicenceTable({
  licences,
  onEdit,
}: {
  licences: Licence[];
  onEdit: (id: Id<"licences">, tab?: "details" | "move_in" | "move_out") => void;
}) {
  if (licences.length === 0) {
    return <p className="muted empty">No licences match. Add one with “New licence”.</p>;
  }
  const today = todayInUk();
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Company</th>
            <th>Site</th>
            <th>Floor</th>
            <th>Room</th>
            <th>Rental</th>
            <th>Start</th>
            <th>End</th>
            <th>Status</th>
            <th>Checklists</th>
          </tr>
        </thead>
        <tbody>
          {licences.map((l) => {
            const daysLeft = daysBetween(today, l.endDate);
            return (
              <tr key={l._id} onClick={() => onEdit(l._id)} className={l.archived ? "archived" : ""}>
                <td className="strong">{l.companyName}</td>
                <td>{l.siteCode ? `${l.siteName} (${l.siteCode})` : l.siteName}</td>
                <td>{l.floor}</td>
                <td>{l.room}</td>
                <td>{formatRental(l.rentalPence, l.rentalFrequency)}</td>
                <td>{formatUkDate(l.startDate)}</td>
                <td>
                  {formatUkDate(l.endDate)}
                  {l.status === "expiring" && <div className="small muted">{daysLeft} days left</div>}
                </td>
                <td>
                  <span className={`badge ${l.status}`}>
                    {l.archived ? "Archived" : STATUS_LABEL[l.status]}
                  </span>
                </td>
                <td>
                  {l.checklists
                    .filter((c) => c.status === "open")
                    .map((c) => (
                      <button
                        key={c.kind}
                        className={`pill ${c.overdue ? "overdue" : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onEdit(l._id, c.kind);
                        }}
                        title={c.overdue ? `${c.overdue} overdue` : undefined}
                      >
                        {c.kind === "move_in" ? "Moving in" : `Leaving ${formatUkDate(c.vacateDate!)}`} {c.done}/{c.total}
                        {c.overdue > 0 && " ⚠"}
                      </button>
                    ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
