import { useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { errorMessage } from "../../lib/errors";

export function SettingsPage() {
  const settings = useQuery(api.settings.get);
  const saveSettings = useMutation(api.settings.update);
  const applyDefaults = useMutation(api.settings.applyAgreementDefaults);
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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      // Fields that were never filled in don't come back from the server at all,
      // so merge onto the blank form rather than replacing it.
      setGeneral((g) => ({
        ...g,
        ...Object.fromEntries(Object.entries(settings).map(([k, val]) => [k, val ?? ""])),
      }));
    }
  }, [settings]);

  return (
    <>
      <div className="page-head">
        <h2>Settings</h2>
      </div>
      <section className="card">
        <form
          className="grid"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            try {
              await saveSettings(general);
              setSaved(true);
            } catch (err) {
              setError(errorMessage(err));
            }
          }}
        >
          <h3 className="full first">General</h3>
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
          {error && <p className="error full">{error}</p>}
          <div className="actions full">
            {saved && <span className="small saved">✓ Saved</span>}
            <span className="spacer" />
            <button className="primary">Save settings</button>
          </div>
        </form>

      </section>
    </>
  );
}

