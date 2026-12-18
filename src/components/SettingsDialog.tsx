import { useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const sites = useQuery(api.sites.list);
  const settings = useQuery(api.settings.get);
  const saveSettings = useMutation(api.settings.update);
  const applyDefaults = useMutation(api.settings.applyAgreementDefaults);
  const addCarltonSites = useMutation(api.sites.addCarltonSites);
  const [general, setGeneral] = useState({
    itContactName: "",
    itContactEmail: "",
    headOfficeEmail: "",
    licensorName: "",
    licensorCompanyNumber: "",
    licensorRegisteredOffice: "",
    noticeContacts: "",
    noticeEmail: "",
    noticeFallbackEmail: "",
  });
  const field = (k: keyof typeof general) => ({
    value: general[k],
    onChange: (e: { target: { value: string } }) => {
      setSaved(false);
      setGeneral({ ...general, [k]: e.target.value });
    },
  });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (settings) {
      setGeneral(
        Object.fromEntries(Object.entries(settings).map(([k, val]) => [k, val ?? ""])) as typeof general,
      );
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
            <input placeholder="e.g. Martin" {...field("itContactName")} />
          </label>
          <label>
            IT contact email (WiFi set-up / cancel)
            <input type="email" {...field("itContactEmail")} />
          </label>
          <label>
            Head Office email
            <input type="email" {...field("headOfficeEmail")} />
          </label>

          <h3 className="full">Licensor details (printed in every licence agreement)</h3>
          <label>
            Licensor company name
            <input {...field("licensorName")} />
          </label>
          <label>
            Licensor company number
            <input {...field("licensorCompanyNumber")} />
          </label>
          <label className="full">
            Licensor registered office
            <input {...field("licensorRegisteredOffice")} />
          </label>
          <label className="full">
            Notices marked for the attention of (clause 5.1)
            <input {...field("noticeContacts")} />
          </label>
          <label>
            Notices email
            <input type="email" {...field("noticeEmail")} />
          </label>
          <label>
            Backup email if no reply in 24 hours
            <input type="email" {...field("noticeFallbackEmail")} />
          </label>
          <div className="full">
            <button type="button" className="link small" onClick={() => applyDefaults()}>
              Fill blanks from the standard agreement
            </button>
          </div>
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
        <button type="button" onClick={() => addCarltonSites()}>
          Add / complete Carlton&apos;s 4 sites (AH, CH, DH, SMH)
        </button>
        {sites?.map((s) => <SiteRow key={JSON.stringify(s)} site={s} />)}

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
    centreName: site.centreName ?? "",
    landRegistryTitle: site.landRegistryTitle ?? "",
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
      <div className="actions full">
        {saved && <span className="small muted">Saved, and open checklists updated</span>}
        <span className="spacer" />
        <button>Save site</button>
      </div>
    </form>
  );
}
