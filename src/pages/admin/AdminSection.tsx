import { useMe } from "../../lib/me";
import { Link, match, usePath } from "../../lib/router";
import { NotFound } from "../NotFound";
import { ActivityPage } from "./ActivityPage";
import { OverviewPage } from "./OverviewPage";
import { SettingsPage } from "./SettingsPage";
import { SitePage } from "./SitePage";
import { SitesPage } from "./SitesPage";
import { UsersPage } from "./UsersPage";

/** Admin pages. The server checks the admin role on every call as well. */
export function AdminSection() {
  const me = useMe();
  const path = usePath().replace(/\/+$/, "") || "/";

  if (me.role !== "admin") {
    return (
      <section className="card">
        <h2>Admins only</h2>
        <p className="muted">You need the admin role to see this page.</p>
        <Link to="/">Back to licences</Link>
      </section>
    );
  }

  let page;
  let site: Record<string, string> | null;
  if (path === "/admin") page = <OverviewPage />;
  else if (path === "/admin/users") page = <UsersPage />;
  else if (path === "/admin/activity") page = <ActivityPage />;
  else if (path === "/admin/sites") page = <SitesPage />;
  else if ((site = match("/admin/sites/:id", path))) page = <SitePage key={site.id} id={site.id} />;
  else if (path === "/admin/settings") page = <SettingsPage />;
  else page = <NotFound />;

  return (
    <div className="admin">
      <nav className="admin-nav" aria-label="Admin">
        <Link to="/admin" exact activeClassName="active">
          Overview
        </Link>
        <Link to="/admin/users" activeClassName="active">
          Users
        </Link>
        <Link to="/admin/sites" activeClassName="active">
          Sites
        </Link>
        <Link to="/admin/settings" activeClassName="active">
          Settings
        </Link>
        <Link to="/admin/activity" activeClassName="active">
          Activity log
        </Link>
      </nav>
      <div className="admin-main">{page}</div>
    </div>
  );
}
