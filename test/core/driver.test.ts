import { test, expect } from "vitest";
import { nextAction, type DriverState, type Action } from "../../src/core/driver.js";
import type { LoopState, LoopParams } from "../../src/core/loop.js";

// #46 Fassung 2: lokale Kette. Phasen: init -> specified -> tests-written -> [twin-written] -> implemented
// -> gated -> critiqued -> pr-open. Aktionen OPEN_SPEC_PR / MERGE_SPEC_PR / MARK_READY entfallen,
// neu OPEN_PR und VERIFY_SEAM. Neue Felder (specCritic, testsCommit, seam) setzen wir per Cast,
// bis die Typen existieren.
type St = Omit<Partial<DriverState>, "phase" | "seam" | "specCritic" | "testsCommit"> & {
  phase: string;
  specCritic?: unknown;
  testsCommit?: string;
  seam?: unknown;
};

const okGuards = { ok: true, missing: [] as string[] };
const loop: LoopState = {
  iteration: 1,
  gateChangedNotCode: false,
  freshContextUsed: false,
  lastRound: { judged: true, progress: true, oscillation: false },
};
const loopParams: LoopParams = { maxIter: 5 };

const base = (over: Partial<St> = {}): DriverState =>
  ({
    tier: "T2",
    guardians: okGuards,
    phase: "init",
    humanApprovals: {},
    ...over,
  }) as DriverState;
const A = (a: unknown) => a as { kind: string; [k: string]: unknown };

// --- Invariant 1: guardian precondition ---------------------------------------
test("refuses the autonomous loop when guardians are missing (any phase)", () => {
  const s = base({
    tier: "T1",
    guardians: { ok: false, missing: ["mutation-ratchet"] },
    phase: "implemented",
  });
  expect(nextAction(s)).toEqual({ kind: "REFUSE_GUARDIANS", missing: ["mutation-ratchet"] });
});

test("guardian refusal has top priority even at init", () => {
  const s = base({ guardians: { ok: false, missing: ["precondition-check"] }, phase: "init" });
  expect(nextAction(s).kind).toBe("REFUSE_GUARDIANS");
});

// --- Forward chain (lokal, kein Push vor OPEN_PR) -------------------------------
test("init spawns specify", () => {
  expect(nextAction(base({ phase: "init" }))).toEqual({ kind: "SPAWN_STATION", station: "specify" });
});

test("[REQ-SPECKRIT-1] specified spawns spec-critic first (no verdict yet)", () => {
  expect(nextAction(base({ phase: "specified" }))).toEqual({ kind: "SPAWN_STATION", station: "spec-critic" });
});

test("[REQ-SPECKRIT-1] specified with a clean spec-critic verdict spawns spec-to-tests", () => {
  const s = base({ phase: "specified", specCritic: { status: "completed", round: 1, blockers: 0, openDecisions: 0 } });
  expect(nextAction(s)).toEqual({ kind: "SPAWN_STATION", station: "spec-to-tests" });
});

test("[REQ-LOKAL-1] tests-written geht direkt zu implement (kein Spec-PR)", () => {
  expect(nextAction(base({ phase: "tests-written" }))).toEqual({ kind: "SPAWN_STATION", station: "implement" });
  expect(nextAction(base({ phase: "tests-written", twinEnabled: false }))).toEqual({
    kind: "SPAWN_STATION",
    station: "implement",
  });
});

test("implemented runs the gates (lokal)", () => {
  expect(nextAction(base({ phase: "implemented" }))).toEqual({ kind: "RUN_GATES" });
});

// --- Back-edge ----------------------------------------------------------------
test("green gate proceeds to the critic", () => {
  const s = base({ phase: "gated", gateVerdict: "green" });
  expect(nextAction(s)).toEqual({ kind: "SPAWN_STATION", station: "critic" });
});

test("red gate re-generates with a defect signal", () => {
  const s = base({ phase: "gated", gateVerdict: "red", loop, loopParams });
  const a = nextAction(s);
  expect(a.kind).toBe("RE_GEN");
  if (a.kind === "RE_GEN") expect(a.feedback).toBe("defect-signal");
});

test("gate tampering escalates (reward-hacking alarm)", () => {
  const s = base({
    phase: "gated",
    gateVerdict: "red",
    loop: { ...loop, gateChangedNotCode: true },
    loopParams,
  });
  expect(nextAction(s).kind).toBe("ESCALATE");
});

// --- REQ-PR-3: nach OPEN_PR fuer JEDES Tier ein Merge-Stopp ----------------------
const prOpen = (over: Partial<St> = {}) => base({ phase: "pr-open", gateVerdict: "green", ...over });

test("[REQ-PR-3] pr-open: T3 haelt am t3-merge-Stopp, DONE nur mit Token", () => {
  expect(nextAction(prOpen({ tier: "T3" }))).toEqual({ kind: "STOP_FOR_HUMAN", stop: "t3-merge" });
  expect(nextAction(prOpen({ tier: "T3", humanApprovals: { "t3-merge": true } }))).toEqual({ kind: "DONE" });
});

test("[REQ-PR-3] pr-open: T0, T1 und T2 halten am merge-review-Stopp (kein Auto-Merge mehr)", () => {
  // Mutation 'merge-review fuer T0/T1 entfernt (Auto-Merge zurueck)' macht diesen Test rot (DONE).
  for (const tier of ["T0", "T1", "T2"] as const) {
    expect(nextAction(prOpen({ tier }))).toEqual({ kind: "STOP_FOR_HUMAN", stop: "merge-review" });
    expect(nextAction(prOpen({ tier, humanApprovals: { "merge-review": true } }))).toEqual({ kind: "DONE" });
  }
});

test("[REQ-PR-3] Gegenprobe: falsche Approval oeffnet den Stopp nicht (t3-merge bei T2, merge-review bei T3)", () => {
  expect(nextAction(prOpen({ tier: "T2", humanApprovals: { "t3-merge": true } }))).toEqual({
    kind: "STOP_FOR_HUMAN",
    stop: "merge-review",
  });
  expect(nextAction(prOpen({ tier: "T3", humanApprovals: { "merge-review": true } }))).toEqual({
    kind: "STOP_FOR_HUMAN",
    stop: "t3-merge",
  });
});

// --- REQ-PR-4: Review mit Aenderungswuenschen ist eine Rueckkante ---------------
test("[REQ-PR-4] pr-open + changes-requested -> RE_GEN (Defektsignal), jedes Tier, auch mit Approvals", () => {
  for (const tier of ["T0", "T1", "T2", "T3"] as const) {
    const a = nextAction(
      prOpen({ tier, reviewDecision: "changes-requested", humanApprovals: { "merge-review": true, "t3-merge": true }, loop, loopParams }),
    );
    expect(a.kind).toBe("RE_GEN");
    if (a.kind === "RE_GEN") expect(a.feedback).toBe("defect-signal");
  }
});

test("[REQ-PR-1] pr-open mit roten CI-Gates -> RE_GEN wie bisher, nie DONE", () => {
  for (const tier of ["T0", "T2", "T3"] as const) {
    const a = nextAction(
      prOpen({ tier, gateVerdict: "red", humanApprovals: { "merge-review": true, "t3-merge": true }, loop, loopParams }),
    );
    expect(a.kind).toBe("RE_GEN");
  }
});

// --- Optional spec-to-twin station --------------------------------------------
test("tests-written spawns spec-to-twin when the twin is enabled", () => {
  expect(nextAction(base({ phase: "tests-written", twinEnabled: true }))).toEqual({
    kind: "SPAWN_STATION",
    station: "spec-to-twin",
  });
});

test("twin-written geht zu implement (Twin-Artefakte laufen lokal mit)", () => {
  expect(nextAction(base({ phase: "twin-written", twinEnabled: true }))).toEqual({
    kind: "SPAWN_STATION",
    station: "implement",
  });
});

// --- Invariant 4: the driver never produces artifacts inline ------------------
const PHASES = [
  "init",
  "specified",
  "tests-written",
  "twin-written",
  "implemented",
  "gated",
  "critiqued",
  "pr-open",
] as const;

test("nextAction never produces artifacts inline (SPAWN_STATION is the only producer); alte Aktionen kommen nie vor", () => {
  const ALLOWED = [
    "REFUSE_GUARDIANS",
    "SPAWN_STATION",
    "VERIFY_SEAM",
    "OPEN_PR",
    "RUN_GATES",
    "STOP_FOR_HUMAN",
    "RE_GEN",
    "ESCALATE",
    "DONE",
  ];
  const tiers = ["T0", "T1", "T2", "T3"] as const;
  const verdicts = [undefined, "green", "red"] as const;
  const approvalSets = [
    {},
    { "spec-review": true },
    { "spec-review": true, "merge-review": true, "t3-merge": true },
  ] as const;

  for (const phase of PHASES)
    for (const tier of tiers)
      for (const gateVerdict of verdicts)
        for (const humanApprovals of approvalSets) {
          const a = nextAction(base({ phase, tier, gateVerdict, humanApprovals, loop, loopParams }));
          expect(ALLOWED).toContain(a.kind);
          if (a.kind !== "SPAWN_STATION") expect("station" in a).toBe(false);
        }
});

// =====================================================================================
// Befund-Ledger + bindendes Critic-Verdikt (REQ-CRITIC-4/6/7, REQ-BIND-2/3/5), lokal
// =====================================================================================
type Critic = NonNullable<DriverState["critic"]>;
const notRun = (retried: boolean): Critic => ({ status: "not-run", retried });
const rejected: Critic = { status: "completed", verdict: "rejected", retried: false };
const accepted: Critic = { status: "completed", verdict: "accepted", retried: false };
const seamOk = { status: "ok" };
const critiqued = (critic: Critic | undefined, over: Partial<St> = {}) =>
  base({ phase: "critiqued", gateVerdict: "green", critic, ...over });
const TIERS = ["T0", "T1", "T2", "T3"] as const;
const NEVER_PR = ["OPEN_PR", "DONE"];

test("[REQ-CRITIC-4] critiqued + not-run, noch nicht neu gestartet -> critic erneut spawnen", () => {
  for (const tier of TIERS) {
    expect(nextAction(critiqued(notRun(false), { tier }))).toEqual({ kind: "SPAWN_STATION", station: "critic" });
  }
});

test("[REQ-CRITIC-4] critiqued + not-run NACH dem Neustart -> ESCALATE critic-not-run", () => {
  for (const tier of TIERS) {
    expect(nextAction(critiqued(notRun(true), { tier }))).toEqual({ kind: "ESCALATE", reason: "critic-not-run" });
  }
});

test("[REQ-CRITIC-4] not-run fuehrt nie zu OPEN_PR/VERIFY_SEAM/DONE, auch mit seam ok und Approvals", () => {
  for (const tier of TIERS)
    for (const retried of [false, true]) {
      const a = nextAction(
        critiqued(notRun(retried), { tier, seam: seamOk, humanApprovals: { "merge-review": true, "t3-merge": true } }),
      );
      expect([...NEVER_PR, "VERIFY_SEAM"]).not.toContain(a.kind);
    }
});

test("[REQ-CRITIC-6] rejected -> RE_GEN wie beim roten Gate (gleiche Action)", () => {
  for (const tier of TIERS) {
    const viaCritic = nextAction(critiqued(rejected, { tier, loop, loopParams }));
    const viaRedGate = nextAction(base({ tier, phase: "gated", gateVerdict: "red", loop, loopParams }));
    expect(viaCritic).toEqual(viaRedGate);
    expect(viaCritic).toEqual({ kind: "RE_GEN", feedback: "defect-signal", freshContext: false });
  }
});

test("[REQ-CRITIC-6] rejected + Stagnation -> RE_GEN mit frischem Kontext; danach ESCALATE_STAGNATION", () => {
  const stag = { ...loop, lastRound: { judged: true, progress: false, oscillation: false } };
  expect(nextAction(critiqued(rejected, { loop: stag, loopParams }))).toEqual({
    kind: "RE_GEN",
    feedback: "defect-signal",
    freshContext: true,
  });
  expect(nextAction(critiqued(rejected, { loop: { ...stag, freshContextUsed: true }, loopParams }))).toEqual({
    kind: "ESCALATE",
    reason: "ESCALATE_STAGNATION",
  });
});

test("[REQ-CRITIC-6] rejected + Oszillation / MaxIter / Tamper eskalieren mit dem Entscheidungsnamen", () => {
  const osc = { ...loop, lastRound: { judged: true, progress: true, oscillation: true } };
  expect(nextAction(critiqued(rejected, { loop: osc, loopParams }))).toEqual({ kind: "ESCALATE", reason: "ESCALATE_OSCILLATION" });
  expect(nextAction(critiqued(rejected, { loop: { ...loop, iteration: 5 }, loopParams }))).toEqual({ kind: "ESCALATE", reason: "ESCALATE_MAX_ITER" });
  expect(nextAction(critiqued(rejected, { loop: { ...loop, gateChangedNotCode: true }, loopParams }))).toEqual({ kind: "ESCALATE", reason: "ESCALATE_GATE_TAMPER" });
});

test("[REQ-CRITIC-6] rejected ohne loop/loopParams -> ESCALATE loop-params-required", () => {
  expect(nextAction(critiqued(rejected))).toEqual({ kind: "ESCALATE", reason: "loop-params-required" });
});

test("[REQ-CRITIC-6] rejected fuehrt nie zu OPEN_PR oder DONE, auch nicht mit seam ok und Approvals", () => {
  for (const tier of TIERS) {
    const a = nextAction(
      critiqued(rejected, { tier, seam: seamOk, loop, loopParams, humanApprovals: { "merge-review": true, "t3-merge": true } }),
    );
    expect(NEVER_PR).not.toContain(a.kind);
  }
});

// --- REQ-LOKAL-3 / REQ-PR-1: accepted -> VERIFY_SEAM -> OPEN_PR ----------------------
test("[REQ-PR-1] accepted, Trennung noch nicht geprueft -> VERIFY_SEAM (jedes Tier), nie OPEN_PR", () => {
  for (const tier of TIERS) expect(nextAction(critiqued(accepted, { tier }))).toEqual({ kind: "VERIFY_SEAM" });
});

test("[REQ-PR-1] accepted + seam ok -> OPEN_PR (jedes Tier)", () => {
  for (const tier of TIERS) expect(nextAction(critiqued(accepted, { tier, seam: seamOk }))).toEqual({ kind: "OPEN_PR" });
});

test("[REQ-LOKAL-3] seam violation oder error -> kein PR, sondern RE_GEN (Defektsignal, frischer Kontext nicht noetig)", () => {
  // Mutation 'verify-unskip-Pruefung vor OPEN_PR uebersprungen' (seam ignoriert) macht diesen Test rot.
  for (const status of ["violation", "error"]) {
    for (const tier of TIERS) {
      const a = A(nextAction(critiqued(accepted, { tier, seam: { status, detail: "x" }, loop, loopParams })));
      expect(a.kind, `${tier}/${status}`).toBe("RE_GEN");
      expect(a.feedback).toBe("defect-signal");
      expect(a.freshContext).toBe(false);
    }
  }
});

test("[REQ-LOKAL-3] seam violation/error laeuft wie ein rotes Gate ueber nextLoopDecision: dieselbe Aktion, dieselben Grenzen", () => {
  const seamBad = { status: "violation", detail: "x" };
  const same = (l: LoopState) => {
    const viaSeam = nextAction(critiqued(accepted, { seam: seamBad, loop: l, loopParams }));
    const viaGate = nextAction(base({ phase: "gated", gateVerdict: "red", loop: l, loopParams }));
    expect(viaSeam).toEqual(viaGate);
    return viaSeam;
  };
  expect(same(loop).kind).toBe("RE_GEN");
  // erreichtes maxIter: ESCALATE statt RE_GEN
  expect(same({ ...loop, iteration: 5 })).toEqual({ kind: "ESCALATE", reason: "ESCALATE_MAX_ITER" });
  const osc = { ...loop, lastRound: { judged: true, progress: true, oscillation: true } };
  expect(same(osc)).toEqual({ kind: "ESCALATE", reason: "ESCALATE_OSCILLATION" });
  const stag = { ...loop, lastRound: { judged: true, progress: false, oscillation: false } };
  expect(same(stag)).toMatchObject({ kind: "RE_GEN", freshContext: true });
  // ohne loop/loopParams: wie beim roten Gate
  expect(nextAction(critiqued(accepted, { seam: seamBad }))).toEqual({ kind: "ESCALATE", reason: "loop-params-required" });
});

test("[REQ-LOKAL-3] unbekannter seam-Status ist fail-closed: kein OPEN_PR", () => {
  for (const status of ["OK", "passed", "", undefined]) {
    const a = nextAction(critiqued(accepted, { seam: { status }, loop, loopParams }));
    expect(a.kind).not.toBe("OPEN_PR");
  }
});

test("[REQ-PR-1] VERIFY_SEAM/OPEN_PR vor jedem Merge-Stopp: auch bei T3 mit Token kommt aus critiqued nie DONE", () => {
  expect(nextAction(critiqued(accepted, { tier: "T3", humanApprovals: { "t3-merge": true } }))).toEqual({ kind: "VERIFY_SEAM" });
  expect(nextAction(critiqued(accepted, { tier: "T3", seam: seamOk, humanApprovals: { "t3-merge": true } }))).toEqual({ kind: "OPEN_PR" });
});

test("[REQ-PR-1] Invariante: OPEN_PR nur aus critiqued + accepted + seam ok (+ Smoke, falls eingeschaltet); DONE nur aus pr-open mit passender Approval", () => {
  // Mutation 'OPEN_PR vor dem akzeptierten Kritiker' macht diesen Test rot.
  const critics: (Critic | undefined)[] = [undefined, notRun(false), notRun(true), rejected, accepted];
  const seams = [undefined, seamOk, { status: "violation", detail: "x" }, { status: "error", detail: "x" }];
  const approvals = [{}, { "spec-review": true, decision: true, "merge-review": true, "t3-merge": true }] as const;
  let opened = 0;
  for (const phase of PHASES)
    for (const tier of TIERS)
      for (const gateVerdict of [undefined, "green", "red"] as const)
        for (const critic of critics)
          for (const seam of seams)
            for (const reviewDecision of [undefined, "changes-requested"] as const)
              for (const humanApprovals of approvals) {
                const a = A(nextAction(base({ phase, tier, gateVerdict, critic, seam, reviewDecision, humanApprovals, loop, loopParams })));
                if (a.kind === "OPEN_PR") {
                  opened++;
                  expect(phase).toBe("critiqued");
                  expect(critic).toMatchObject({ status: "completed", verdict: "accepted" });
                  expect(seam).toEqual(seamOk);
                }
                if (a.kind === "VERIFY_SEAM") {
                  expect(phase).toBe("critiqued");
                  expect(critic).toMatchObject({ status: "completed", verdict: "accepted" });
                }
                if (a.kind === "DONE") {
                  expect(phase).toBe("pr-open");
                  expect(reviewDecision).toBeUndefined();
                  expect(gateVerdict).not.toBe("red");
                  expect(humanApprovals).toHaveProperty(tier === "T3" ? "t3-merge" : "merge-review");
                }
                if (a.kind === "STOP_FOR_HUMAN" && (a.stop === "merge-review" || a.stop === "t3-merge")) {
                  expect(phase).toBe("pr-open");
                }
              }
  expect(opened).toBeGreaterThan(0); // der Wuerfel enthaelt den Erfolgsfall
});

test("[REQ-PR-1] critiqued ohne critic-Ergebnis liefert nie OPEN_PR/DONE", () => {
  for (const tier of TIERS) {
    const a = nextAction(critiqued(undefined, { tier, seam: seamOk }));
    expect(NEVER_PR).not.toContain(a.kind);
  }
});
