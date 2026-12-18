import { useQuery } from "convex/react";
import { useMemo, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { EnquiryForm } from "../components/EnquiryForm";
import { formatRental, formatUkDate } from "../format";
import { useCanEdit } from "../lib/me";

type Status = "open" | "agreed" | "lost";

export function InterestedPage() {
  const canEdit = useCanEdit();
  const [status, setStatus] = useState<Status>("open");
  const enquiries = useQuery(api.enquiries.list, { status });
  const sites = useQuery(api.sites.list);
  const [search, setSearch] = useState("");
  const [siteFilter, setSiteFilter] = useState("");
  const [editing, setEditing] = useState<{ id?: Id<"enquiries"> } | null>(null);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (enquiries ?? []).filter(
      (e) =>
        (!siteFilter || e.siteId === siteFilter) &&
        (!term ||
          [e.companyName, e.contactName ?? "", e.contactEmail ?? "", e.siteName ?? "", e.room ?? "", e.notes ?? ""].some((f) =>
            f.toLowerCase().includes(term),
          )),
    );
  }, [enquiries, search, siteFilter]);
  const due = (enquiries ?? []).filter((e) => e.followUpDue).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h2>Interested parties</h2>
          <p className="muted small">
            People enquiring about a room. When they say yes, open them and click <strong>Agreed</strong> to create the
            licence.
          </p>
        </div>
        {canEdit && (
          <button className="primary" onClick={() => setEditing({})}>
            + New interested party
          </button>
        )}
      </div>

      <section className="card">
        <nav className="tabs">
          {(
            [
              ["open", "Interested"],
              ["agreed", "Agreed"],
              ["lost", "Not proceeding"],
            ] as const
          ).map(([key, label]) => (
            <button key={key} className={status === key ? "active" : ""} onClick={() => setStatus(key)}>
              {label}
              {key === "open" && status === "open" && due > 0 && <span className="pill overdue">{due} to follow up</span>}
            </button>
          ))}
        </nav>
        <div className="toolbar">
          <input type="search" placeholder="Search name, contact, room, notes…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)}>
            <option value="">All sites</option>
            {sites?.map((s) => (
              <option key={s._id} value={s._id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {enquiries === undefined ? (
          <p className="muted">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="muted empty">
            {status === "open" ? "No one is waiting on a decision. Add a new interested party when someone enquires." : "None."}
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Contact</th>
                  <th>Interested in</th>
                  <th>Quoted</th>
                  <th>Wants to start</th>
                  {status === "open" ? <th>Follow up</th> : <th>{status === "agreed" ? "Agreed" : "Closed"}</th>}
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => (
                  <tr key={e._id} onClick={() => setEditing({ id: e._id })} className={e.followUpDue ? "follow-up-due" : undefined}>
                    <td className="strong">{e.companyName}</td>
                    <td>
                      {e.contactName ?? <span className="muted">-</span>}
                      {(e.contactPhone || e.contactEmail) && <div className="small muted">{e.contactPhone ?? e.contactEmail}</div>}
                    </td>
                    <td>
                      {e.siteName ? (
                        <>
                          {e.siteCode ?? e.siteName}
                          {e.floor && `, floor ${e.floor}`}
                          {e.room && `, room ${e.room}`}
                        </>
                      ) : (
                        <span className="muted">Not decided</span>
                      )}
                    </td>
                    <td>
                      {e.rentalPence !== undefined ? formatRental(e.rentalPence, e.rentalFrequency ?? "monthly") : <span className="muted">-</span>}
                    </td>
                    <td>
                      {e.desiredStartDate ? formatUkDate(e.desiredStartDate) : <span className="muted">-</span>}
                      {e.termMonths && <div className="small muted">{e.termMonths} months</div>}
                    </td>
                    {status === "open" ? (
                      <td>
                        {e.followUpDate ? (
                          <span className={e.followUpDue ? "overdue-text" : undefined}>{formatUkDate(e.followUpDate)}</span>
                        ) : (
                          <span className="muted">Not set</span>
                        )}
                      </td>
                    ) : (
                      <td>
                        {e.closedDate ? formatUkDate(e.closedDate) : ""}
                        {e.lostReason && <div className="small muted">{e.lostReason}</div>}
                      </td>
                    )}
                    <td>{e.source ?? <span className="muted">-</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing && <EnquiryForm key={editing.id ?? "new"} enquiryId={editing.id} onClose={() => setEditing(null)} />}
    </>
  );
}
