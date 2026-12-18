import { useQuery } from "convex/react";
import { useMemo, useState } from "react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import type { LicenceStatus } from "../convex/lib/dates";
import { LicenceForm, type LicenceTab } from "./components/LicenceForm";
import { AccountDialog } from "./components/AccountDialog";
import { SettingsDialog } from "./components/SettingsDialog";
import { UsersDialog } from "./components/UsersDialog";
import { authClient } from "./lib/auth-client";
import { useMe } from "./lib/me";
import { TasksPanel } from "./components/TasksPanel";
import { LicenceTable } from "./components/LicenceTable";
import { RemindersPanel } from "./components/RemindersPanel";

type Editing = { mode: "new" } | { mode: "edit"; id: Id<"licences">; tab?: LicenceTab } | null;

export default function App() {
  const [showArchived, setShowArchived] = useState(false);
  const licences = useQuery(api.licences.list, { includeArchived: showArchived });
  const sites = useQuery(api.sites.list);
  const [search, setSearch] = useState("");
  const [siteFilter, setSiteFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<LicenceStatus | "">("");
  const [editing, setEditing] = useState<Editing>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showUsers, setShowUsers] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const me = useMe();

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
    <div className="app">
      <header className="header">
        <div>
          <h1>Carlton Enterprises</h1>
          <p className="muted">Licence management</p>
        </div>
        <div className="header-actions">
          {me.role === "admin" && <button onClick={() => setShowUsers(true)}>Users</button>}
          {me.role === "admin" && <button onClick={() => setShowSettings(true)}>Settings</button>}
          <button onClick={() => setShowAccount(true)} title={me.email}>
            {me.name}
          </button>
          <button className="ghost" onClick={() => authClient.signOut()}>
            Sign out
          </button>
          {me.role !== "readonly" && (
            <button className="primary" onClick={() => setEditing({ mode: "new" })}>
              + New licence
            </button>
          )}
        </div>
      </header>

      <section className="stats">
        <Stat label="Active" value={counts.active} />
        <Stat label="Expiring within 2 months" value={counts.expiring} tone="warn" />
        <Stat label="Expired" value={counts.expired} tone="bad" />
        <Stat label="Upcoming" value={counts.upcoming} />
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
          onClose={() => setEditing(null)}
        />
      )}
      {showSettings && <SettingsDialog onClose={() => setShowSettings(false)} />}
      {showUsers && <UsersDialog onClose={() => setShowUsers(false)} />}
      {showAccount && <AccountDialog onClose={() => setShowAccount(false)} />}
    </div>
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
