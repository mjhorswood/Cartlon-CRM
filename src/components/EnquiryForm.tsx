import { useMutation, useQuery } from "convex/react";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { addDays, addMonths } from "../../convex/lib/dates";
import { formatUkDate } from "../format";
import { errorMessage } from "../lib/errors";
import { useCanEdit } from "../lib/me";
import { navigate } from "../lib/router";
import { LicenceForm, type LicencePrefill } from "./LicenceForm";

type Frequency = "weekly" | "monthly" | "quarterly" | "annually";

const empty = {
  companyName: "",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  siteId: "",
  floor: "",
  room: "",
  rental: "",
  rentalFrequency: "monthly" as Frequency,
  desiredStartDate: "",
  termMonths: "",
  source: "",
  followUpDate: "",
  notes: "",
};

export const SOURCES = ["Website", "Phone enquiry", "Email", "Walk-in", "Referral", "Existing licensee", "Agent", "Other"];

export function EnquiryForm({ enquiryId, onClose }: { enquiryId?: Id<"enquiries">; onClose: () => void }) {
  const canEdit = useCanEdit();
  const existing = useQuery(api.enquiries.get, enquiryId ? { id: enquiryId } : "skip");
  const sites = useQuery(api.sites.list);
  const create = useMutation(api.enquiries.create);
  const update = useMutation(api.enquiries.update);
  const markLost = useMutation(api.enquiries.markLost);
  const reopen = useMutation(api.enquiries.reopen);

  const [form, setForm] = useState(empty);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [agreeing, setAgreeing] = useState<LicencePrefill | null>(null);
  const [losing, setLosing] = useState(false);
  const [lostReason, setLostReason] = useState("");

  // Load once per enquiry, so live updates don't overwrite typing.
  const [loadedId, setLoadedId] = useState<string | null>(null);
  useEffect(() => {
    if (existing && loadedId !== existing._id) {
      setLoadedId(existing._id);
      setForm({
        companyName: existing.companyName,
        contactName: existing.contactName ?? "",
        contactEmail: existing.contactEmail ?? "",
        contactPhone: existing.contactPhone ?? "",
        siteId: existing.siteId ?? "",
        floor: existing.floor ?? "",
        room: existing.room ?? "",
        rental: existing.rentalPence !== undefined ? (existing.rentalPence / 100).toFixed(2) : "",
        rentalFrequency: existing.rentalFrequency ?? "monthly",
        desiredStartDate: existing.desiredStartDate ?? "",
        termMonths: existing.termMonths !== undefined ? String(existing.termMonths) : "",
        source: existing.source ?? "",
        followUpDate: existing.followUpDate ?? "",
        notes: existing.notes ?? "",
      });
    }
  }, [existing, loadedId]);

  const set = (key: keyof typeof empty) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  function payload() {
    const rental = form.rental.trim() ? Number(form.rental.replace(/[£,\s]/g, "")) : undefined;
    if (rental !== undefined && (!Number.isFinite(rental) || rental < 0)) throw new Error("Enter a valid quoted fee");
    const term = form.termMonths.trim() ? Number(form.termMonths) : undefined;
    if (term !== undefined && !Number.isInteger(term)) throw new Error("Term must be a whole number of months");
    return {
      companyName: form.companyName,
      contactName: form.contactName,
      contactEmail: form.contactEmail,
      contactPhone: form.contactPhone,
      siteId: (form.siteId || undefined) as Id<"sites"> | undefined,
      floor: form.floor,
      room: form.room,
      rentalPence: rental !== undefined ? Math.round(rental * 100) : undefined,
      rentalFrequency: rental !== undefined ? form.rentalFrequency : undefined,
      desiredStartDate: form.desiredStartDate || undefined,
      termMonths: term,
      source: form.source,
      followUpDate: form.followUpDate || undefined,
      notes: form.notes,
    };
  }

  /** Save, returning the id; null if it failed (error shown). */
  async function save(): Promise<Id<"enquiries"> | null> {
    setError(null);
    setSaving(true);
    try {
      const data = payload();
      if (enquiryId) {
        await update({ id: enquiryId, ...data });
        return enquiryId;
      }
      return await create(data);
    } catch (err) {
      setError(err instanceof Error && !("data" in err) ? err.message : errorMessage(err, "Couldn't save the enquiry"));
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (await save()) onClose();
  }

  async function onAgreed() {
    // Save first so nothing typed is lost, then open the licence form pre-filled.
    const id = await save();
    if (!id) return;
    const start = form.desiredStartDate;
    const term = Number(form.termMonths);
    const end = start && Number.isInteger(term) && term > 0 ? addDays(addMonths(start, term), -1) : "";
    setLoadedId(id);
    setAgreeing({
      companyName: form.companyName,
      contactName: form.contactName,
      contactEmail: form.contactEmail,
      contactPhone: form.contactPhone,
      siteId: form.siteId,
      floor: form.floor,
      room: form.room,
      rental: form.rental,
      rentalFrequency: form.rentalFrequency,
      startDate: start,
      feeCommencementDate: start,
      endDate: end,
      notes: form.notes,
    });
  }

  const status = existing?.status ?? "open";
  const editable = canEdit && status === "open";

  if (agreeing && (enquiryId ?? loadedId)) {
    return (
      <LicenceForm
        prefill={agreeing}
        enquiryId={(enquiryId ?? loadedId) as Id<"enquiries">}
        onClose={() => setAgreeing(null)}
        onCreated={(id) => navigate(`/?licence=${id}`)}
      />
    );
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{enquiryId ? existing?.companyName ?? "Enquiry" : "New interested party"}</h2>
          {existing && <span className={`badge ${STATUS_CLASS[status]}`}>{STATUS_TEXT[status]}</span>}
        </div>

        {status === "agreed" && existing?.licenceId && (
          <p className="info-banner ok">
            Agreed on {formatUkDate(existing.closedDate!)}.{" "}
            <button type="button" className="link" onClick={() => navigate(`/?licence=${existing.licenceId}`)}>
              Open the licence →
            </button>
          </p>
        )}
        {status === "lost" && (
          <p className="info-banner">
            Not proceeding since {formatUkDate(existing!.closedDate!)}
            {existing?.lostReason ? `: ${existing.lostReason}` : "."}
          </p>
        )}

        <form onSubmit={onSubmit}>
          <fieldset className="plain" disabled={!editable}>
            <div className="grid">
              <label className="full">
                Company or person&apos;s name
                <input required value={form.companyName} onChange={set("companyName")} />
              </label>
              <label>
                Contact name
                <input value={form.contactName} onChange={set("contactName")} />
              </label>
              <label>
                How they found us
                <input list="enquiry-sources" value={form.source} onChange={set("source")} />
                <datalist id="enquiry-sources">
                  {SOURCES.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </label>
              <label>
                Email
                <input type="email" value={form.contactEmail} onChange={set("contactEmail")} />
              </label>
              <label>
                Phone
                <input type="tel" value={form.contactPhone} onChange={set("contactPhone")} />
              </label>

              <h3 className="full">What they&apos;re interested in</h3>
              <label className="full">
                Site
                <select value={form.siteId} onChange={set("siteId")}>
                  <option value="">Not decided</option>
                  {sites?.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Floor
                <input value={form.floor} onChange={set("floor")} />
              </label>
              <label>
                Room
                <input value={form.room} onChange={set("room")} />
              </label>
              <label>
                Fee quoted (£, excl. VAT)
                <input inputMode="decimal" value={form.rental} onChange={set("rental")} />
              </label>
              <label>
                Per
                <select value={form.rentalFrequency} onChange={set("rentalFrequency")}>
                  <option value="weekly">Week</option>
                  <option value="monthly">Month</option>
                  <option value="quarterly">Quarter</option>
                  <option value="annually">Year</option>
                </select>
              </label>
              <label>
                Preferred start date
                <input type="date" value={form.desiredStartDate} onChange={set("desiredStartDate")} />
              </label>
              <label>
                Term wanted (months)
                <input inputMode="numeric" placeholder="e.g. 12" value={form.termMonths} onChange={set("termMonths")} />
              </label>

              <h3 className="full">Follow-up</h3>
              <label>
                Next follow-up
                <input type="date" value={form.followUpDate} onChange={set("followUpDate")} />
                <span className="small muted">Shows as due on the dashboard from this date.</span>
              </label>
              <label className="full">
                Notes (viewings, what was discussed…)
                <textarea rows={4} value={form.notes} onChange={set("notes")} />
              </label>
            </div>
          </fieldset>

          {error && <p className="error">{error}</p>}

          {losing && (
            <div className="lost-box">
              <label>
                Why aren&apos;t they going ahead? (optional)
                <input autoFocus placeholder="e.g. Went elsewhere, too expensive" value={lostReason} onChange={(e) => setLostReason(e.target.value)} />
              </label>
              <div className="actions">
                <span className="spacer" />
                <button type="button" onClick={() => setLosing(false)}>
                  Back
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={async () => {
                    try {
                      await markLost({ id: enquiryId!, reason: lostReason });
                      onClose();
                    } catch (err) {
                      setError(errorMessage(err));
                    }
                  }}
                >
                  Mark as not proceeding
                </button>
              </div>
            </div>
          )}

          {!losing && (
            <div className="actions">
              {editable && enquiryId && (
                <button type="button" className="ghost" onClick={() => setLosing(true)}>
                  Not proceeding
                </button>
              )}
              {canEdit && status === "lost" && enquiryId && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await reopen({ id: enquiryId });
                    } catch (err) {
                      setError(errorMessage(err));
                    }
                  }}
                >
                  Reopen
                </button>
              )}
              <span className="spacer" />
              <button type="button" onClick={onClose}>
                {editable ? "Cancel" : "Close"}
              </button>
              {editable && (
                <>
                  <button type="submit" disabled={saving}>
                    {saving ? "Saving…" : "Save"}
                  </button>
                  <button type="button" className="primary agreed" disabled={saving} onClick={onAgreed}>
                    ✓ Agreed: create licence
                  </button>
                </>
              )}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}

export const STATUS_TEXT = { open: "Interested", agreed: "Agreed", lost: "Not proceeding" } as const;
export const STATUS_CLASS = { open: "upcoming", agreed: "active", lost: "muted-badge" } as const;
