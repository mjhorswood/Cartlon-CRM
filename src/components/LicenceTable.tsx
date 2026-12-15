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
  onEdit: (id: Id<"licences">) => void;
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
          </tr>
        </thead>
        <tbody>
          {licences.map((l) => {
            const daysLeft = daysBetween(today, l.endDate);
            return (
              <tr key={l._id} onClick={() => onEdit(l._id)} className={l.archived ? "archived" : ""}>
                <td className="strong">{l.companyName}</td>
                <td>{l.siteName}</td>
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
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
