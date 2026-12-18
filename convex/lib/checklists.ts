/**
 * Move-in / move-out checklist templates, based on Carlton's
 * "All centres new licensee checklist in and out" sheet.
 *
 * Pure logic only (no database), so it can be unit tested and shared
 * with the frontend.
 */
import { addDays } from "./dates";

export type ChecklistKind = "move_in" | "move_out";

/** Site settings that decide which steps apply. */
export type SiteConfig = {
  hasParking?: boolean;
  doorSignsViaKS?: boolean;
  frontDoorContactName?: string;
  frontDoorContactEmail?: string;
};

/** Dates the due dates are calculated from. */
export type Anchors = {
  /** Move-in: the licence start date. */
  moveIn?: string;
  /** Move-out: the date notice was received. */
  notice?: string;
  /** Move-out: the date the room will be vacated. */
  vacate?: string;
};

/** A one-click action shown on a step, e.g. a pre-filled email. */
export type StepAction = "email_it" | "email_front_door" | "email_licensee";

export type StepTemplate = {
  key: string;
  /** Number on the paper checklist, for staff used to the sheet (none = new step). */
  ref?: number;
  title: string;
  detail?: string;
  owner: string;
  anchor: keyof Anchors;
  /** Days after (positive) or before (negative) the anchor date. */
  offsetDays: number;
  /** Steps that must be done (or N/A) before this one can be ticked. */
  blockedBy?: string[];
  /** Shown prominently; cannot be marked N/A. */
  critical?: boolean;
  /** Track a "paid" date as well as the "issued" date. */
  trackPayment?: boolean;
  /** Ask for a reference, e.g. a support ticket number. */
  referenceLabel?: string;
  /** Step only applies at some sites. */
  appliesWhen?: (site: SiteConfig) => boolean;
  action?: StepAction;
};

const MOVE_IN_PRE_CHECK = [
  "agree_terms", "issue_licence", "licence_signed", "deposit_invoice", "deposit_sheet",
  "fee_invoice", "wifi_setup", "wifi_codes", "door_phone", "door_entry", "post_labels", "parking",
];

export const TEMPLATES: Record<ChecklistKind, StepTemplate[]> = {
  move_in: [
    { key: "agree_terms", ref: 1, title: "Agree terms of licence", owner: "Office", anchor: "moveIn", offsetDays: -21 },
    { key: "issue_licence", ref: 2, title: "Issue licence", owner: "Office", anchor: "moveIn", offsetDays: -14, blockedBy: ["agree_terms"] },
    {
      key: "licence_signed", ref: 3, title: "Licence returned signed",
      detail: "No keys etc. to be handed over unless the licence is signed.",
      owner: "Office", anchor: "moveIn", offsetDays: -3, blockedBy: ["issue_licence"], critical: true,
    },
    {
      key: "deposit_invoice", ref: 4, title: "Deposit invoice issued & paper copy printed for the file",
      detail: "KIV – no VAT.", owner: "Accounts", anchor: "moveIn", offsetDays: -14, trackPayment: true,
    },
    {
      key: "deposit_sheet", ref: 5, title: "Deposits sheet updated & paper copy printed for the file",
      owner: "Accounts", anchor: "moveIn", offsetDays: -14, blockedBy: ["deposit_invoice"],
    },
    { key: "fee_invoice", ref: 6, title: "Licence fee invoice issued & paper copy printed for the file", owner: "Accounts", anchor: "moveIn", offsetDays: -14, trackPayment: true },
    {
      key: "wifi_setup", ref: 7, title: "Arrange WiFi set-up with IT (Martin)", owner: "Office",
      anchor: "moveIn", offsetDays: -10, referenceLabel: "Ticket no.", action: "email_it",
    },
    {
      key: "wifi_codes", ref: 8, title: "WiFi codes given to licensee & noted on header sheet",
      owner: "Office", anchor: "moveIn", offsetDays: -1, blockedBy: ["wifi_setup"],
    },
    {
      key: "door_phone", ref: 9, title: "Get the telephone number to add to the front door entry system",
      owner: "Office", anchor: "moveIn", offsetDays: -7, referenceLabel: "Phone no.",
    },
    {
      key: "door_entry", ref: 10, title: "Email front door entry contact to add licensee",
      detail: "JBM International (CH) or Martin (AH & DH).",
      owner: "Office", anchor: "moveIn", offsetDays: -5, blockedBy: ["door_phone"], action: "email_front_door",
    },
    { key: "post_labels", ref: 11, title: "Post & In/Out labels", owner: "Office", anchor: "moveIn", offsetDays: -3 },
    {
      key: "second_check", ref: 12, title: "Second check that all of the above is done before the licensee moves in",
      owner: "Office", anchor: "moveIn", offsetDays: -1, blockedBy: MOVE_IN_PRE_CHECK, critical: true,
    },
    {
      key: "house_rules", ref: 13, title: "Housekeeping rules, fire procedures & internet log-on instructions issued",
      owner: "Office", anchor: "moveIn", offsetDays: 0, action: "email_licensee",
    },
    {
      key: "parking", ref: 14, title: "Car parking agreed", owner: "Office", anchor: "moveIn", offsetDays: -3,
      appliesWhen: (s) => !!s.hasParking,
    },
    {
      key: "permit", ref: 15, title: "Parking permit issued & added to the permit list", owner: "Office",
      anchor: "moveIn", offsetDays: 0, blockedBy: ["parking"], appliesWhen: (s) => !!s.hasParking,
    },
    {
      key: "inventory", ref: 16, title: "Move-in inventory & key handover",
      detail: "Minimum 2 photos, furniture inventory & list of keys, signed by ALL and sent to Head Office by email or WhatsApp immediately.",
      owner: "Office", anchor: "moveIn", offsetDays: 0, blockedBy: ["licence_signed", "second_check"], critical: true,
    },
    {
      key: "door_signs", ref: 17, title: "Office door signs (via K & S)", owner: "Office", anchor: "moveIn", offsetDays: 0,
      appliesWhen: (s) => !!s.doorSignsViaKS,
    },
    { key: "email_lists", ref: 18, title: "Add email addresses to email lists", owner: "Office", anchor: "moveIn", offsetDays: 3 },
  ],
  move_out: [
    {
      key: "notice_check", ref: 19, title: "Check licence terms & notice period, and advise TAS",
      owner: "Office", anchor: "notice", offsetDays: 1,
    },
    {
      key: "confirm_leaving", ref: 20, title: "Check licensee is still leaving & offer a virtual office",
      detail: "If they are staying, use “Withdraw notice” to cancel this checklist.",
      owner: "Office", anchor: "vacate", offsetDays: -14,
    },
    {
      key: "move_out_inventory", ref: 21, title: "Move-out check of photos, furniture & keys",
      detail: "Check against the move-in inventory and reconcile to the files.",
      owner: "Office", anchor: "vacate", offsetDays: 0, critical: true,
    },
    {
      key: "deposit_assessment", ref: 22, title: "Toby to advise on room condition & fair wear and tear",
      detail: "Must happen within 7 days of the room being vacated, before the deposit is returned.",
      owner: "Toby", anchor: "vacate", offsetDays: 7, blockedBy: ["move_out_inventory"], critical: true,
    },
    {
      key: "deposit_return", title: "Return deposit (less any agreed deductions)",
      owner: "Accounts", anchor: "vacate", offsetDays: 14, blockedBy: ["deposit_assessment"], trackPayment: true,
    },
    {
      key: "door_entry_remove", ref: 23, title: "Remove name from front door entry system",
      detail: "JBM International or Martin.", owner: "Office", anchor: "vacate", offsetDays: 0, action: "email_front_door",
    },
    { key: "door_sign_new", ref: 24, title: "New front door sign", owner: "Office", anchor: "vacate", offsetDays: 7 },
    {
      key: "wifi_cancel", ref: 25, title: "Cancel WiFi with IT (Martin)", owner: "Office", anchor: "vacate", offsetDays: 0,
      referenceLabel: "Ticket no.", action: "email_it",
    },
    {
      key: "companies_house", ref: 26, title: "Registered address updated at Companies House",
      detail: "Check the licensee no longer uses our address as their registered office.",
      owner: "Office", anchor: "vacate", offsetDays: 14,
    },
    { key: "post_trays", ref: 27, title: "Remove name from post trays (with photo evidence)", owner: "Office", anchor: "vacate", offsetDays: 0 },
  ],
};

export function templateStep(kind: ChecklistKind, key: string): StepTemplate | undefined {
  return TEMPLATES[kind].find((s) => s.key === key);
}

export type PlannedTask = {
  stepKey: string;
  order: number;
  dueDate?: string;
  applicable: boolean;
};

/** Work out each step's due date and whether it applies at this site. */
export function planChecklist(kind: ChecklistKind, site: SiteConfig, anchors: Anchors): PlannedTask[] {
  return TEMPLATES[kind].map((step, order) => {
    const anchor = anchors[step.anchor];
    return {
      stepKey: step.key,
      order,
      dueDate: anchor ? addDays(anchor, step.offsetDays) : undefined,
      applicable: step.appliesWhen ? step.appliesWhen(site) : true,
    };
  });
}

export type TaskState = { stepKey: string; status: "todo" | "done" | "na" };

/** Titles of the steps still stopping `stepKey` from being completed. */
export function blockers(kind: ChecklistKind, stepKey: string, tasks: TaskState[]): string[] {
  const step = templateStep(kind, stepKey);
  if (!step?.blockedBy) return [];
  const byKey = new Map(tasks.map((t) => [t.stepKey, t]));
  return step.blockedBy
    .filter((k) => byKey.get(k)?.status === "todo")
    .map((k) => templateStep(kind, k)?.title ?? k);
}

export function isComplete(tasks: TaskState[]): boolean {
  return tasks.length > 0 && tasks.every((t) => t.status !== "todo");
}
