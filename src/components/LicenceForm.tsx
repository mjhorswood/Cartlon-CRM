import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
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
  noticeMonths: "",
  notes: "",
};

export function LicenceForm({
  licenceId,
  initialTab = "details",
  onClose,
}: {
  licenceId?: Id<"licences">;
  initialTab?: LicenceTab;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<LicenceTab>(licenceId ? initialTab : "details");
  const [startMoveIn, setStartMoveIn] = useState(true);
  const existing = useQuery(api.licences.get, licenceId ? { id: licenceId } : "skip");
  const sites = useQuery(api.sites.list);
  const createSite = useMutation(api.sites.create);
  const create = useMutation(api.licences.create);
  const update = useMutation(api.licences.update);
  const setArchived = useMutation(api.licences.setArchived);

  const [form, setForm] = useState(empty);
  const [newSiteName, setNewSiteName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (existing) {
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
        noticeMonths: existing.noticeMonths !== undefined ? String(existing.noticeMonths) : "",
        notes: existing.notes ?? "",
      });
    }
  }, [existing]);

  const set = (key: keyof typeof empty) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const rental = Number(form.rental.replace(/[£,\s]/g, ""));
    if (!Number.isFinite(rental) || rental < 0) return setError("Enter a valid rental amount");
    const deposit = form.deposit.trim() ? Number(form.deposit.replace(/[£,\s]/g, "")) : undefined;
    if (deposit !== undefined && (!Number.isFinite(deposit) || deposit < 0)) return setError("Enter a valid deposit");
    const noticeMonths = form.noticeMonths.trim() ? Number(form.noticeMonths) : undefined;
    if (noticeMonths !== undefined && !Number.isInteger(noticeMonths)) {
      return setError("Notice period must be a whole number of months");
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
      if (!siteId) throw new ConvexError("Choose a site");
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
        noticeMonths,
        notes: form.notes,
      };
      if (licenceId) await update({ id: licenceId, ...payload });
      else await create({ ...payload, startMoveIn });
      onClose();
    } catch (err) {
      setError(err instanceof ConvexError ? String(err.data) : "Something went wrong saving the licence");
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
          <h2>{licenceId ? existing?.companyName ?? "Licence" : "New licence"}</h2>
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

        <div className="grid">
          <label className="full">
            Company name
            <input required value={form.companyName} onChange={set("companyName")} />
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
            Rental (£)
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

          <label>
            Start date
            <input required type="date" value={form.startDate} onChange={set("startDate")} />
          </label>
          <label>
            End date
            <input required type="date" value={form.endDate} onChange={set("endDate")} />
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
            Deposit (£)
            <input inputMode="decimal" value={form.deposit} onChange={set("deposit")} />
          </label>
          <label>
            Notice period (months)
            <input inputMode="numeric" value={form.noticeMonths} onChange={set("noticeMonths")} />
            <span className="small muted">Used to check leaving dates when notice is given.</span>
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

        {error && <p className="error">{error}</p>}

        <div className="actions">
          {existing && (
            <button type="button" className="ghost" onClick={toggleArchive}>
              {existing.archived ? "Restore" : "Archive"}
            </button>
          )}
          <span className="spacer" />
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
        )}
      </div>
    </div>
  );
}
