import { useQuery } from "convex/react";
import { useMemo, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { LicenceStatus } from "../../convex/lib/dates";
import { LicenceForm, type LicenceTab } from "../components/LicenceForm";
import { useMe } from "../lib/me";
import { Link } from "../lib/router";
import { TasksPanel } from "../components/TasksPanel";
import { LicenceTable } from "../components/LicenceTable";
import { RemindersPanel } from "../components/RemindersPanel";

type Editing = { mode: "new" } | { mode: "edit"; id: Id<"licences">; tab?: LicenceTab } | null;

export function DashboardPage() {
  const [showArchived, setShowArchived] = useState(false);
  const licences = useQuery(api.licences.list, { includeArchived: showArchived });
  const sites = useQuery(api.sites.list);
  const [search, setSearch] = useState("");
  const [siteFilter, setSiteFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<LicenceStatus | "">("");
  // /?licence=<id> opens that licence (e.g. straight after agreeing an enquiry).
  const [editing, setEditing] = useState<Editing>(() => {
    const id = new URLSearchParams(window.location.search).get("licence");
    return id ? { mode: "edit", id: id as Id<"licences"> } : null;
  });
  const enquiries = useQuery(api.enquiries.list, {});
  const me = useMe();
  const closeLicence = () => {
    setEditing(null);
    if (window.location.search) window.history.replaceState(null, "", "/");
  };

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (licences ?? []).filter(
      (l) =>
        (!siteFilter || l.siteId === siteFilter) &&
        (!statusFilter || l.status === statusFilter) &&
        (!term ||
          [l.companyName, l.siteName, l.floor, l.room, l.contactName ?? ""].some((f) =>
            f.toLowerCase().includes(term),
          )),
    );
  }, [licences, search, siteFilter, statusFilter]);

  const counts = useMemo(() => {
    const c = { active: 0, expiring: 0, expired: 0, upcoming: 0 };
    for (const l of licences ?? []) if (!l.archived) c[l.status]++;
    return c;
  }, [licences]);

  return (
    <>
      <div className="page-head">
        <h2>Licences</h2>
        {me.role !== "readonly" && (
          <button className="primary" onClick={() => setEditing({ mode: "new" })}>
            + New licence
          </button>
        )}
      </div>

      <section className="stats">
        <Stat label="Active" value={counts.active} />
        <Stat label="Expiring within 2 months" value={counts.expiring} tone="warn" />
        <Stat label="Expired" value={counts.expired} tone="bad" />
        <Stat label="Upcoming" value={counts.upcoming} />
        <Link to="/interested" className="stat stat-link">
          <span className="stat-value">{enquiries?.length ?? 0}</span>
          <span className="muted">
            Interested
            {enquiries?.some((e) => e.followUpDue) && (
              <span className="overdue-text"> · {enquiries.filter((e) => e.followUpDue).length} to follow up</span>
            )}
          </span>
        </Link>
      </section>

      <TasksPanel onOpen={(id, tab) => setEditing({ mode: "edit", id, tab })} />

      <RemindersPanel onOpenLicence={(id) => setEditing({ mode: "edit", id })} />

      <section className="card">
        <div className="toolbar">
          <input
            type="search"
            placeholder="Search company, site, floor, room…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)}>
            <option value="">All sites</option>
            {sites?.map((s) => (
              <option key={s._id} value={s._id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as LicenceStatus | "")}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="expiring">Expiring soon</option>
            <option value="expired">Expired</option>
            <option value="upcoming">Upcoming</option>
          </select>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            Show archived
          </label>
        </div>
        {licences === undefined ? (
          <p className="muted">Loading…</p>
        ) : (
          <LicenceTable licences={filtered} onEdit={(id, tab) => setEditing({ mode: "edit", id, tab })} />
        )}
      </section>

      {editing && (
        <LicenceForm
          key={editing.mode === "edit" ? editing.id : "new"}
          licenceId={editing.mode === "edit" ? editing.id : undefined}
          initialTab={editing.mode === "edit" ? editing.tab : undefined}
          onClose={closeLicence}
        />
      )}
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "warn" | "bad" }) {
  return (
    <div className={`stat ${tone ?? ""}`}>
      <span className="stat-value">{value}</span>
      <span className="muted">{label}</span>
    </div>
  );
}
