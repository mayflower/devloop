import { test, expect } from "vitest";
import { nextAction } from "../../src/core/driver.js";
import { reconstructState, rollupStatus, type PrFacts } from "../../src/core/resume.js";

const facts = (over: Partial<PrFacts>): PrFacts => ({
  headBranch: "devloop/account-detail",
  merged: false,
  reviewDecision: "none",
  checks: "green",
  draft: false,
  ...over,
});

// #46 Fassung 2: jeder offene PR auf devloop/* (End-PR devloop/spec/<slug> und Impl-Branch devloop/<slug>) ist
// Phase pr-open; gemergt -> done. merge-pending und spec-merged gibt es nicht mehr; Draft/ready spielen keine Rolle.
test("impl PR (devloop/<slug>), green, changes requested -> pr-open mit Rueckkanten-Signal", () => {
  const r = reconstructState(facts({ checks: "green", reviewDecision: "changes-requested" }));
  expect(r.phase).toBe("pr-open");
  expect(r.reviewDecision).toBe("changes-requested");
  expect(r.gateVerdict).toBe("green");
  expect(r.done).toBe(false);
});

test("impl PR, green -> pr-open (nie merge-pending), Draft-Flag aendert die Phase nicht", () => {
  for (const draft of [false, true]) {
    const r = reconstructState(facts({ checks: "green", draft }));
    expect(r.phase, `draft=${draft}`).toBe("pr-open");
    expect(r.gateVerdict).toBe("green");
  }
});

test("impl PR, rote Checks -> pr-open mit gateVerdict red (der Treiber schickt es in die Rueckkante)", () => {
  const r = reconstructState(facts({ checks: "red" }));
  expect(r.phase).toBe("pr-open");
  expect(r.gateVerdict).toBe("red");
});

test("impl PR, ausstehende Checks -> pr-open", () => {
  expect(reconstructState(facts({ checks: "pending" })).phase).toBe("pr-open");
});

test("impl PR, approved -> pr-open mit merge-review/t3-merge", () => {
  const r = reconstructState(facts({ reviewDecision: "approved" }));
  expect(r.phase).toBe("pr-open");
  expect(r.humanApprovals["merge-review"]).toBe(true);
  expect(r.humanApprovals["t3-merge"]).toBe(true);
});

test("impl PR ohne Review -> keine Approvals", () => {
  const r = reconstructState(facts({ reviewDecision: "none" }));
  expect(r.humanApprovals["merge-review"]).toBeUndefined();
  expect(r.humanApprovals["t3-merge"]).toBeUndefined();
});

test("impl PR merged -> done", () => {
  const r = reconstructState(facts({ merged: true }));
  expect(r.done).toBe(true);
  expect(r.phase).not.toBe("merge-pending");
});

test("rollupStatus-unabhaengig: kein offener devloop/*-PR wird je auf eine alte Phase abgebildet", () => {
  for (const headBranch of ["devloop/x", "devloop/spec/x"])
    for (const checks of ["green", "red", "pending"] as const)
      for (const reviewDecision of ["none", "approved", "changes-requested"] as const)
        for (const draft of [false, true]) {
          const r = reconstructState(facts({ headBranch, checks, reviewDecision, draft }));
          expect(r.phase).toBe("pr-open");
        }
});

// #46 Fassung 2: devloop/spec/<slug> ist der End-PR (Spec + Tests + Code); offen = Phase pr-open.
test("[REQ-LOKAL-5] End-PR (devloop/spec/*) offen, wartet auf Review -> pr-open, keine Approval", () => {
  const r = reconstructState(facts({ headBranch: "devloop/spec/account-detail", reviewDecision: "none" }));
  expect(r.phase).toBe("pr-open");
  expect(r.humanApprovals["merge-review"]).toBeUndefined();
  expect(r.humanApprovals["t3-merge"]).toBeUndefined();
  expect(r.done).toBe(false);
});

test("[REQ-PR-4] End-PR offen, Aenderungswuensche -> pr-open + Rueckkanten-Signal", () => {
  const r = reconstructState(facts({ headBranch: "devloop/spec/x", reviewDecision: "changes-requested" }));
  expect(r.phase).toBe("pr-open");
  expect(r.reviewDecision).toBe("changes-requested");
});

test("[REQ-PR-3] End-PR offen, approved -> pr-open mit merge-review/t3-merge; der Treiber merged (DONE) fuer T2", () => {
  const r = reconstructState(facts({ headBranch: "devloop/spec/x", reviewDecision: "approved" }));
  expect(r.phase).toBe("pr-open");
  expect(r.humanApprovals["merge-review"]).toBe(true);
  expect(r.humanApprovals["t3-merge"]).toBe(true);
  const a = nextAction({
    tier: "T2",
    guardians: { ok: true, missing: [] },
    phase: r.phase,
    gateVerdict: r.gateVerdict ?? "green",
    humanApprovals: r.humanApprovals,
  });
  expect(a).toEqual({ kind: "DONE" });
});

test("[REQ-PR-3] Gegenprobe: ohne Approval haelt der Treiber aus der rekonstruierten Phase am merge-review-Stopp (T0)", () => {
  const r = reconstructState(facts({ headBranch: "devloop/spec/x", reviewDecision: "none" }));
  const a = nextAction({
    tier: "T0",
    guardians: { ok: true, missing: [] },
    phase: r.phase,
    gateVerdict: r.gateVerdict ?? "green",
    humanApprovals: r.humanApprovals,
  });
  expect(a).toEqual({ kind: "STOP_FOR_HUMAN", stop: "merge-review" });
});

test("End-PR gemergt -> done (es gibt keine Phase spec-merged mehr)", () => {
  const r = reconstructState(facts({ headBranch: "devloop/spec/x", merged: true }));
  expect(r.done).toBe(true);
  expect(r.phase).not.toBe("spec-merged");
});

test("rollupStatus maps GitHub check rollups", () => {
  expect(rollupStatus([])).toBe("pending");
  expect(rollupStatus([{ status: "IN_PROGRESS" }])).toBe("pending");
  expect(rollupStatus([{ status: "COMPLETED", conclusion: "SUCCESS" }, { status: "COMPLETED", conclusion: "SKIPPED" }])).toBe("green");
  expect(rollupStatus([{ status: "COMPLETED", conclusion: "SUCCESS" }, { status: "COMPLETED", conclusion: "FAILURE" }])).toBe("red");
});

// Typ-Wächter (REQ-BIND-4): `draft` ist Pflichtfeld. Ist es optional, ist das Literal gültig, die
// expect-error-Direktive unbenutzt und `npm run typecheck` wird rot (fehlendes draft wirkte sonst als "nicht Draft" = fail-open).
test("[REQ-BIND-4] PrFacts.draft ist Pflichtfeld (Typ-Wächter via npm run typecheck)", () => {
  // @ts-expect-error draft fehlt: muss ein Typfehler sein
  const missing: PrFacts = { headBranch: "devloop/x", merged: false, reviewDecision: "none", checks: "green" };
  expect(missing.headBranch).toBe("devloop/x");
});
