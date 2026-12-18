/**
 * Security tests: run the real backend functions in convex-test with the
 * Better Auth component, and check every guard (see the security brief).
 */
/// <reference types="vite/client" />
import betterAuthTest from "@convex-dev/better-auth/test";
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { beforeEach, describe, expect, it } from "vitest";
import { api, components, internal } from "./_generated/api";
import schema from "./schema";

process.env.BETTER_AUTH_SECRET = "test-secret-that-is-at-least-32-characters-long";
process.env.SITE_URL = "https://crm.example.com";

const modules = import.meta.glob("./**/*.*s");

type T = ReturnType<typeof convexTest>;
type Role = "admin" | "staff" | "readonly";

function setup() {
  const t = convexTest(schema, modules);
  betterAuthTest.register(t);
  return t;
}

/** A Better Auth user + live session (+ membership unless role is null). */
async function signedIn(t: T, email: string, role: Role | null, opts: { expired?: boolean } = {}) {
  const now = Date.now();
  const { userId, sessionId } = await t.run(async (ctx) => {
    const user = (await ctx.runMutation(components.betterAuth.adapter.create, {
      input: { model: "user", data: { name: email, email, emailVerified: true, createdAt: now, updatedAt: now } },
    })) as { _id: string };
    const session = (await ctx.runMutation(components.betterAuth.adapter.create, {
      input: {
        model: "session",
        data: {
          userId: user._id,
          token: `tok-${email}`,
          expiresAt: opts.expired ? now - 1000 : now + 3_600_000,
          createdAt: now,
          updatedAt: now,
        },
      },
    })) as { _id: string };
    if (role) await ctx.db.insert("members", { userId: user._id, email, name: email, role });
    return { userId: user._id, sessionId: session._id };
  });
  return { as: t.withIdentity({ subject: userId, sessionId }), userId, sessionId };
}

async function expectCode(promise: Promise<unknown>, code: string) {
  try {
    await promise;
  } catch (e) {
    expect(e).toBeInstanceOf(ConvexError);
    expect((e as ConvexError<{ code: string }>).data.code).toBe(code);
    return;
  }
  throw new Error(`Expected ${code}, but the call succeeded`);
}

async function makeSite(t: T) {
  return await t.run((ctx) => ctx.db.insert("sites", { name: "Austen House" }));
}

const licenceArgs = (siteId: string) => ({
  companyName: "Hampton Wedlake Ltd",
  siteId: siteId as never,
  floor: "1",
  room: "7",
  rentalPence: 65000,
  rentalFrequency: "monthly" as const,
  startDate: "2027-01-04",
  endDate: "2028-01-03",
});

describe("signed-out callers are refused everywhere", () => {
  let t: T;
  let siteId: string;
  let licenceId: string;
  let enquiryId: string;
  beforeEach(async () => {
    t = setup();
    siteId = await makeSite(t);
    enquiryId = await t.run((ctx) => ctx.db.insert("enquiries", { companyName: "Prospect Ltd", status: "open" }));
    licenceId = await t.run((ctx) =>
      ctx.db.insert("licences", { ...licenceArgs(siteId), siteId: siteId as never, reminderDays: [60], archived: false }),
    );
  });

  it("every public query and mutation needs a signed-in member", async () => {
    const calls: [string, () => Promise<unknown>][] = [
      ["licences.list", () => t.query(api.licences.list, {})],
      ["licences.get", () => t.query(api.licences.get, { id: licenceId as never })],
      ["licences.create", () => t.mutation(api.licences.create, licenceArgs(siteId))],
      ["licences.update", () => t.mutation(api.licences.update, { id: licenceId as never, ...licenceArgs(siteId) })],
      ["licences.setArchived", () => t.mutation(api.licences.setArchived, { id: licenceId as never, archived: true })],
      ["sites.list", () => t.query(api.sites.list, {})],
      ["sites.create", () => t.mutation(api.sites.create, { name: "X" })],
      ["sites.addCarltonSites", () => t.mutation(api.sites.addCarltonSites, {})],
      ["settings.get", () => t.query(api.settings.get, {})],
      ["settings.update", () => t.mutation(api.settings.update, {})],
      ["settings.applyAgreementDefaults", () => t.mutation(api.settings.applyAgreementDefaults, {})],
      ["reminders.listOpen", () => t.query(api.reminders.listOpen, {})],
      ["checklists.forLicence", () => t.query(api.checklists.forLicence, { licenceId: licenceId as never })],
      ["checklists.dueSoon", () => t.query(api.checklists.dueSoon, {})],
      ["checklists.startMoveIn", () => t.mutation(api.checklists.startMoveIn, { licenceId: licenceId as never })],
      ["checklists.giveNotice", () => t.mutation(api.checklists.giveNotice, { licenceId: licenceId as never, noticeDate: "2027-02-01", vacateDate: "2027-04-01" })],
      ["checklists.withdrawNotice", () => t.mutation(api.checklists.withdrawNotice, { licenceId: licenceId as never })],
      ["members.list", () => t.query(api.members.list, {})],
      ["members.createInvite", () => t.mutation(api.members.createInvite, { email: "a@b.co", role: "admin" })],
      ["audit.list", () => t.query(api.audit.list, {})],
      ["enquiries.list", () => t.query(api.enquiries.list, {})],
      ["enquiries.get", () => t.query(api.enquiries.get, { id: enquiryId as never })],
      ["enquiries.create", () => t.mutation(api.enquiries.create, { companyName: "X" })],
      ["enquiries.update", () => t.mutation(api.enquiries.update, { id: enquiryId as never, companyName: "X" })],
      ["enquiries.markLost", () => t.mutation(api.enquiries.markLost, { id: enquiryId as never })],
      ["enquiries.reopen", () => t.mutation(api.enquiries.reopen, { id: enquiryId as never })],
    ];
    for (const [name, call] of calls) {
      await expectCode(call(), "UNAUTHENTICATED").catch((e) => {
        throw new Error(`${name}: ${e.message}`);
      });
    }
  });

  it("an expired session counts as signed out", async () => {
    const { as } = await signedIn(t, "old@example.com", "admin", { expired: true });
    await expectCode(as.query(api.licences.list, {}), "UNAUTHENTICATED");
  });

  it("me reports signed out without throwing", async () => {
    expect(await t.query(api.access.me, {})).toEqual({ status: "signed_out" });
  });
});

describe("membership and roles", () => {
  it("a signed-in user without membership is refused", async () => {
    const t = setup();
    const { as } = await signedIn(t, "stranger@example.com", null);
    await expectCode(as.query(api.licences.list, {}), "UNAUTHORIZED");
    expect((await as.query(api.access.me, {})).status).toBe("no_access");
  });

  it("readonly can view but not change anything", async () => {
    const t = setup();
    const siteId = await makeSite(t);
    const { as } = await signedIn(t, "viewer@example.com", "readonly");
    expect(await as.query(api.licences.list, {})).toEqual([]);
    await expectCode(as.mutation(api.licences.create, licenceArgs(siteId)), "FORBIDDEN");
    await expectCode(as.mutation(api.sites.create, { name: "New" }), "FORBIDDEN");
  });

  it("staff can edit licences but not settings, sites or users", async () => {
    const t = setup();
    const siteId = await makeSite(t);
    const { as } = await signedIn(t, "staff@example.com", "staff");
    const id = await as.mutation(api.licences.create, licenceArgs(siteId));
    expect(id).toBeTruthy();
    await expectCode(as.mutation(api.settings.update, {}), "FORBIDDEN");
    await expectCode(as.mutation(api.sites.update, { id: siteId as never, name: "X", hasParking: false, doorSignsViaKS: false }), "FORBIDDEN");
    await expectCode(as.mutation(api.members.createInvite, { email: "x@example.com", role: "admin" }), "FORBIDDEN");
    await expectCode(as.query(api.members.list, {}), "FORBIDDEN");
    await expectCode(as.query(api.audit.list, {}), "FORBIDDEN");
  });

  it("changes are audited with who did them", async () => {
    const t = setup();
    const siteId = await makeSite(t);
    const { as } = await signedIn(t, "staff@example.com", "staff");
    await as.mutation(api.licences.create, licenceArgs(siteId));
    const log = await t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(log.find((e) => e.action === "licence.create")).toMatchObject({
      actorEmail: "staff@example.com",
      resourceType: "licence",
      summary: "Hampton Wedlake Ltd",
    });
  });

  it("input is validated on the server", async () => {
    const t = setup();
    const siteId = await makeSite(t);
    const { as } = await signedIn(t, "staff@example.com", "staff");
    await expectCode(as.mutation(api.licences.create, { ...licenceArgs(siteId), companyName: "x".repeat(301) }), "VALIDATION");
    await expectCode(as.mutation(api.licences.create, { ...licenceArgs(siteId), rentalPence: 12.5 }), "VALIDATION");
    await expectCode(as.mutation(api.licences.create, { ...licenceArgs(siteId), contactEmail: "not-an-email" }), "VALIDATION");
    await expectCode(as.mutation(api.licences.create, { ...licenceArgs(siteId), endDate: "2026-01-01" }), "VALIDATION");
  });
});

describe("invites", () => {
  const tokenOf = (url: string) => url.split("#invite=")[1];

  it("admin invites; the link works once, for that email only; only the hash is stored", async () => {
    const t = setup();
    const { as } = await signedIn(t, "admin@example.com", "admin");
    const { url } = await as.mutation(api.members.createInvite, { email: "New.Person@Example.com", role: "staff" });
    expect(url.startsWith("https://crm.example.com/#invite=")).toBe(true);
    const token = tokenOf(url);
    expect(token).toHaveLength(43);

    const stored = await t.run((ctx) => ctx.db.query("invites").collect());
    expect(JSON.stringify(stored)).not.toContain(token);

    expect(await t.query(api.members.lookupInvite, { token })).toEqual({ email: "new.person@example.com", role: "staff" });
    expect(await t.query(internal.members.checkInvite, { token, email: "someone.else@example.com" })).toBe(false);
    expect(await t.query(internal.members.checkInvite, { token, email: "NEW.person@example.com" })).toBe(true);

    await t.mutation(internal.members.acceptInvite, { token, userId: "user123", email: "new.person@example.com", name: "New Person" });
    const member = await t.run((ctx) => ctx.db.query("members").withIndex("by_user", (q) => q.eq("userId", "user123")).unique());
    expect(member?.role).toBe("staff");
    // Single use
    expect(await t.query(api.members.lookupInvite, { token })).toBeNull();
    expect(await t.query(internal.members.checkInvite, { token, email: "new.person@example.com" })).toBe(false);
  });

  it("unknown, revoked and expired invites all look the same", async () => {
    const t = setup();
    const { as } = await signedIn(t, "admin@example.com", "admin");
    const revoked = tokenOf((await as.mutation(api.members.createInvite, { email: "a@example.com", role: "staff" })).url);
    const list = await as.query(api.members.list, {});
    await as.mutation(api.members.revokeInvite, { id: list.invites[0]._id });
    const expired = tokenOf((await as.mutation(api.members.createInvite, { email: "b@example.com", role: "staff" })).url);
    await t.run(async (ctx) => {
      for (const i of await ctx.db.query("invites").collect()) {
        if (i.email === "b@example.com") await ctx.db.patch(i._id, { expiresAt: Date.now() - 1 });
      }
    });
    for (const token of [revoked, expired, "x".repeat(43), "short"]) {
      expect(await t.query(api.members.lookupInvite, { token })).toBeNull();
    }
  });

  it("the command-line bootstrap invite only works before anyone has an account", async () => {
    const t = setup();
    const { url } = await t.mutation(internal.members.bootstrapInvite, { email: "owner@example.com" });
    expect(await t.query(api.members.lookupInvite, { token: tokenOf(url) })).toEqual({ email: "owner@example.com", role: "admin" });
    await signedIn(t, "admin@example.com", "admin");
    await expectCode(t.mutation(internal.members.bootstrapInvite, { email: "attacker@example.com" }), "FORBIDDEN");
  });

  it("deploy.sh's admin-key-only helpers work without a signed-in user and never overwrite", async () => {
    const t = setup();
    expect(await t.query(internal.members.hasMembers, {})).toBe(false);
    expect(await t.mutation(internal.sites.seed, {})).toEqual({ changed: true });
    expect(await t.mutation(internal.settings.seed, {})).toEqual({ changed: true });
    expect(await t.mutation(internal.sites.seed, {})).toEqual({ changed: false });
    expect(await t.mutation(internal.settings.seed, {})).toEqual({ changed: false });
    const admin = await signedIn(t, "admin@example.com", "admin");
    expect(await t.query(internal.members.hasMembers, {})).toBe(true);
    expect((await admin.as.query(api.sites.list, {})).map((s) => s.name).sort()).toEqual([
      "Austen House", "Chiltern House", "Dorney House", "St Martin's House",
    ]);
    const settings = await admin.as.query(api.settings.get, {});
    expect(settings.licensorName).toBe("Carlton Enterprises Limited");
  });
});

describe("removing people and roles", () => {
  it("removing a member signs them out immediately", async () => {
    const t = setup();
    const admin = await signedIn(t, "admin@example.com", "admin");
    const staff = await signedIn(t, "staff@example.com", "staff");
    const { members } = await admin.as.query(api.members.list, {});
    const staffMember = members.find((m) => m.email === "staff@example.com")!;
    await admin.as.mutation(api.members.remove, { id: staffMember._id });
    await expectCode(staff.as.query(api.licences.list, {}), "UNAUTHENTICATED");
  });

  it("can't remove yourself or leave no admins", async () => {
    const t = setup();
    const admin = await signedIn(t, "admin@example.com", "admin");
    const { members } = await admin.as.query(api.members.list, {});
    const me = members.find((m) => m.isMe)!;
    await expectCode(admin.as.mutation(api.members.remove, { id: me._id }), "CONFLICT");
    await expectCode(admin.as.mutation(api.members.setRole, { id: me._id, role: "staff" }), "CONFLICT");
  });

  it("role changes take effect at once and are audited", async () => {
    const t = setup();
    const siteId = await makeSite(t);
    const admin = await signedIn(t, "admin@example.com", "admin");
    const staff = await signedIn(t, "staff@example.com", "staff");
    const { members } = await admin.as.query(api.members.list, {});
    await admin.as.mutation(api.members.setRole, { id: members.find((m) => m.email === "staff@example.com")!._id, role: "readonly" });
    await expectCode(staff.as.mutation(api.licences.create, licenceArgs(siteId)), "FORBIDDEN");
    const log = await admin.as.query(api.audit.list, {});
    expect(log.some((e) => e.action === "member.role_change" && e.actorEmail === "admin@example.com")).toBe(true);
  });
});

describe("interested parties", () => {
  it("an enquiry can be added with just a name, then agreed: that creates the licence and starts move-in", async () => {
    const t = setup();
    const siteId = await makeSite(t);
    const staff = await signedIn(t, "staff@example.com", "staff");
    const id = await staff.as.mutation(api.enquiries.create, { companyName: "Prospect Ltd", followUpDate: "2027-01-10" });
    expect((await staff.as.query(api.enquiries.list, {})).map((e) => e.companyName)).toEqual(["Prospect Ltd"]);

    const licenceId = await staff.as.mutation(api.licences.create, { ...licenceArgs(siteId), companyName: "Prospect Ltd", enquiryId: id });
    const enquiry = await staff.as.query(api.enquiries.get, { id });
    expect(enquiry).toMatchObject({ status: "agreed", licenceId });
    expect(await staff.as.query(api.enquiries.list, {})).toEqual([]);
    expect((await staff.as.query(api.enquiries.list, { status: "agreed" })).length).toBe(1);

    const lists = await staff.as.query(api.checklists.forLicence, { licenceId });
    const agree = lists.move_in!.tasks.find((x: { stepKey: string }) => x.stepKey === "agree_terms")!;
    expect(agree).toMatchObject({ status: "done", autoNote: "Ticked when the enquiry was marked as agreed" });

    // Can't be agreed twice
    await expectCode(
      staff.as.mutation(api.licences.create, { ...licenceArgs(siteId), enquiryId: id }),
      "CONFLICT",
    );
    const audit = await t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(["enquiry.create", "enquiry.agreed", "licence.create"]));
  });

  it("not proceeding, then reopened", async () => {
    const t = setup();
    const staff = await signedIn(t, "staff@example.com", "staff");
    const id = await staff.as.mutation(api.enquiries.create, { companyName: "Maybe Ltd" });
    await staff.as.mutation(api.enquiries.markLost, { id, reason: "Went elsewhere" });
    expect(await staff.as.query(api.enquiries.get, { id })).toMatchObject({ status: "lost", lostReason: "Went elsewhere" });
    await expectCode(staff.as.mutation(api.enquiries.markLost, { id }), "CONFLICT");
    await staff.as.mutation(api.enquiries.reopen, { id });
    const e = await staff.as.query(api.enquiries.get, { id });
    expect(e?.status).toBe("open");
    expect(e?.lostReason).toBeUndefined();
  });

  it("read-only users can see enquiries but not change them; input is validated", async () => {
    const t = setup();
    const staff = await signedIn(t, "staff@example.com", "staff");
    const viewer = await signedIn(t, "viewer@example.com", "readonly");
    const id = await staff.as.mutation(api.enquiries.create, { companyName: "Prospect Ltd" });
    expect((await viewer.as.query(api.enquiries.list, {})).length).toBe(1);
    await expectCode(viewer.as.mutation(api.enquiries.create, { companyName: "X" }), "FORBIDDEN");
    await expectCode(viewer.as.mutation(api.enquiries.markLost, { id }), "FORBIDDEN");
    await expectCode(staff.as.mutation(api.enquiries.create, { companyName: "  " }), "VALIDATION");
    await expectCode(staff.as.mutation(api.enquiries.create, { companyName: "X", followUpDate: "31/12/2026" }), "VALIDATION");
    await expectCode(staff.as.mutation(api.enquiries.create, { companyName: "X", contactEmail: "not-an-email" }), "VALIDATION");
  });
});
