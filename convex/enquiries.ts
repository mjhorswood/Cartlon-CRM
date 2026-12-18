/**
 * Interested parties: people enquiring about a room before terms are agreed.
 * "Agreed" happens in licences.create (with enquiryId), so the licence and
 * the enquiry's status change together.
 */
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { requireEditor, requireMember } from "./access";
import { writeAudit } from "./audit";
import { isIsoDate, todayInUk } from "./lib/dates";
import { fail } from "./lib/errors";
import { LIMITS, optionalEmail, optionalText, pence, requiredText } from "./lib/validation";
import { rentalFrequency } from "./schema";

const enquiryFields = {
  companyName: v.string(),
  contactName: v.optional(v.string()),
  contactEmail: v.optional(v.string()),
  contactPhone: v.optional(v.string()),
  siteId: v.optional(v.id("sites")),
  floor: v.optional(v.string()),
  room: v.optional(v.string()),
  rentalPence: v.optional(v.number()),
  rentalFrequency: v.optional(rentalFrequency),
  desiredStartDate: v.optional(v.string()),
  termMonths: v.optional(v.number()),
  source: v.optional(v.string()),
  followUpDate: v.optional(v.string()),
  notes: v.optional(v.string()),
};

type EnquiryInput = {
  companyName: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  siteId?: Doc<"enquiries">["siteId"];
  floor?: string;
  room?: string;
  rentalPence?: number;
  rentalFrequency?: Doc<"enquiries">["rentalFrequency"];
  desiredStartDate?: string;
  termMonths?: number;
  source?: string;
  followUpDate?: string;
  notes?: string;
};

function optionalDate(value: string | undefined, label: string) {
  if (!value) return undefined;
  if (!isIsoDate(value)) fail("VALIDATION", `${label} is invalid`);
  return value;
}

/** Validates and tidies the fields; the result is ready to store. */
function clean(input: EnquiryInput) {
  if (input.rentalPence !== undefined) pence(input.rentalPence, "Quoted fee");
  if (input.termMonths !== undefined && (!Number.isInteger(input.termMonths) || input.termMonths < 1 || input.termMonths > 120)) {
    fail("VALIDATION", "Term must be a whole number of months (1 to 120)");
  }
  return {
    companyName: requiredText(input.companyName, "Company or person's name", LIMITS.medium),
    contactName: optionalText(input.contactName, "Contact name"),
    contactEmail: optionalEmail(input.contactEmail, "Contact email"),
    contactPhone: optionalText(input.contactPhone, "Contact phone", 40),
    siteId: input.siteId,
    floor: optionalText(input.floor, "Floor", 40),
    room: optionalText(input.room, "Room", 40),
    rentalPence: input.rentalPence,
    rentalFrequency: input.rentalPence !== undefined ? (input.rentalFrequency ?? "monthly") : input.rentalFrequency,
    desiredStartDate: optionalDate(input.desiredStartDate, "Preferred start date"),
    termMonths: input.termMonths,
    source: optionalText(input.source, "Source"),
    followUpDate: optionalDate(input.followUpDate, "Follow-up date"),
    notes: optionalText(input.notes, "Notes", LIMITS.long),
  };
}

async function withSite(ctx: QueryCtx, e: Doc<"enquiries">, today: string) {
  const site = e.siteId ? await ctx.db.get(e.siteId) : null;
  return {
    ...e,
    siteName: site?.name,
    siteCode: site?.code,
    followUpDue: e.status === "open" && !!e.followUpDate && e.followUpDate <= today,
  };
}

/** Interested parties. Open ones by default, next follow-up first. */
export const list = query({
  args: { status: v.optional(v.union(v.literal("open"), v.literal("agreed"), v.literal("lost"))) },
  handler: async (ctx, { status }) => {
    await requireMember(ctx);
    const today = todayInUk();
    const rows = await ctx.db
      .query("enquiries")
      .withIndex("by_status", (q) => q.eq("status", status ?? "open"))
      .collect();
    if (status && status !== "open") rows.sort((a, b) => (b.closedDate ?? "").localeCompare(a.closedDate ?? ""));
    else {
      // No follow-up date goes last.
      rows.sort((a, b) => (a.followUpDate ?? "9999").localeCompare(b.followUpDate ?? "9999"));
    }
    return await Promise.all(rows.map((e) => withSite(ctx, e, today)));
  },
});

export const get = query({
  args: { id: v.id("enquiries") },
  handler: async (ctx, { id }) => {
    await requireMember(ctx);
    const e = await ctx.db.get(id);
    return e ? await withSite(ctx, e, todayInUk()) : null;
  },
});

export const create = mutation({
  args: enquiryFields,
  handler: async (ctx, args) => {
    const actor = await requireEditor(ctx);
    if (args.siteId && !(await ctx.db.get(args.siteId))) fail("NOT_FOUND", "Site not found");
    const id = await ctx.db.insert("enquiries", { ...clean(args), status: "open" });
    await writeAudit(ctx, { actor, action: "enquiry.create", resourceType: "enquiry", resourceId: id, summary: args.companyName });
    return id;
  },
});

export const update = mutation({
  args: { id: v.id("enquiries"), ...enquiryFields },
  handler: async (ctx, { id, ...args }) => {
    const actor = await requireEditor(ctx);
    if (!(await ctx.db.get(id))) fail("NOT_FOUND", "Enquiry not found");
    if (args.siteId && !(await ctx.db.get(args.siteId))) fail("NOT_FOUND", "Site not found");
    // patch: fields left blank are removed
    await ctx.db.patch(id, clean(args));
    await writeAudit(ctx, { actor, action: "enquiry.update", resourceType: "enquiry", resourceId: id, summary: args.companyName });
  },
});

/** They've decided not to go ahead. */
export const markLost = mutation({
  args: { id: v.id("enquiries"), reason: v.optional(v.string()) },
  handler: async (ctx, { id, reason }) => {
    const actor = await requireEditor(ctx);
    const e = await ctx.db.get(id);
    if (!e) fail("NOT_FOUND", "Enquiry not found");
    if (e.status !== "open") fail("CONFLICT", "Only an open enquiry can be marked as not proceeding");
    const lostReason = optionalText(reason, "Reason", LIMITS.medium);
    await ctx.db.patch(id, { status: "lost", closedDate: todayInUk(), lostReason });
    await writeAudit(ctx, { actor, action: "enquiry.lost", resourceType: "enquiry", resourceId: id, summary: [e.companyName, lostReason].filter(Boolean).join(": ") });
  },
});

/** Back to open, e.g. they've come back after saying no. */
export const reopen = mutation({
  args: { id: v.id("enquiries") },
  handler: async (ctx, { id }) => {
    const actor = await requireEditor(ctx);
    const e = await ctx.db.get(id);
    if (!e) fail("NOT_FOUND", "Enquiry not found");
    if (e.status !== "lost") fail("CONFLICT", "Only an enquiry marked as not proceeding can be reopened");
    await ctx.db.patch(id, { status: "open", closedDate: undefined, lostReason: undefined });
    await writeAudit(ctx, { actor, action: "enquiry.reopen", resourceType: "enquiry", resourceId: id, summary: e.companyName });
  },
});
