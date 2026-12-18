import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Link } from "../../lib/router";
import { AuditTable } from "./ActivityPage";

export function OverviewPage() {
  const members = useQuery(api.members.list);
  const sites = useQuery(api.sites.list);
  const settings = useQuery(api.settings.get);
  const recent = useQuery(api.audit.list, { limit: 8 });

  const admins = members?.members.filter((m) => m.role === "admin").length ?? 0;
  const settingsGaps = settings
    ? (["licensorName", "licensorCompanyNumber", "licensorRegisteredOffice", "noticeEmail", "itContactEmail"] as const).filter(
        (k) => !settings[k],
      ).length
    : 0;
  const sitesIncomplete = (sites ?? []).filter((s) => !s.address || !s.centreName || !s.frontDoorContactName).length;

  return (
    <>
      <div className="page-head">
        <h2>Admin</h2>
      </div>
      <section className="admin-cards">
        <Link to="/admin/users" className="admin-card">
          <span className="stat-value">{members?.members.length ?? "…"}</span>
          <strong>Users</strong>
          <span className="small muted">
            {members ? `${admins} admin${admins === 1 ? "" : "s"}` : ""}
            {members?.invites.length ? ` · ${members.invites.length} invitation${members.invites.length === 1 ? "" : "s"} pending` : ""}
          </span>
          {members && admins < 2 && <span className="small warn-text">Add a second admin, in case you're locked out</span>}
        </Link>
        <Link to="/admin/sites" className="admin-card">
          <span className="stat-value">{sites?.length ?? "…"}</span>
          <strong>Sites</strong>
          <span className="small muted">
            {sitesIncomplete ? `${sitesIncomplete} missing details` : "All details filled in"}
          </span>
        </Link>
        <Link to="/admin/settings" className="admin-card">
          <span className="stat-value">{settingsGaps === 0 ? "✓" : settingsGaps}</span>
          <strong>Settings</strong>
          <span className="small muted">{settingsGaps ? "Blanks to fill in" : "Licensor and contact details complete"}</span>
        </Link>
        <Link to="/admin/activity" className="admin-card">
          <span className="stat-value">↻</span>
          <strong>Activity log</strong>
          <span className="small muted">Who changed what, and when</span>
        </Link>
      </section>
      <section className="card">
        <div className="toolbar">
          <h3 className="first grow">Recent activity</h3>
          <Link to="/admin/activity" className="small">
            See all →
          </Link>
        </div>
        {recent === undefined ? <p className="muted">Loading…</p> : <AuditTable entries={recent} />}
      </section>
    </>
  );
}
