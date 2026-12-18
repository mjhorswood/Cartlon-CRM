import { describe, expect, it } from "vitest";
import { addMonths } from "./dates";
import { blockers, isComplete, planChecklist, TEMPLATES, type TaskState } from "./checklists";

describe("addMonths", () => {
  it("clamps to month end", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2026-11-15", 3)).toBe("2027-02-15");
  });
});

describe("templates", () => {
  it("have unique keys and valid blockers", () => {
    for (const steps of Object.values(TEMPLATES)) {
      const keys = steps.map((s) => s.key);
      expect(new Set(keys).size).toBe(keys.length);
      for (const s of steps) for (const b of s.blockedBy ?? []) expect(keys).toContain(b);
    }
  });
});

describe("planChecklist", () => {
  it("dates move-in steps from the move-in date", () => {
    const plan = planChecklist("move_in", {}, { moveIn: "2027-01-10" });
    const due = Object.fromEntries(plan.map((p) => [p.stepKey, p.dueDate]));
    expect(due.wifi_setup).toBe("2026-12-31");
    expect(due.inventory).toBe("2027-01-10");
  });

  it("skips parking and door-sign steps at sites without them", () => {
    const plan = planChecklist("move_in", { hasParking: false }, { moveIn: "2027-01-10" });
    const na = plan.filter((p) => !p.applicable).map((p) => p.stepKey);
    expect(na).toEqual(["parking", "permit", "door_signs"]);
    const withParking = planChecklist("move_in", { hasParking: true, doorSignsViaKS: true }, { moveIn: "2027-01-10" });
    expect(withParking.every((p) => p.applicable)).toBe(true);
  });

  it("dates move-out steps from notice and vacate dates", () => {
    const plan = planChecklist("move_out", {}, { notice: "2026-12-18", vacate: "2027-02-28" });
    const due = Object.fromEntries(plan.map((p) => [p.stepKey, p.dueDate]));
    expect(due.notice_check).toBe("2026-12-19");
    expect(due.confirm_leaving).toBe("2027-02-14"); // 2 week diary note
    expect(due.deposit_assessment).toBe("2027-03-07"); // within 7 days of vacating
  });
});

describe("blockers", () => {
  const tasks = (overrides: Record<string, TaskState["status"]>): TaskState[] =>
    TEMPLATES.move_in.map((s) => ({ stepKey: s.key, status: overrides[s.key] ?? "todo" }));

  it("no key handover until the licence is signed", () => {
    expect(blockers("move_in", "inventory", tasks({ second_check: "done" }))).toEqual([
      "Licence returned signed",
    ]);
    expect(blockers("move_in", "inventory", tasks({ second_check: "done", licence_signed: "done" }))).toEqual([]);
  });

  it("N/A steps don't block the second check", () => {
    const all = Object.fromEntries(TEMPLATES.move_in.map((s) => [s.key, "done" as const]));
    expect(blockers("move_in", "second_check", tasks({ ...all, parking: "na", second_check: "todo" }))).toEqual([]);
  });
});

describe("isComplete", () => {
  it("is complete when nothing is left to do", () => {
    expect(isComplete([{ stepKey: "a", status: "done" }, { stepKey: "b", status: "na" }])).toBe(true);
    expect(isComplete([{ stepKey: "a", status: "todo" }])).toBe(false);
  });
});
