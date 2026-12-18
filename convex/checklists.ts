import { v } from "convex/values";
import { internal } from "./_generated/api";
import { requireEditor, requireMember } from "./access";
import { writeAudit } from "./audit";
import { fail } from "./lib/errors";
import { optionalText, LIMITS } from "./lib/validation";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import {
  blockers,
  isComplete,
  planChecklist,
  templateStep,
  type Anchors,
  type ChecklistKind,
  type SiteConfig,
} from "./lib/checklists";
import { addDays, formatUkDate, isIsoDate, todayInUk } from "./lib/dates";
import { earliestLeavingDate, issueReadiness, missingForIssue } from "./lib/agreement";

/** What's still needed before the licence agreement can be issued. */
export async function agreementReadiness(ctx: QueryCtx, licence: Doc<"licences">) {
  const site = await ctx.db.get(licence.siteId);
  const settings = (await ctx.db.query("settings").first()) ?? {};
  const items = issueReadiness(licence, site, settings);
  return { items, missing: missingForIssue(items) };
}

/** Step 2 "Issue licence" also waits for the agreement details to be complete. */
async function extraBlockers(ctx: QueryCtx, licence: Doc<"licences"> | null, stepKey: string) {
  if (stepKey !== "issue_licence" || !licence) return [];
  const { missing } = await agreementReadiness(ctx, licence);
  return missing.length ? [`Agreement details: ${missing.join(", ")}`] : [];
}

const NOT_APPLICABLE_NOTE = "Not needed at this site (see site settings)";

async function siteConfig(ctx: QueryCtx, siteId: Id<"sites">): Promise<SiteConfig> {
  return (await ctx.db.get(siteId)) ?? {};
}

async function tasksOf(ctx: QueryCtx, checklistId: Id<"checklists">) {
  return await ctx.db
    .query("checklistTasks")
    .withIndex("by_checklist", (q) => q.eq("checklistId", checklistId))
    .collect();
}

export async function findChecklist(ctx: QueryCtx, licenceId: Id<"licences">, kind: ChecklistKind) {
  return await ctx.db
    .query("checklists")
    .withIndex("by_licence", (q) => q.eq("licenceId", licenceId).eq("kind", kind))
    .first();
}

function anchorsFor(licence: Doc<"licences">, checklist: Pick<Doc<"checklists">, "noticeDate" | "vacateDate">): Anchors {
  return { moveIn: licence.startDate, notice: checklist.noticeDate, vacate: checklist.vacateDate };
}

async function createChecklist(
  ctx: MutationCtx,
  licence: Doc<"licences">,
  kind: ChecklistKind,
  extra: { noticeDate?: string; vacateDate?: string } = {},
) {
  const checklistId = await ctx.db.insert("checklists", {
    licenceId: licence._id,
    kind,
    status: "open",
    ...extra,
  });
  const site = await siteConfig(ctx, licence.siteId);
  for (const t of planChecklist(kind, site, anchorsFor(licence, extra))) {
    await ctx.db.insert("checklistTasks", {
      checklistId,
      licenceId: licence._id,
      stepKey: t.stepKey,
      order: t.order,
      dueDate: t.dueDate,
      status: t.applicable ? "todo" : "na",
      autoNote: t.applicable ? undefined : NOT_APPLICABLE_NOTE,
    });
  }
  return checklistId;
}

async function setTask(
  ctx: MutationCtx,
  checklistId: Id<"checklists">,
  stepKey: string,
  patch: Partial<Doc<"checklistTasks">>,
) {
  const task = (await tasksOf(ctx, checklistId)).find((t) => t.stepKey === stepKey);
  if (task) await ctx.db.patch(task._id, patch);
}

/** Called when a new licence is added with "start move-in checklist" ticked. */
export async function startMoveInFor(ctx: MutationCtx, licenceId: Id<"licences">, agreedNote?: string) {
  const licence = await ctx.db.get(licenceId);
  if (!licence) fail("NOT_FOUND", "Licence not found");
  if (await findChecklist(ctx, licenceId, "move_in")) fail("CONFLICT", "This licence already has a move-in checklist");
  const id = await createChecklist(ctx, licence, "move_in");
  // A licence is only added once terms are agreed, so tick step 1.
  await setTask(ctx, id, "agree_terms", {
    status: "done",
    doneDate: todayInUk(),
    autoNote: agreedNote ?? "Ticked automatically when the licence was added",
  });
  return id;
}

/** For licences added without one (e.g. existing licensees). */
export const startMoveIn = mutation({
  args: { licenceId: v.id("licences") },
  handler: async (ctx, { licenceId }) => {
    const actor = await requireEditor(ctx);
    const id = await startMoveInFor(ctx, licenceId);
    await writeAudit(ctx, { actor, action: "checklist.start", resourceType: "checklist", resourceId: id, summary: "Move-in" });
    return id;
  },
});

/** The licensee has given notice: start the move-out checklist. */
export const giveNotice = mutation({
  args: { licenceId: v.id("licences"), noticeDate: v.string(), vacateDate: v.string() },
  handler: async (ctx, { licenceId, noticeDate, vacateDate }) => {
    const actor = await requireEditor(ctx);
    if (!isIsoDate(noticeDate) || !isIsoDate(vacateDate)) fail("VALIDATION", "Enter valid dates");
    if (vacateDate < noticeDate) fail("VALIDATION", "The leaving date must be after the notice date");
    const licence = await ctx.db.get(licenceId);
    if (!licence) fail("NOT_FOUND", "Licence not found");
    if (await findChecklist(ctx, licenceId, "move_out")) {
      fail("CONFLICT", "Notice has already been recorded for this licence");
    }
    const id = await createChecklist(ctx, licence, "move_out", { noticeDate, vacateDate });

    // Check the notice against the licence terms and leave a note on step 19.
    let warning: string | undefined;
    if (licence.noticeWeeks) {
      const earliest = earliestLeavingDate(noticeDate, licence.noticeWeeks, licence.endDate);
      warning =
        vacateDate < earliest
          ? `Short notice: with ${licence.noticeWeeks} weeks' notice and a term ending ${formatUkDate(licence.endDate)}, the earliest leaving date is ${formatUkDate(earliest)}.`
          : undefined;
      await setTask(ctx, id, "notice_check", {
        autoNote: warning ?? `Notice OK (${licence.noticeWeeks} weeks; earliest leaving date ${formatUkDate(earliest)}).`,
      });
    }

    // Expiry reminders no longer apply once the licensee is leaving.
    const reminders = await ctx.db
      .query("reminders")
      .withIndex("by_licence", (q) => q.eq("licenceId", licenceId))
      .collect();
    for (const r of reminders) {
      if (r.status === "open") await ctx.db.patch(r._id, { status: "acknowledged", acknowledgedAt: Date.now() });
    }
    await writeAudit(ctx, {
      actor,
      action: "notice.give",
      resourceType: "licence",
      resourceId: licenceId,
      summary: `${licence.companyName}: leaving ${vacateDate}`,
    });
    return { checklistId: id, warning };
  },
});

/** The licensee has decided to stay (step 20): remove the move-out checklist. */
export const withdrawNotice = mutation({
  args: { licenceId: v.id("licences") },
  handler: async (ctx, { licenceId }) => {
    const actor = await requireEditor(ctx);
    const checklist = await findChecklist(ctx, licenceId, "move_out");
    if (!checklist) return;
    if (checklist.status === "complete") fail("CONFLICT", "The licensee has already moved out");
    for (const t of await tasksOf(ctx, checklist._id)) await ctx.db.delete(t._id);
    await ctx.db.delete(checklist._id);
    await ctx.scheduler.runAfter(0, internal.reminders.checkLicence, { licenceId });
    await writeAudit(ctx, { actor, action: "notice.withdraw", resourceType: "licence", resourceId: licenceId });
  },
});

export const updateTask = mutation({
  args: {
    taskId: v.id("checklistTasks"),
    status: v.optional(v.union(v.literal("todo"), v.literal("done"), v.literal("na"))),
    doneDate: v.optional(v.string()),
    paidDate: v.optional(v.string()),
    reference: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, { taskId, status, ...fields }) => {
    const actor = await requireEditor(ctx);
    fields.reference = fields.reference === undefined ? undefined : (optionalText(fields.reference, "Reference", 60) ?? "");
    fields.notes = fields.notes === undefined ? undefined : (optionalText(fields.notes, "Notes", LIMITS.long) ?? "");
    const task = await ctx.db.get(taskId);
    if (!task) fail("NOT_FOUND", "Task not found");
    const checklist = (await ctx.db.get(task.checklistId))!;
    const step = templateStep(checklist.kind, task.stepKey);
    for (const d of [fields.doneDate, fields.paidDate]) {
      if (d && !isIsoDate(d)) fail("VALIDATION", "Enter a valid date");
    }

    const patch: Partial<Doc<"checklistTasks">> = {};
    for (const [k, val] of Object.entries(fields)) {
      if (val !== undefined) (patch as Record<string, unknown>)[k] = val.trim() || undefined;
    }

    if (status && status !== task.status) {
      const all = await tasksOf(ctx, checklist._id);
      if (status === "done") {
        const waiting = [
          ...blockers(checklist.kind, task.stepKey, all),
          ...(await extraBlockers(ctx, await ctx.db.get(task.licenceId), task.stepKey)),
        ];
        if (waiting.length) fail("VALIDATION", `Finish these first: ${waiting.join("; ")}`);
        patch.doneDate = patch.doneDate ?? task.doneDate ?? todayInUk();
      }
      if (status === "na" && step?.critical) fail("VALIDATION", "This step can't be skipped");
      if (status === "todo") {
        patch.doneDate = undefined;
        patch.paidDate = undefined;
      }
      patch.status = status;
    }
    await ctx.db.patch(taskId, patch);
    await writeAudit(ctx, {
      actor,
      action: "checklist.task_update",
      resourceType: "task",
      resourceId: taskId,
      summary: `${checklist.kind} ${task.stepKey}${status ? ` → ${status}` : ""}`,
    });

    // Complete (or re-open) the checklist.
    const all = await tasksOf(ctx, checklist._id);
    const complete = isComplete(all);
    if (complete && checklist.status === "open") {
      await ctx.db.patch(checklist._id, { status: "complete", completedAt: Date.now() });
      // Once the licensee has fully moved out, archive the licence.
      if (checklist.kind === "move_out") await ctx.db.patch(task.licenceId, { archived: true });
    } else if (!complete && checklist.status === "complete") {
      await ctx.db.patch(checklist._id, { status: "open", completedAt: undefined });
    }
  },
});

/**
 * Re-plan open checklists after a licence's start date or site, or a site's
 * settings, change: move due dates and switch site-specific steps on/off.
 * Steps already done are left alone.
 */
export const resync = internalMutation({
  args: { licenceId: v.id("licences") },
  handler: async (ctx, { licenceId }) => {
    const licence = await ctx.db.get(licenceId);
    if (!licence) return;
    const site = await siteConfig(ctx, licence.siteId);
    for (const kind of ["move_in", "move_out"] as const) {
      const checklist = await findChecklist(ctx, licenceId, kind);
      if (!checklist || checklist.status !== "open") continue;
      const plan = new Map(planChecklist(kind, site, anchorsFor(licence, checklist)).map((p) => [p.stepKey, p]));
      for (const task of await tasksOf(ctx, checklist._id)) {
        const p = plan.get(task.stepKey);
        if (!p || task.status === "done") continue;
        const patch: Partial<Doc<"checklistTasks">> = {};
        if (p.dueDate !== task.dueDate) patch.dueDate = p.dueDate;
        if (!p.applicable && task.status === "todo") {
          patch.status = "na";
          patch.autoNote = NOT_APPLICABLE_NOTE;
        } else if (p.applicable && task.status === "na" && task.autoNote === NOT_APPLICABLE_NOTE) {
          patch.status = "todo";
          patch.autoNote = undefined;
        }
        if (Object.keys(patch).length) await ctx.db.patch(task._id, patch);
      }
    }
  },
});

function describe(
  kind: ChecklistKind,
  task: Doc<"checklistTasks">,
  all: Doc<"checklistTasks">[],
  today: string,
  extra: string[] = [],
) {
  const step = templateStep(kind, task.stepKey);
  return {
    ...task,
    ref: step?.ref,
    title: step?.title ?? task.stepKey,
    detail: step?.detail,
    owner: step?.owner ?? "",
    critical: !!step?.critical,
    trackPayment: !!step?.trackPayment,
    referenceLabel: step?.referenceLabel,
    action: step?.action,
    blockedBy: task.status === "todo" ? [...blockers(kind, task.stepKey, all), ...extra] : [],
    overdue: task.status === "todo" && !!task.dueDate && task.dueDate < today,
  };
}

/** Both checklists for a licence, with step details from the templates. */
export const forLicence = query({
  args: { licenceId: v.id("licences") },
  handler: async (ctx, { licenceId }) => {
    await requireMember(ctx);
    const today = todayInUk();
    const result: Record<ChecklistKind, null | (Doc<"checklists"> & { tasks: ReturnType<typeof describe>[] })> = {
      move_in: null,
      move_out: null,
    };
    const licence = await ctx.db.get(licenceId);
    for (const kind of ["move_in", "move_out"] as const) {
      const checklist = await findChecklist(ctx, licenceId, kind);
      if (!checklist) continue;
      const tasks = await tasksOf(ctx, checklist._id);
      const described = [];
      for (const t of tasks) {
        const extra = t.status === "todo" ? await extraBlockers(ctx, licence, t.stepKey) : [];
        described.push(describe(kind, t, tasks, today, extra));
      }
      result[kind] = { ...checklist, tasks: described };
    }
    return result;
  },
});

/** Open steps that are overdue or due in the next 7 days, across all licences. */
export const dueSoon = query({
  args: {},
  handler: async (ctx) => {
    await requireMember(ctx);
    const today = todayInUk();
    const horizon = addDays(today, 7);
    const tasks = await ctx.db
      .query("checklistTasks")
      .withIndex("by_status_due", (q) => q.eq("status", "todo").lte("dueDate", horizon))
      .collect();
    const rows = [];
    for (const task of tasks) {
      if (!task.dueDate) continue;
      const checklist = await ctx.db.get(task.checklistId);
      const licence = await ctx.db.get(task.licenceId);
      if (!checklist || !licence || licence.archived) continue;
      const step = templateStep(checklist.kind, task.stepKey);
      const all = await tasksOf(ctx, checklist._id);
      const site = await ctx.db.get(licence.siteId);
      rows.push({
        _id: task._id,
        licenceId: licence._id,
        kind: checklist.kind,
        title: step?.title ?? task.stepKey,
        owner: step?.owner ?? "",
        critical: !!step?.critical,
        dueDate: task.dueDate,
        overdue: task.dueDate < today,
        blocked:
          blockers(checklist.kind, task.stepKey, all).length > 0 ||
          (await extraBlockers(ctx, licence, task.stepKey)).length > 0,
        companyName: licence.companyName,
        siteName: site?.code || site?.name || "",
        room: licence.room,
      });
    }
    return rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  },
});

/** Progress of open checklists, for the licence table. */
export async function checklistSummary(ctx: QueryCtx, licenceId: Id<"licences">) {
  const out: { kind: ChecklistKind; status: "open" | "complete"; done: number; total: number; overdue: number; vacateDate?: string }[] = [];
  const today = todayInUk();
  for (const kind of ["move_in", "move_out"] as const) {
    const c = await findChecklist(ctx, licenceId, kind);
    if (!c) continue;
    const tasks = await tasksOf(ctx, c._id);
    const relevant = tasks.filter((t) => t.status !== "na");
    out.push({
      kind,
      status: c.status,
      done: relevant.filter((t) => t.status === "done").length,
      total: relevant.length,
      overdue: tasks.filter((t) => t.status === "todo" && t.dueDate && t.dueDate < today).length,
      vacateDate: c.vacateDate,
    });
  }
  return out;
}
