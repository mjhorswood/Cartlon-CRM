import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/** How often the rental is charged. */
export const rentalFrequency = v.union(
  v.literal("weekly"),
  v.literal("monthly"),
  v.literal("quarterly"),
  v.literal("annually"),
);

/** admin: everything incl. users & settings; staff: licences & checklists; readonly: view only. */
export const role = v.union(v.literal("admin"), v.literal("staff"), v.literal("readonly"));

export default defineSchema({
  /** Staff who may use the CRM. userId is the Better Auth user id. */
  members: defineTable({
    userId: v.string(),
    email: v.string(),
    name: v.string(),
    role,
  })
    .index("by_user", ["userId"])
    .index("by_email", ["email"]),

  /** Single-use invite links. Only the SHA-256 hash of the token is stored. */
  invites: defineTable({
    email: v.string(),
    role,
    tokenHash: v.string(),
    expiresAt: v.number(),
    createdBy: v.string(),
    usedAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_email", ["email"]),

  /** Who did what, when. Written by writeAudit() in audit.ts only. */
  auditLog: defineTable({
    actorUserId: v.optional(v.string()),
    actorEmail: v.string(),
    action: v.string(),
    resourceType: v.string(),
    resourceId: v.optional(v.string()),
    summary: v.optional(v.string()),
    metadata: v.optional(v.record(v.string(), v.union(v.string(), v.number(), v.boolean(), v.null()))),
  }).index("by_resource", ["resourceType", "resourceId"]),

  /**
   * A building / site that Carlton Enterprises manages.
   */
  sites: defineTable({
    name: v.string(),
    /** Short code used by staff, e.g. "AH", "CH", "DH", "SMH". */
    code: v.optional(v.string()),
    address: v.optional(v.string()),
    /** Name used in the agreement title, e.g. "Austen House Business Centre". */
    centreName: v.optional(v.string()),
    /** Land Registry title number, quoted in the agreement's "Building" definition. */
    landRegistryTitle: v.optional(v.string()),
    /** Site has car parking: adds the parking & permit checklist steps. */
    hasParking: v.optional(v.boolean()),
    /** Office door signs are ordered via K & S at this site. */
    doorSignsViaKS: v.optional(v.boolean()),
    /** Who manages the front door entry system (e.g. JBM International or Martin). */
    frontDoorContactName: v.optional(v.string()),
    frontDoorContactEmail: v.optional(v.string()),
  }).index("by_name", ["name"]),

  /** Organisation-wide settings (a single row). */
  settings: defineTable({
    itContactName: v.optional(v.string()),
    itContactEmail: v.optional(v.string()),
    headOfficeEmail: v.optional(v.string()),
    // Licensor details printed in every licence agreement.
    licensorName: v.optional(v.string()),
    licensorCompanyNumber: v.optional(v.string()),
    licensorRegisteredOffice: v.optional(v.string()),
    /** Clause 5.1(a): "marked for the attention of ...". */
    noticeContacts: v.optional(v.string()),
    noticeEmail: v.optional(v.string()),
    noticeFallbackEmail: v.optional(v.string()),
  }),

  /**
   * A licence: the contract between Carlton Enterprises and a client
   * company for a room in one of their sites.
   *
   * Dates are stored as ISO calendar dates ("YYYY-MM-DD") so they are not
   * shifted by time zones.
   */
  licences: defineTable({
    companyName: v.string(),
    siteId: v.id("sites"),
    floor: v.string(), // string so "Ground", "Mezzanine", "B1" all work
    room: v.string(),
    /** Rental amount in pence, to avoid floating-point rounding. */
    rentalPence: v.number(),
    rentalFrequency,
    startDate: v.string(),
    endDate: v.string(),
    /** Days before endDate at which to raise reminders, e.g. [60, 30, 7]. */
    reminderDays: v.array(v.number()),
    contactName: v.optional(v.string()),
    contactEmail: v.optional(v.string()),
    contactPhone: v.optional(v.string()),
    // Licensee details needed for the agreement ("Parties (2)").
    companyNumber: v.optional(v.string()),
    registeredOffice: v.optional(v.string()),
    /** Person signing the agreement for the licensee. */
    signatoryName: v.optional(v.string()),
    /** Licence fee is plus VAT (default true). */
    chargeVat: v.optional(v.boolean()),
    /** Deposit held, in pence (agreement: 2 months, no VAT). */
    depositPence: v.optional(v.number()),
    /** WiFi package at £35 + VAT per month. */
    wifiPackage: v.optional(v.boolean()),
    /** "Licence Fee Commencement Date"; can differ from the start date. */
    feeCommencementDate: v.optional(v.string()),
    /** Notice either side must give, in weeks (agreement clause 4.1(c): 8). */
    noticeWeeks: v.optional(v.number()),
    notes: v.optional(v.string()),
    archived: v.boolean(),
  })
    .index("by_endDate", ["archived", "endDate"])
    .index("by_site", ["siteId"])
    .index("by_company", ["companyName"]),

  /**
   * An interested party: someone enquiring about a room who hasn't agreed
   * terms yet. When they say yes it's marked "agreed" and becomes a licence
   * (licenceId); if they don't go ahead it's marked "lost".
   */
  enquiries: defineTable({
    companyName: v.string(),
    contactName: v.optional(v.string()),
    contactEmail: v.optional(v.string()),
    contactPhone: v.optional(v.string()),
    /** What they're interested in; any of these can be unknown at first. */
    siteId: v.optional(v.id("sites")),
    floor: v.optional(v.string()),
    room: v.optional(v.string()),
    /** Price quoted, in pence. */
    rentalPence: v.optional(v.number()),
    rentalFrequency: v.optional(rentalFrequency),
    desiredStartDate: v.optional(v.string()),
    /** Term they're after, in months, e.g. 12. */
    termMonths: v.optional(v.number()),
    /** How they heard about Carlton, e.g. website, referral, walk-in. */
    source: v.optional(v.string()),
    /** Next date someone should chase them. */
    followUpDate: v.optional(v.string()),
    notes: v.optional(v.string()),
    status: v.union(v.literal("open"), v.literal("agreed"), v.literal("lost")),
    /** Date it was agreed or lost (UK date). */
    closedDate: v.optional(v.string()),
    lostReason: v.optional(v.string()),
    licenceId: v.optional(v.id("licences")),
  }).index("by_status", ["status", "followUpDate"]),

  /**
   * A reminder that a licence is approaching its end date. One is created
   * per (licence, end date, offset) so renewing a licence (changing its
   * end date) produces a fresh set of reminders.
   */
  reminders: defineTable({
    licenceId: v.id("licences"),
    endDate: v.string(),
    daysBefore: v.number(),
    dueDate: v.string(),
    status: v.union(v.literal("open"), v.literal("acknowledged")),
    acknowledgedAt: v.optional(v.number()),
  })
    .index("by_licence", ["licenceId", "endDate", "daysBefore"])
    .index("by_status", ["status", "dueDate"]),

  /**
   * A move-in or move-out checklist for a licence. Steps come from the
   * templates in convex/lib/checklists.ts.
   */
  checklists: defineTable({
    licenceId: v.id("licences"),
    kind: v.union(v.literal("move_in"), v.literal("move_out")),
    status: v.union(v.literal("open"), v.literal("complete")),
    /** Move-out only. */
    noticeDate: v.optional(v.string()),
    vacateDate: v.optional(v.string()),
    completedAt: v.optional(v.number()),
  })
    .index("by_licence", ["licenceId", "kind"])
    .index("by_status", ["status"]),

  checklistTasks: defineTable({
    checklistId: v.id("checklists"),
    licenceId: v.id("licences"),
    stepKey: v.string(),
    order: v.number(),
    status: v.union(v.literal("todo"), v.literal("done"), v.literal("na")),
    dueDate: v.optional(v.string()),
    /** "Date issued" / date done on the paper sheet. */
    doneDate: v.optional(v.string()),
    /** "Date paid", for invoice steps. */
    paidDate: v.optional(v.string()),
    /** e.g. a support ticket number. */
    reference: v.optional(v.string()),
    notes: v.optional(v.string()),
    /** Set when the system ticked or skipped the step itself. */
    autoNote: v.optional(v.string()),
  })
    .index("by_checklist", ["checklistId", "order"])
    .index("by_status_due", ["status", "dueDate"]),
});
