import type { ReadinessItem } from "../../convex/lib/agreement";

/** "Ready to issue?" panel: what's still needed for the licence agreement. */
export function AgreementReadiness({ readiness }: { readiness: { items: ReadinessItem[]; missing: string[] } }) {
  const { items, missing } = readiness;
  const warnings = items.filter((i) => !i.ok && i.warning);
  const outstanding = items.filter((i) => !i.ok);

  if (missing.length === 0) {
    return (
      <div className="readiness ok">
        <strong>✓ Ready to issue the licence agreement</strong>
        {warnings.map((w) => (
          <div key={w.label} className="small">⚠ {w.hint ?? w.label}</div>
        ))}
      </div>
    );
  }

  const groups = [...new Set(outstanding.map((i) => i.group))];
  return (
    <div className="readiness">
      <strong>
        {missing.length} thing{missing.length === 1 ? "" : "s"} needed before the licence agreement can be issued
      </strong>
      <div className="readiness-groups">
        {groups.map((g) => (
          <div key={g}>
            <div className="small muted">
              {g}
              {g === "Site" && " (Settings → Sites)"}
            </div>
            <ul>
              {outstanding
                .filter((i) => i.group === g)
                .map((i) => (
                  <li key={i.label} className={i.warning ? "warn" : ""}>
                    {i.warning ? "⚠" : "○"} {i.label}
                    {i.hint && <span className="muted"> · {i.hint}</span>}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
