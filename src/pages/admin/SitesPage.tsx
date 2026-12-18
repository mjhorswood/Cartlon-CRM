import { useMutation, useQuery } from "convex/react";
import { useMemo, useState, type FormEvent } from "react";
import { api } from "../../../convex/_generated/api";
import { errorMessage } from "../../lib/errors";
import { Link, navigate } from "../../lib/router";

export function SitesPage() {
  const sites = useQuery(api.sites.list);
  const licences = useQuery(api.licences.list, { includeArchived: false });
  const addCarltonSites = useMutation(api.sites.addCarltonSites);
  const create = useMutation(api.sites.create);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c = new Map<string, { total: number; expiring: number }>();
    for (const l of licences ?? []) {
      const x = c.get(l.siteId) ?? { total: 0, expiring: 0 };
      x.total++;
      if (l.status === "expiring") x.expiring++;
      c.set(l.siteId, x);
    }
    return c;
  }, [licences]);

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const id = await create({ name });
      setName("");
      navigate(`/admin/sites/${id}`);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <div className="page-head">
        <h2>Sites</h2>
      </div>
      <section className="card">
        <p className="small muted first">
          Each site&apos;s settings decide which checklist steps apply there, who gets the front-door emails, and what
          goes into its licence agreements. Click a site to edit it.
        </p>
        {sites === undefined ? (
          <p className="muted">Loading…</p>
        ) : sites.length === 0 ? (
          <p className="muted empty">No sites yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Site</th>
                  <th>Code</th>
                  <th>Address</th>
                  <th>Parking</th>
                  <th>Front door</th>
                  <th>Licences</th>
                </tr>
              </thead>
              <tbody>
                {sites.map((s) => {
                  const c = counts.get(s._id);
                  return (
                    <tr
                      key={s._id}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest("a, button")) return;
                        navigate(`/admin/sites/${s._id}`);
                      }}
                    >
                      <td>
                        <Link to={`/admin/sites/${s._id}`} className="strong">
                          {s.name}
                        </Link>
                      </td>
                      <td>{s.code ?? <span className="muted">-</span>}</td>
                      <td className="wrap">{s.address ?? <span className="muted">Not set</span>}</td>
                      <td>{s.hasParking ? "Yes" : "No"}</td>
                      <td>{s.frontDoorContactName ?? <span className="muted">Not set</span>}</td>
                      <td>
                        {c?.total ?? 0}
                        {c?.expiring ? <span className="badge expiring"> {c.expiring} expiring</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h3 className="first">Add a site</h3>
        <form className="inline-form" onSubmit={onAdd}>
          <input required placeholder="Site name, e.g. Austen House" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="primary">Add site</button>
        </form>
        {error && <p className="error">{error}</p>}
        <p className="small muted">
          Or{" "}
          <button type="button" className="link" onClick={() => addCarltonSites()}>
            add / complete Carlton&apos;s 4 sites (AH, CH, DH, SMH)
          </button>
          . This never overwrites anything already entered.
        </p>
      </section>
    </>
  );
}
