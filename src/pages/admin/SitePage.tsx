import { useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { LicenceForm, type LicenceTab } from "../../components/LicenceForm";
import { LicenceTable } from "../../components/LicenceTable";
import { Link } from "../../lib/router";
import { NotFound } from "../NotFound";
import { AuditTable } from "./ActivityPage";
import { SiteForm } from "./SiteForm";

export function SitePage({ id }: { id: string }) {
  const sites = useQuery(api.sites.list);
  const licences = useQuery(api.licences.list, { includeArchived: true });
  const history = useQuery(api.audit.list, { limit: 50, resourceType: "site", resourceId: id });
  const [editing, setEditing] = useState<{ id: Id<"licences">; tab?: LicenceTab } | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  if (sites === undefined) return <p className="muted">Loading…</p>;
  const site = sites.find((s) => s._id === id);
  if (!site) return <NotFound />;
  const here = (licences ?? []).filter((l) => l.siteId === site._id && (showArchived || !l.archived));

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/admin/sites" className="small">
            ← All sites
          </Link>
          <h2>
            {site.name} {site.code && <span className="muted">({site.code})</span>}
          </h2>
        </div>
      </div>

      <section className="card">
        <h3 className="first">Site details</h3>
        {/* key: reload the form if someone else changes the site */}
        <SiteForm key={JSON.stringify(site)} site={site} />
      </section>

      <section className="card">
        <div className="toolbar">
          <h3 className="first grow">Licences at {site.name}</h3>
          <label className="checkbox">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            Show archived
          </label>
        </div>
        {licences === undefined ? (
          <p className="muted">Loading…</p>
        ) : (
          <LicenceTable licences={here} onEdit={(lid, tab) => setEditing({ id: lid, tab })} />
        )}
      </section>

      <section className="card">
        <h3 className="first">Changes to this site</h3>
        {history === undefined ? <p className="muted">Loading…</p> : <AuditTable entries={history} />}
      </section>

      {editing && (
        <LicenceForm key={editing.id} licenceId={editing.id} initialTab={editing.tab} onClose={() => setEditing(null)} />
      )}
    </>
  );
}
