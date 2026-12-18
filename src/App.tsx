import { AccountPage } from "./pages/AccountPage";
import { AdminSection } from "./pages/admin/AdminSection";
import { DashboardPage } from "./pages/DashboardPage";
import { InterestedPage } from "./pages/InterestedPage";
import { NotFound } from "./pages/NotFound";
import { authClient } from "./lib/auth-client";
import { useMe } from "./lib/me";
import { Link, usePath } from "./lib/router";

export default function App() {
  const me = useMe();
  const path = usePath();

  let page;
  if (path === "/") page = <DashboardPage />;
  else if (path === "/interested") page = <InterestedPage />;
  else if (path === "/account") page = <AccountPage />;
  else if (path === "/admin" || path.startsWith("/admin/")) page = <AdminSection />;
  else page = <NotFound />;

  return (
    <div className="app">
      <header className="header">
        <Link to="/" className="brand">
          <h1>Carlton Enterprises</h1>
          <p className="muted">Licence management</p>
        </Link>
        <nav className="main-nav">
          <Link to="/" exact activeClassName="active">
            Licences
          </Link>
          <Link to="/interested" activeClassName="active">
            Interested
          </Link>
          {me.role === "admin" && (
            <Link to="/admin" activeClassName="active">
              Admin
            </Link>
          )}
        </nav>
        <div className="header-actions">
          <Link to="/account" activeClassName="active" className="nav-user" title={me.email}>
            {me.name}
          </Link>
          <button className="ghost" onClick={() => authClient.signOut()}>
            Sign out
          </button>
        </div>
      </header>
      <main className="page">{page}</main>
    </div>
  );
}
