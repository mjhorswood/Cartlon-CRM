import { useMutation, useQuery } from "convex/react";
import { errorMessage } from "../lib/errors";
import { useCanEdit } from "../lib/me";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { agreementFigures, DEFAULT_NOTICE_WEEKS } from "../../convex/lib/agreement";
import { formatMoney } from "../format";
import { AgreementReadiness } from "./AgreementReadiness";
import { LicenceChecklists } from "./LicenceChecklists";

export type LicenceTab = "details" | "move_in" | "move_out";

type Frequency = "weekly" | "monthly" | "quarterly" | "annually";

const NEW_SITE = "__new__";

const empty = {
  companyName: "",
  siteId: "",
  floor: "",
  room: "",
  rental: "",
  rentalFrequency: "monthly" as Frequency,
  startDate: "",
  endDate: "",
  reminderDays: "60, 30, 7",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  deposit: "",
  noticeWeeks: String(DEFAULT_NOTICE_WEEKS),
  companyNumber: "",
  registeredOffice: "",
  signatoryName: "",
  feeCommencementDate: "",
  chargeVat: true,
  wifiPackage: false,
  notes: "",
};

/** Starting values for a new licence, e.g. from an agreed enquiry. */
export type LicencePrefill = Partial<typeof empty>;

export function LicenceForm({
  licenceId,
  initialTab = "details",
  onClose,
  prefill,
  enquiryId,
  onCreated,
}: {
  licenceId?: Id<"licences">;
  initialTab?: LicenceTab;
  onClose: () => void;
  prefill?: LicencePrefill;
  /** Creating the licence marks this enquiry as agreed. */
  enquiryId?: Id<"enquiries">;
  onCreated?: (id: Id<"licences">) => void;
}) {
  const canEdit = useCanEdit();
  const [tab, setTab] = useState<LicenceTab>(licenceId ? initialTab : "details");
  const [startMoveIn, setStartMoveIn] = useState(true);
  const existing = useQuery(api.licences.get, licenceId ? { id: licenceId } : "skip");
  const sites = useQuery(api.sites.list);
  const createSite = useMutation(api.sites.create);
  const create = useMutation(api.licences.create);
  const update = useMutation(api.licences.update);
  const setArchived = useMutation(api.licences.setArchived);

  const [form, setForm] = useState({ ...empty, ...prefill });
  const [newSiteName, setNewSiteName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Load the saved licence into the form once, so later server updates
  // (e.g. readiness changing) don't overwrite what's being typed.
  const [loadedId, setLoadedId] = useState<string | null>(null);
  useEffect(() => {
    if (existing && loadedId !== existing._id) {
      setLoadedId(existing._id);
      setForm({
        companyName: existing.companyName,
        siteId: existing.siteId,
        floor: existing.floor,
        room: existing.room,
        rental: (existing.rentalPence / 100).toFixed(2),
        rentalFrequency: existing.rentalFrequency,
        startDate: existing.startDate,
        endDate: existing.endDate,
        reminderDays: existing.reminderDays.join(", "),
        contactName: existing.contactName ?? "",
        contactEmail: existing.contactEmail ?? "",
        contactPhone: existing.contactPhone ?? "",
        deposit: existing.depositPence !== undefined ? (existing.depositPence / 100).toFixed(2) : "",
        noticeWeeks: existing.noticeWeeks !== undefined ? String(existing.noticeWeeks) : "",
        companyNumber: existing.companyNumber ?? "",
        registeredOffice: existing.registeredOffice ?? "",
        signatoryName: existing.signatoryName ?? "",
        feeCommencementDate: existing.feeCommencementDate ?? "",
        chargeVat: existing.chargeVat ?? true,
        wifiPackage: existing.wifiPackage ?? false,
        notes: existing.notes ?? "",
      });
    }
  }, [existing, loadedId]);

  const set = (key: keyof typeof empty) => (e: { target: { value: string } }) => {
    setSaved(false);
    setForm((f) => ({ ...f, [key]: e.target.value }));
  };
  const toggle = (key: "chargeVat" | "wifiPackage") => (e: { target: { checked: boolean } }) => {
    setSaved(false);
    setForm((f) => ({ ...f, [key]: e.target.checked }));
  };

  // Live figures as they will appear in the agreement.
  const rentalPence = Math.round(Number(form.rental.replace(/[£,\s]/g, "")) * 100);
  const figures = Number.isFinite(rentalPence) && rentalPence > 0
    ? agreementFigures({ rentalPence, rentalFrequency: form.rentalFrequency, chargeVat: form.chargeVat, wifiPackage: form.wifiPackage })
    : null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const rental = Number(form.rental.replace(/[£,\s]/g, ""));
    if (!Number.isFinite(rental) || rental < 0) return setError("Enter a valid rental amount");
    const deposit = form.deposit.trim() ? Number(form.deposit.replace(/[£,\s]/g, "")) : undefined;
    if (deposit !== undefined && (!Number.isFinite(deposit) || deposit < 0)) return setError("Enter a valid deposit");
    const noticeWeeks = form.noticeWeeks.trim() ? Number(form.noticeWeeks) : undefined;
    if (noticeWeeks !== undefined && !Number.isInteger(noticeWeeks)) {
      return setError("Notice period must be a whole number of weeks");
    }
    const reminderDays = form.reminderDays
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map(Number);
    if (reminderDays.some((n) => !Number.isInteger(n))) {
      return setError("Reminders must be whole numbers of days, separated by commas");
    }

    setSaving(true);
    try {
      let siteId = form.siteId as Id<"sites">;
      if (form.siteId === NEW_SITE) siteId = await createSite({ name: newSiteName });
      if (!siteId) return setError("Choose a site");
      const payload = {
        companyName: form.companyName,
        siteId,
        floor: form.floor,
        room: form.room,
        rentalPence: Math.round(rental * 100),
        rentalFrequency: form.rentalFrequency,
        startDate: form.startDate,
        endDate: form.endDate,
        reminderDays,
        contactName: form.contactName,
        contactEmail: form.contactEmail,
        contactPhone: form.contactPhone,
        depositPence: deposit !== undefined ? Math.round(deposit * 100) : undefined,
        noticeWeeks,
        companyNumber: form.companyNumber,
        registeredOffice: form.registeredOffice,
        signatoryName: form.signatoryName,
        feeCommencementDate: form.feeCommencementDate,
        chargeVat: form.chargeVat,
        wifiPackage: form.wifiPackage,
        notes: form.notes,
      };
      if (licenceId) {
        // Stay open so the "ready to issue" panel updates.
        await update({ id: licenceId, ...payload });
        setSaved(true);
      } else {
        const id = await create({ ...payload, startMoveIn, enquiryId });
        if (onCreated) onCreated(id);
        else onClose();
      }
    } catch (err) {
      setError(errorMessage(err, "Something went wrong saving the licence"));
    } finally {
      setSaving(false);
    }
  }

  async function toggleArchive() {
    if (!existing) return;
    await setArchived({ id: existing._id, archived: !existing.archived });
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>
            {licenceId ? existing?.companyName ?? "Licence" : enquiryId ? `Agreed: new licence for ${form.companyName}` : "New licence"}
          </h2>
          {existing && (
            <span className="muted">
              {existing.siteName}, floor {existing.floor}, room {existing.room}
            </span>
          )}
        </div>
        {licenceId && (
          <nav className="tabs">
            {(
              [
                ["details", "Details"],
                ["move_in", "Move in"],
                ["move_out", "Move out"],
              ] as const
            ).map(([key, label]) => (
              <button key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </nav>
        )}
        {licenceId && tab !== "details" ? (
          <LicenceChecklists licenceId={licenceId} kind={tab} onDone={onClose} />
        ) : (
      <form onSubmit={onSubmit}>
        {existing && <AgreementReadiness readiness={existing.readiness} />}
        {enquiryId && (
          <p className="info-banner">
            Filled in from the enquiry. Check the details and complete the rest. Saving creates the licence, marks the
            enquiry as agreed and starts the move-in checklist.
          </p>
        )}
        <fieldset className="plain" disabled={!canEdit}>

        <div className="grid">
          <label className="full">
            Company name (registered name, as at Companies House)
            <input required value={form.companyName} onChange={set("companyName")} />
          </label>
          <label>
            Company number
            <input placeholder="e.g. 01234567" value={form.companyNumber} onChange={set("companyNumber")} />
          </label>
          <label>
            Signed for the licensee by
            <input value={form.signatoryName} onChange={set("signatoryName")} />
          </label>
          <label className="full">
            Registered office address
            <input value={form.registeredOffice} onChange={set("registeredOffice")} />
          </label>

          <label className="full">
            Site / building
            <select required value={form.siteId} onChange={set("siteId")}>
              <option value="" disabled>
                Choose a site…
              </option>
              {sites?.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
              <option value={NEW_SITE}>+ Add a new site…</option>
            </select>
          </label>
          {form.siteId === NEW_SITE && (
            <label className="full">
              New site name
              <input required value={newSiteName} onChange={(e) => setNewSiteName(e.target.value)} />
            </label>
          )}

          <label>
            Floor
            <input required placeholder="e.g. Ground, 1, 2" value={form.floor} onChange={set("floor")} />
          </label>
          <label>
            Room
            <input required value={form.room} onChange={set("room")} />
          </label>

          <label>
            Licence fee (£, excluding VAT)
            <input required inputMode="decimal" value={form.rental} onChange={set("rental")} />
          </label>
          <label>
            Charged
            <select value={form.rentalFrequency} onChange={set("rentalFrequency")}>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="annually">Annually</option>
            </select>
          </label>

          <div className="full figures">
            <label className="checkbox">
              <input type="checkbox" checked={form.chargeVat} onChange={toggle("chargeVat")} />
              Plus VAT at 20%
            </label>
            <label className="checkbox">
              <input type="checkbox" checked={form.wifiPackage} onChange={toggle("wifiPackage")} />
              WiFi package (£35 + VAT per month)
            </label>
            {figures && (
              <span className="small muted">
                Agreement wording: {formatMoney(figures.feeNet)} plus {formatMoney(figures.feeVat)} VAT ={" "}
                <strong>{formatMoney(figures.feeTotal)}</strong>
                {form.rentalFrequency === "monthly" ? " per month" : ` (${form.rentalFrequency})`}
                {figures.wifi && `; WiFi ${formatMoney(figures.wifi.net)} + ${formatMoney(figures.wifi.vat)} VAT = ${formatMoney(figures.wifi.total)}`}
              </span>
            )}
          </div>

          <label>
            Licence start date
            <input required type="date" value={form.startDate} onChange={set("startDate")} />
          </label>
          <label>
            End date
            <input required type="date" value={form.endDate} onChange={set("endDate")} />
          </label>
          <label>
            Licence fee commencement date
            <input type="date" value={form.feeCommencementDate} onChange={set("feeCommencementDate")} />
            {form.startDate && !form.feeCommencementDate && (
              <button
                type="button"
                className="link small"
                onClick={() => setForm((f) => ({ ...f, feeCommencementDate: f.startDate }))}
              >
                Same as start date
              </button>
            )}
          </label>

          <label className="full">
            Remind me (days before end date)
            <input value={form.reminderDays} onChange={set("reminderDays")} />
            <span className="small muted">Default 60, 30, 7 = two months, one month and one week before.</span>
          </label>

          <label>
            Contact name
            <input value={form.contactName} onChange={set("contactName")} />
          </label>
          <label>
            Contact email
            <input type="email" value={form.contactEmail} onChange={set("contactEmail")} />
          </label>
          <label>
            Contact phone
            <input type="tel" value={form.contactPhone} onChange={set("contactPhone")} />
          </label>
          <label>
            Deposit (£, no VAT)
            <input inputMode="decimal" value={form.deposit} onChange={set("deposit")} />
            {figures?.suggestedDeposit !== undefined && (
              <button
                type="button"
                className="link small"
                onClick={() => setForm((f) => ({ ...f, deposit: (figures.suggestedDeposit! / 100).toFixed(2) }))}
              >
                Use 2 months: {formatMoney(figures.suggestedDeposit)}
              </button>
            )}
          </label>
          <label>
            Notice period (weeks)
            <input inputMode="numeric" value={form.noticeWeeks} onChange={set("noticeWeeks")} />
            <span className="small muted">Standard agreement: 8 weeks (clause 4.1(c)).</span>
          </label>

          <label className="full">
            Notes
            <textarea rows={3} value={form.notes} onChange={set("notes")} />
          </label>
        </div>

        {!licenceId && (
          <label className="checkbox">
            <input type="checkbox" checked={startMoveIn} onChange={(e) => setStartMoveIn(e.target.checked)} />
            New licensee – start the move-in checklist (untick for existing licensees)
          </label>
        )}

        </fieldset>

        {error && <p className="error">{error}</p>}
        {saved && <p className="small saved">✓ Saved</p>}

        <div className="actions">
          {existing && canEdit && (
            <button type="button" className="ghost" onClick={toggleArchive}>
              {existing.archived ? "Restore" : "Archive"}
            </button>
          )}
          <span className="spacer" />
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          {canEdit && (
            <button type="submit" className="primary" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </button>
          )}
        </div>
      </form>
        )}
      </div>
    </div>
  );
}
