import { useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const sites = useQuery(api.sites.list);
  const settings = useQuery(api.settings.get);
  const saveSettings = useMutation(api.settings.update);
  const [general, setGeneral] = useState({ itContactName: "", itContactEmail: "", headOfficeEmail: "" });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (settings) {
      setGeneral({
        itContactName: settings.itContactName ?? "",
        itContactEmail: settings.itContactEmail ?? "",
        headOfficeEmail: settings.headOfficeEmail ?? "",
      });
    }
  }, [settings]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <h2>Settings</h2>
        <h3>General</h3>
        <form
          className="grid"
          onSubmit={async (e) => {
            e.preventDefault();
            await saveSettings(general);
            setSaved(true);
          }}
        >
          <label>
            IT contact name
            <input placeholder="e.g. Martin" value={general.itContactName} onChange={(e) => setGeneral({ ...general, itContactName: e.target.value })} />
          </label>
          <label>
            IT contact email (WiFi set-up / cancel)
            <input type="email" value={general.itContactEmail} onChange={(e) => setGeneral({ ...general, itContactEmail: e.target.value })} />
          </label>
          <label>
            Head Office email
            <input type="email" value={general.headOfficeEmail} onChange={(e) => setGeneral({ ...general, headOfficeEmail: e.target.value })} />
          </label>
          <div className="actions full">
            {saved && <span className="small muted">Saved</span>}
            <span className="spacer" />
            <button className="primary">Save general settings</button>
          </div>
        </form>

        <h3>Sites</h3>
        <p className="small muted">
          These settings decide which checklist steps apply at each site and who gets the front-door emails.
        </p>
        {sites?.length === 0 && <p className="muted">No sites yet. Add one when creating a licence.</p>}
        {sites?.map((s) => <SiteRow key={s._id} site={s} />)}

        <div className="actions">
          <span className="spacer" />
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

function SiteRow({ site }: { site: Doc<"sites"> }) {
  const update = useMutation(api.sites.update);
  const [form, setForm] = useState({
    name: site.name,
    code: site.code ?? "",
    address: site.address ?? "",
    hasParking: !!site.hasParking,
    doorSignsViaKS: !!site.doorSignsViaKS,
    frontDoorContactName: site.frontDoorContactName ?? "",
    frontDoorContactEmail: site.frontDoorContactEmail ?? "",
  });
  const [saved, setSaved] = useState(false);
  const text = (k: keyof typeof form) => (e: { target: { value: string } }) => {
    setSaved(false);
    setForm({ ...form, [k]: e.target.value });
  };

  return (
    <form
      className="site-row grid"
      onSubmit={async (e) => {
        e.preventDefault();
        await update({ id: site._id, ...form });
        setSaved(true);
      }}
    >
      <label>
        Site name
        <input required value={form.name} onChange={text("name")} />
      </label>
      <label>
        Code
        <input placeholder="e.g. AH" value={form.code} onChange={text("code")} />
      </label>
      <label className="full">
        Address
        <input value={form.address} onChange={text("address")} />
      </label>
      <label>
        Front door entry managed by
        <input placeholder="e.g. JBM International" value={form.frontDoorContactName} onChange={text("frontDoorContactName")} />
      </label>
      <label>
        Front door contact email
        <input type="email" value={form.frontDoorContactEmail} onChange={text("frontDoorContactEmail")} />
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={form.hasParking} onChange={(e) => { setSaved(false); setForm({ ...form, hasParking: e.target.checked }); }} />
        Car parking & permits at this site
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={form.doorSignsViaKS} onChange={(e) => { setSaved(false); setForm({ ...form, doorSignsViaKS: e.target.checked }); }} />
        Office door signs via K &amp; S
      </label>
      <div className="actions full">
        {saved && <span className="small muted">Saved, and open checklists updated</span>}
        <span className="spacer" />
        <button>Save site</button>
      </div>
    </form>
  );
}
