import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { isIsoDate, licenceStatus, todayInUk } from "./lib/dates";
import { rentalFrequency } from "./schema";
import { checklistSummary, startMoveInFor } from "./checklists";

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
  depositPence: v.optional(v.number()),
  noticeMonths: v.optional(v.number()),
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
  noticeMonths?: number;
};

function validate(input: LicenceInput) {
  if (!input.companyName.trim()) throw new ConvexError("Company name is required");
  if (!input.floor.trim()) throw new ConvexError("Floor is required");
  if (!input.room.trim()) throw new ConvexError("Room is required");
  if (!Number.isInteger(input.rentalPence) || input.rentalPence < 0) {
    throw new ConvexError("Rental must be a positive amount");
  }
  if (!isIsoDate(input.startDate)) throw new ConvexError("Start date is invalid");
  if (!isIsoDate(input.endDate)) throw new ConvexError("End date is invalid");
  if (input.endDate < input.startDate) {
    throw new ConvexError("End date must be on or after the start date");
  }
  if (input.depositPence !== undefined && (!Number.isInteger(input.depositPence) || input.depositPence < 0)) {
    throw new ConvexError("Deposit must be a positive amount");
  }
  if (input.noticeMonths !== undefined && (!Number.isInteger(input.noticeMonths) || input.noticeMonths < 0 || input.noticeMonths > 24)) {
    throw new ConvexError("Notice period must be a whole number of months");
  }
  const days = input.reminderDays ?? DEFAULT_REMINDER_DAYS;
  if (days.some((d) => !Number.isInteger(d) || d < 0 || d > 730)) {
    throw new ConvexError("Reminder days must be whole numbers between 0 and 730");
  }
}

function normalise<
  T extends LicenceInput & { contactName?: string; contactEmail?: string; contactPhone?: string; notes?: string },
>(
  input: T,
) {
  return {
    ...input,
    companyName: input.companyName.trim(),
    floor: input.floor.trim(),
    room: input.room.trim(),
    reminderDays: [...new Set(input.reminderDays ?? DEFAULT_REMINDER_DAYS)].sort((a, b) => b - a),
    contactName: input.contactName?.trim() || undefined,
    contactEmail: input.contactEmail?.trim() || undefined,
    contactPhone: input.contactPhone?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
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
    const licence = await ctx.db.get(id);
    return licence ? await withSite(ctx, licence, todayInUk()) : null;
  },
});

export const create = mutation({
  args: { ...licenceFields, startMoveIn: v.optional(v.boolean()) },
  handler: async (ctx, { startMoveIn, ...args }) => {
    validate(args);
    if (!(await ctx.db.get(args.siteId))) throw new ConvexError("Site not found");
    const id = await ctx.db.insert("licences", { ...normalise(args), archived: false });
    // New licensees get the move-in checklist straight away.
    if (startMoveIn ?? true) await startMoveInFor(ctx, id);
    // Raise any reminders that are already due (e.g. a licence ending soon).
    await ctx.scheduler.runAfter(0, internal.reminders.checkLicence, { licenceId: id });
    return id;
  },
});

export const update = mutation({
  args: { id: v.id("licences"), ...licenceFields },
  handler: async (ctx, { id, ...args }) => {
    validate(args);
    const existing = await ctx.db.get(id);
    if (!existing) throw new ConvexError("Licence not found");
    if (!(await ctx.db.get(args.siteId))) throw new ConvexError("Site not found");
    await ctx.db.patch(id, normalise(args));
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
    await ctx.db.patch(id, { archived });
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
