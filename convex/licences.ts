import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { requireEditor, requireMember } from "./access";
import { writeAudit } from "./audit";
import { isCompanyNumber } from "./lib/agreement";
import { fail } from "./lib/errors";
import { LIMITS, optionalEmail, optionalText, pence, requiredText } from "./lib/validation";
import { isIsoDate, licenceStatus, todayInUk } from "./lib/dates";
import { rentalFrequency } from "./schema";
import { agreementReadiness, checklistSummary, startMoveInFor } from "./checklists";

/** Default reminders: 2 months, 1 month and 1 week before the end date. */
export const DEFAULT_REMINDER_DAYS = [60, 30, 7];

const licenceFields = {
  companyName: v.string(),
  siteId: v.id("sites"),
  floor: v.string(),
  room: v.string(),
  rentalPence: v.number(),
  rentalFrequency,
  startDate: v.string(),
  endDate: v.string(),
  reminderDays: v.optional(v.array(v.number())),
  contactName: v.optional(v.string()),
  contactEmail: v.optional(v.string()),
  contactPhone: v.optional(v.string()),
  companyNumber: v.optional(v.string()),
  registeredOffice: v.optional(v.string()),
  signatoryName: v.optional(v.string()),
  chargeVat: v.optional(v.boolean()),
  depositPence: v.optional(v.number()),
  wifiPackage: v.optional(v.boolean()),
  feeCommencementDate: v.optional(v.string()),
  noticeWeeks: v.optional(v.number()),
  notes: v.optional(v.string()),
};

type LicenceInput = {
  companyName: string;
  floor: string;
  room: string;
  rentalPence: number;
  startDate: string;
  endDate: string;
  reminderDays?: number[];
  depositPence?: number;
  noticeWeeks?: number;
  companyNumber?: string;
  feeCommencementDate?: string;
};

function validate(input: LicenceInput) {
  if (!input.companyName.trim()) fail("VALIDATION", "Company name is required");
  if (!input.floor.trim()) fail("VALIDATION", "Floor is required");
  if (!input.room.trim()) fail("VALIDATION", "Room is required");
  pence(input.rentalPence, "Licence fee");
  if (!isIsoDate(input.startDate)) fail("VALIDATION", "Start date is invalid");
  if (!isIsoDate(input.endDate)) fail("VALIDATION", "End date is invalid");
  if (input.endDate < input.startDate) {
    fail("VALIDATION", "End date must be on or after the start date");
  }
  if (input.depositPence !== undefined) pence(input.depositPence, "Deposit");
  if (input.noticeWeeks !== undefined && (!Number.isInteger(input.noticeWeeks) || input.noticeWeeks < 0 || input.noticeWeeks > 104)) {
    fail("VALIDATION", "Notice period must be a whole number of weeks");
  }
  if (input.companyNumber?.trim() && !isCompanyNumber(input.companyNumber)) {
    fail("VALIDATION", "Company number should be 8 characters, e.g. 01234567 or SC123456");
  }
  if (input.feeCommencementDate && !isIsoDate(input.feeCommencementDate)) {
    fail("VALIDATION", "Fee commencement date is invalid");
  }
  const days = input.reminderDays ?? DEFAULT_REMINDER_DAYS;
  if (days.length > 10 || days.some((d) => !Number.isInteger(d) || d < 0 || d > 730)) {
    fail("VALIDATION", "Reminder days must be whole numbers between 0 and 730");
  }
}

function normalise<
  T extends LicenceInput & {
    contactName?: string;
    contactEmail?: string;
    contactPhone?: string;
    registeredOffice?: string;
    signatoryName?: string;
    notes?: string;
  },
>(
  input: T,
) {
  return {
    ...input,
    companyName: requiredText(input.companyName, "Company name", LIMITS.medium),
    floor: requiredText(input.floor, "Floor", 40),
    room: requiredText(input.room, "Room", 40),
    reminderDays: [...new Set(input.reminderDays ?? DEFAULT_REMINDER_DAYS)].sort((a, b) => b - a),
    contactName: optionalText(input.contactName, "Contact name"),
    contactEmail: optionalEmail(input.contactEmail, "Contact email"),
    contactPhone: optionalText(input.contactPhone, "Contact phone", 40),
    companyNumber: input.companyNumber?.trim().toUpperCase() || undefined,
    registeredOffice: optionalText(input.registeredOffice, "Registered office", LIMITS.medium),
    signatoryName: optionalText(input.signatoryName, "Signatory"),
    feeCommencementDate: input.feeCommencementDate || undefined,
    notes: optionalText(input.notes, "Notes", LIMITS.long),
  };
}

async function withSite(ctx: QueryCtx, licence: Doc<"licences">, today: string) {
  const site = await ctx.db.get(licence.siteId);
  return {
    ...licence,
    siteName: site?.name ?? "Unknown site",
    siteCode: site?.code,
    status: licenceStatus(licence.startDate, licence.endDate, today),
    checklists: await checklistSummary(ctx, licence._id),
  };
}

/** All licences (optionally including archived), soonest end date first. */
export const list = query({
  args: { includeArchived: v.optional(v.boolean()) },
  handler: async (ctx, { includeArchived }) => {
    await requireMember(ctx);
    const today = todayInUk();
    const current = await ctx.db
      .query("licences")
      .withIndex("by_endDate", (q) => q.eq("archived", false))
      .collect();
    const archived = includeArchived
      ? await ctx.db
          .query("licences")
          .withIndex("by_endDate", (q) => q.eq("archived", true))
          .collect()
      : [];
    return await Promise.all([...current, ...archived].map((l) => withSite(ctx, l, today)));
  },
});

export const get = query({
  args: { id: v.id("licences") },
  handler: async (ctx, { id }) => {
    await requireMember(ctx);
    const licence = await ctx.db.get(id);
    if (!licence) return null;
    return { ...(await withSite(ctx, licence, todayInUk())), readiness: await agreementReadiness(ctx, licence) };
  },
});

export const create = mutation({
  args: {
    ...licenceFields,
    startMoveIn: v.optional(v.boolean()),
    /** Set when an interested party has said yes: marks that enquiry as agreed. */
    enquiryId: v.optional(v.id("enquiries")),
  },
  handler: async (ctx, { startMoveIn, enquiryId, ...args }) => {
    const actor = await requireEditor(ctx);
    validate(args);
    if (!(await ctx.db.get(args.siteId))) fail("NOT_FOUND", "Site not found");
    const enquiry = enquiryId ? await ctx.db.get(enquiryId) : null;
    if (enquiryId && !enquiry) fail("NOT_FOUND", "Enquiry not found");
    if (enquiry && enquiry.status !== "open") fail("CONFLICT", "This enquiry has already been agreed or closed");
    const id = await ctx.db.insert("licences", { ...normalise(args), archived: false });
    // New licensees get the move-in checklist straight away.
    if (startMoveIn ?? true) {
      await startMoveInFor(ctx, id, enquiry ? "Ticked when the enquiry was marked as agreed" : undefined);
    }
    await writeAudit(ctx, { actor, action: "licence.create", resourceType: "licence", resourceId: id, summary: args.companyName });
    if (enquiry) {
      await ctx.db.patch(enquiry._id, { status: "agreed", closedDate: todayInUk(), licenceId: id });
      await writeAudit(ctx, { actor, action: "enquiry.agreed", resourceType: "enquiry", resourceId: enquiry._id, summary: args.companyName });
    }
    // Raise any reminders that are already due (e.g. a licence ending soon).
    await ctx.scheduler.runAfter(0, internal.reminders.checkLicence, { licenceId: id });
    return id;
  },
});

export const update = mutation({
  args: { id: v.id("licences"), ...licenceFields },
  handler: async (ctx, { id, ...args }) => {
    const actor = await requireEditor(ctx);
    validate(args);
    const existing = await ctx.db.get(id);
    if (!existing) fail("NOT_FOUND", "Licence not found");
    if (!(await ctx.db.get(args.siteId))) fail("NOT_FOUND", "Site not found");
    await ctx.db.patch(id, normalise(args));
    await writeAudit(ctx, { actor, action: "licence.update", resourceType: "licence", resourceId: id, summary: args.companyName });
    await ctx.scheduler.runAfter(0, internal.reminders.checkLicence, { licenceId: id });
    // Move checklist due dates / site-specific steps if the start date or site changed.
    if (existing.startDate !== args.startDate || existing.siteId !== args.siteId) {
      await ctx.scheduler.runAfter(0, internal.checklists.resync, { licenceId: id });
    }
  },
});

export const setArchived = mutation({
  args: { id: v.id("licences"), archived: v.boolean() },
  handler: async (ctx, { id, archived }) => {
    const actor = await requireEditor(ctx);
    const licence = await ctx.db.get(id);
    if (!licence) fail("NOT_FOUND");
    await ctx.db.patch(id, { archived });
    await writeAudit(ctx, {
      actor,
      action: archived ? "licence.archive" : "licence.restore",
      resourceType: "licence",
      resourceId: id,
      summary: licence.companyName,
    });
    if (archived) {
      // Close out any open reminders for an archived licence.
      const open = await ctx.db
        .query("reminders")
        .withIndex("by_licence", (q) => q.eq("licenceId", id))
        .collect();
      for (const r of open) {
        if (r.status === "open") {
          await ctx.db.patch(r._id, { status: "acknowledged", acknowledgedAt: Date.now() });
        }
      }
    } else {
      await ctx.scheduler.runAfter(0, internal.reminders.checkLicence, { licenceId: id });
    }
  },
});
