import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Doc } from "../../../convex/_generated/dataModel";
import { errorMessage } from "../../lib/errors";

export function SiteForm({ site }: { site: Doc<"sites"> }) {
  const update = useMutation(api.sites.update);
  const [form, setForm] = useState({
    name: site.name,
    code: site.code ?? "",
    address: site.address ?? "",
    centreName: site.centreName ?? "",
    landRegistryTitle: site.landRegistryTitle ?? "",
    hasParking: !!site.hasParking,
    doorSignsViaKS: !!site.doorSignsViaKS,
    frontDoorContactName: site.frontDoorContactName ?? "",
    frontDoorContactEmail: site.frontDoorContactEmail ?? "",
  });
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const text = (k: keyof typeof form) => (e: { target: { value: string } }) => {
    setSaved(false);
    setForm({ ...form, [k]: e.target.value });
  };

  return (
    <form
      className="grid"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try {
          await update({ id: site._id, ...form });
          setSaved(true);
        } catch (err) {
          setError(errorMessage(err));
        }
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
        Building address (as in the agreement)
        <input value={form.address} onChange={text("address")} />
      </label>
      <label>
        Business centre name
        <input placeholder="e.g. Austen House Business Centre" value={form.centreName} onChange={text("centreName")} />
      </label>
      <label>
        Land Registry title number
        <input placeholder="e.g. SY667884" value={form.landRegistryTitle} onChange={text("landRegistryTitle")} />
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
      {error && <p className="error full">{error}</p>}
      <div className="actions full">
        {saved && <span className="small saved">✓ Saved, and open checklists updated</span>}
        <span className="spacer" />
        <button className="primary">Save site</button>
      </div>
    </form>
  );
}
