import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { requireEditor, requireMember } from "./access";
import { writeAudit } from "./audit";
import { findChecklist } from "./checklists";
import { fail } from "./lib/errors";
import { dueReminderOffsets, todayInUk } from "./lib/dates";

/** Create any reminders that are due for one licence and don't exist yet. */
async function raiseDueReminders(ctx: MutationCtx, licence: Doc<"licences">, today: string) {
  if (licence.archived) return 0;
  // Once notice is given the move-out checklist takes over.
  if (await findChecklist(ctx, licence._id, "move_out")) return 0;
  let created = 0;
  for (const { daysBefore, dueDate } of dueReminderOffsets(licence.endDate, licence.reminderDays, today)) {
    const existing = await ctx.db
      .query("reminders")
      .withIndex("by_licence", (q) =>
        q.eq("licenceId", licence._id).eq("endDate", licence.endDate).eq("daysBefore", daysBefore),
      )
      .first();
    if (existing) continue;
    await ctx.db.insert("reminders", {
      licenceId: licence._id,
      endDate: licence.endDate,
      daysBefore,
      dueDate,
      status: "open",
    });
    created++;
  }
  return created;
}

/** Run once a day by the cron in crons.ts. */
export const checkAll = internalMutation({
  args: {},
  handler: async (ctx) => {
    const today = todayInUk();
    // Only licences that haven't ended yet can need a reminder.
    const licences = await ctx.db
      .query("licences")
      .withIndex("by_endDate", (q) => q.eq("archived", false).gte("endDate", today))
      .collect();
    let created = 0;
    for (const licence of licences) created += await raiseDueReminders(ctx, licence, today);
    return { checked: licences.length, created };
  },
});

/** Run straight after a licence is created or edited. */
export const checkLicence = internalMutation({
  args: { licenceId: v.id("licences") },
  handler: async (ctx, { licenceId }) => {
    const licence = await ctx.db.get(licenceId);
    if (!licence) return 0;
    // If the end date changed, earlier open reminders no longer apply.
    const stale = await ctx.db
      .query("reminders")
      .withIndex("by_licence", (q) => q.eq("licenceId", licenceId))
      .collect();
    for (const r of stale) {
      if (r.status === "open" && r.endDate !== licence.endDate) await ctx.db.delete(r._id);
    }
    return await raiseDueReminders(ctx, licence, todayInUk());
  },
});

/** Open reminders with their licence details, most urgent first. */
export const listOpen = query({
  args: {},
  handler: async (ctx) => {
    await requireMember(ctx);
    const open = await ctx.db
      .query("reminders")
      .withIndex("by_status", (q) => q.eq("status", "open"))
      .collect();
    const rows = await Promise.all(
      open.map(async (r) => {
        const licence = await ctx.db.get(r.licenceId);
        if (!licence) return null;
        const site = await ctx.db.get(licence.siteId);
        return {
          ...r,
          companyName: licence.companyName,
          siteName: site?.name ?? "Unknown site",
          floor: licence.floor,
          room: licence.room,
        };
      }),
    );
    return rows
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => a.endDate.localeCompare(b.endDate) || a.daysBefore - b.daysBefore);
  },
});

export const acknowledge = mutation({
  args: { id: v.id("reminders") },
  handler: async (ctx, { id }: { id: Id<"reminders"> }) => {
    const actor = await requireEditor(ctx);
    if (!(await ctx.db.get(id))) fail("NOT_FOUND");
    await ctx.db.patch(id, { status: "acknowledged", acknowledgedAt: Date.now() });
    await writeAudit(ctx, { actor, action: "reminder.dismiss", resourceType: "reminder", resourceId: id });
  },
});
