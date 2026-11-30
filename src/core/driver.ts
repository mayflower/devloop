// The driver state machine (design §3/§8) — the heart of the orchestration.
// PURE function: given the current state, return the next action. The Slash-Command is
// merely its executor; the safety-relevant invariants live HERE and are unit-tested.
//
// Flow (spec-PR-first, surfaced by the Obol pilot): the spec + its (skipped) tests are
// reviewed as their own PR BEFORE any code, so a spec stop has a real reviewable HEAD (anchor b)
// and the artifact handoff runs via merge-to-main -> pull:
//   specify -> spec-critic (back-edge to specify, max 2) -> spec-to-tests(skipped) -> OPEN_SPEC_PR
//   -> [human stop only if needed, see invariant 2] -> MERGE_SPEC_PR
//   -> implement (unskip + code) -> gates -> critic -> merge.
//
// Invariants proven by driver.test.ts (1:1 with the §8 Definition of Done):
//   1. Guardians missing  -> REFUSE_GUARDIANS (no path loops without the guardians).
//   2. (#46, REQ-SPECKRIT/ENTSCHEID) The spec stop is CONDITIONAL, never skippable when it applies.
//      A human is required in spec-pr-open when: the spec critic did not run (fail-closed), a REQ
//      was changed/removed or a security path is touched (specNeedsHuman), more than 5 open
//      decisions remain, or specNeedsHuman is missing (fail-closed) -> "spec-review". 1..5 open
//      decisions -> "decision" (only the questions). Otherwise MERGE_SPEC_PR without a human.
//   3. T3-merge stop is not skippable; T0/T1 auto-merge at green.
//   4. The driver NEVER produces an artifact inline — SPAWN_STATION is the only producer.
//   5. The back-edge feedback is a defect SIGNAL, never a solution (type-enforced).
//   6. T3's irreversible step stays human-gated (the auto-loop runs only on reversible
//      pre-stages; merge is the t3-merge stop).
//   7. (REQ-BIND-5) No path to merge-pending / DONE without a DERIVED "accepted" of a
//      "completed" critic round: MARK_READY (draft -> ready, which arms auto-merge) only comes
//      from critiqued + completed + accepted; merge-pending without ready === true goes back to
//      the critic; a not-run critic is retried once, then ESCALATE (never read as "no findings").
//   8. (REQ-SMOKE-1..4) Where the repo opts a tier into the smoke station (.devloop smoke.tiers),
//      MARK_READY additionally requires a DERIVED smoke result "passed" or "not-applicable" —
//      produced by the smoke-verdict CLI, never by the station's own label. "failed" is a defect
//      signal (back-edge), "not-run" is retried once, then ESCALATE. Tiers not opted in: unchanged.

import type { Tier } from "./tier.js";
import type { Stop } from "./types.js";
import { nextLoopDecision, type LoopState, type LoopParams } from "./loop.js";

export type Station = "specify" | "spec-critic" | "spec-to-tests" | "spec-to-twin" | "implement" | "critic" | "smoke";

export type Phase =
  | "init"
  | "specified"
  | "tests-written"
  | "twin-written"
  | "spec-pr-open"
  | "spec-merged"
  | "implemented"
  | "gated"
  | "critiqued"
  | "merge-pending";

export type Action =
  | { kind: "REFUSE_GUARDIANS"; missing: string[] }
  | { kind: "SPAWN_STATION"; station: Station }
  | { kind: "OPEN_SPEC_PR" } // open the spec + skipped-tests PR for the spec-review stop
  | { kind: "MERGE_SPEC_PR" } // spec approved -> merge it to main; implement builds on main
  | { kind: "RUN_GATES" }
  | { kind: "STOP_FOR_HUMAN"; stop: Stop }
  | { kind: "MARK_READY" } // critic accepted -> `gh pr ready` (arms the T0/T1 auto-merge)
  | { kind: "RE_GEN"; feedback: "defect-signal"; freshContext: boolean; markDraft?: boolean }
  | { kind: "ESCALATE"; reason: string }
  | { kind: "DONE" };

export interface DriverState {
  tier: Tier;
  guardians: { ok: boolean; missing: string[] };
  phase: Phase;
  // Optional spec-to-twin station: only enabled when the target repo opts in (.devloop twin.enabled).
  // Default off keeps the core chain schlank — no extra station, no extra gate, for repos that don't want it.
  twinEnabled?: boolean;
  humanApprovals: Partial<Record<Stop, boolean>>; // derived from verifyApproval()=="ok", NOT prompt-set
  // The human's PR review decision (from GitHub). "changes-requested" is a defect signal -> rework.
  reviewDecision?: "approved" | "changes-requested";
  gateVerdict?: "green" | "red";
  // Result of the last critic round, produced by the critic-verdict CLI (never by the critic's
  // own label). `retried`: the one allowed restart of a not-run critic was already spent.
  critic?:
    | { status: "completed"; verdict: "accepted" | "rejected"; retried: boolean }
    | { status: "not-run"; retried: boolean };
  ready?: boolean; // the impl PR is marked ready for review (not draft)
  // Optional smoke station (REQ-SMOKE): tiers the target repo opts in via .devloop/config.json
  // `smoke.tiers` (default: none -> chain unchanged). Runs after an accepted critic round, before
  // MARK_READY, against a LOCAL stack — it observes the effect on the real consumer path.
  smokeTiers?: Tier[];
  // Result of the last smoke run, DERIVED by the smoke-verdict CLI from the station's raw report.
  // The executor clears it together with `critic` on every RE_GEN (new code -> new evidence).
  smoke?:
    | { status: "passed" | "not-applicable" | "failed" }
    | { status: "not-run"; retried: boolean };
  // Result of the spec critic (#46), DERIVED by the spec-critic-verdict CLI from the raw output.
  // `round` counts from 1. The executor sets it; the driver only reads it. Absent in "specified" ->
  // spawn the critic; absent in "spec-pr-open" (legacy state) -> full spec-review stop (fail-closed).
  specCritic?:
    | { status: "completed"; round: number; blockers: number; openDecisions: number }
    | { status: "not-run"; round: number; retried: boolean };
  // Result of the spec-review-need CLI: does a human have to see the spec regardless of the critic?
  specNeedsHuman?: { reqChanged: boolean; securityPath: boolean };
  loop?: LoopState;
  loopParams?: LoopParams;
}

// Spec critic rounds: at most 2 back-edges to specify, the 3rd round's blockers do not stop the chain.
const MAX_SPEC_CRITIC_ROUNDS = 3;

function specCriticGate(state: DriverState): Action {
  const c = state.specCritic;
  if (!c) return { kind: "SPAWN_STATION", station: "spec-critic" };
  if (c.status === "not-run") {
    // One retry; a second not-run goes on to spec-to-tests, the stop comes at spec-pr-open (fail-closed).
    return c.retried
      ? { kind: "SPAWN_STATION", station: "spec-to-tests" }
      : { kind: "SPAWN_STATION", station: "spec-critic" };
  }
  if (c.blockers > 0 && c.round < MAX_SPEC_CRITIC_ROUNDS) {
    return { kind: "SPAWN_STATION", station: "specify" };
  }
  return { kind: "SPAWN_STATION", station: "spec-to-tests" };
}

// Invariant 2: which human stop (if any) stands between the spec PR and its merge.
function specPrGate(state: DriverState): Action {
  const c = state.specCritic;
  const need = state.specNeedsHuman;
  const fullReview =
    !c ||
    c.status === "not-run" ||
    !need ||
    need.reqChanged === true ||
    need.securityPath === true ||
    c.openDecisions > 5;
  if (fullReview) {
    return state.humanApprovals["spec-review"]
      ? { kind: "MERGE_SPEC_PR" }
      : { kind: "STOP_FOR_HUMAN", stop: "spec-review" };
  }
  if (c.openDecisions >= 1) {
    return state.humanApprovals["decision"] || state.humanApprovals["spec-review"]
      ? { kind: "MERGE_SPEC_PR" }
      : { kind: "STOP_FOR_HUMAN", stop: "decision" };
  }
  return { kind: "MERGE_SPEC_PR" };
}

function smokeRequired(state: DriverState): boolean {
  return (state.smokeTiers ?? []).includes(state.tier);
}

// Invariant 8: the smoke gate in front of MARK_READY (only for opted-in tiers).
function smokeGate(state: DriverState): Action | undefined {
  if (!smokeRequired(state)) return undefined;
  const s = state.smoke;
  if (!s) return { kind: "SPAWN_STATION", station: "smoke" };
  switch (s.status) {
    case "passed":
    case "not-applicable":
      return undefined;
    case "failed":
      return handleRedGate(state); // observed wrong effect = defect signal -> back-edge
    case "not-run":
      // Setup broke / report unparseable: one restart, then escalate — never read as "passed".
      return s.retried
        ? { kind: "ESCALATE", reason: "smoke-not-run" }
        : { kind: "SPAWN_STATION", station: "smoke" };
    default:
      // Anything not produced by smoke-verdict (typo, hand-written label) is fail-closed.
      return { kind: "ESCALATE", reason: "smoke-invalid-state" };
  }
}

function handleRedGate(state: DriverState): Action {
  if (!state.loop || !state.loopParams) {
    return { kind: "ESCALATE", reason: "loop-params-required" };
  }
  const decision = nextLoopDecision(state.loop, state.loopParams);
  switch (decision) {
    case "RE_GEN":
      return { kind: "RE_GEN", feedback: "defect-signal", freshContext: false };
    case "FRESH_CONTEXT_RETRY":
      return { kind: "RE_GEN", feedback: "defect-signal", freshContext: true };
    default:
      return { kind: "ESCALATE", reason: decision };
  }
}

function handleMerge(state: DriverState): Action {
  switch (state.tier) {
    case "T0":
    case "T1":
      return { kind: "DONE" }; // auto-merge at green
    case "T2":
      return state.humanApprovals["merge-review"]
        ? { kind: "DONE" }
        : { kind: "STOP_FOR_HUMAN", stop: "merge-review" };
    case "T3":
      return state.humanApprovals["t3-merge"]
        ? { kind: "DONE" }
        : { kind: "STOP_FOR_HUMAN", stop: "t3-merge" };
  }
}

// A ready PR: a human "changes requested" is a defect signal -> re-implement (the loop feeds the
// review comments back), and the PR goes back to draft before the next push (REQ-BIND-3).
// Resumable across sessions: the decision lives on GitHub. Otherwise the tier-gated merge.
function handleReady(state: DriverState): Action {
  if (state.reviewDecision === "changes-requested") {
    return { kind: "RE_GEN", feedback: "defect-signal", freshContext: false, markDraft: true };
  }
  return handleMerge(state);
}

export function nextAction(state: DriverState): Action {
  // Invariant 1: without the guardians, the autonomous loop is refused outright.
  if (!state.guardians.ok) {
    return { kind: "REFUSE_GUARDIANS", missing: state.guardians.missing };
  }

  switch (state.phase) {
    case "init":
      return { kind: "SPAWN_STATION", station: "specify" };

    case "specified":
      // The spec critic (fresh, read-only) runs BEFORE spec-to-tests; blockers go back to specify.
      // Tests are authored by the independent station BEFORE any spec stop, so a reviewer sees
      // spec + its (skipped) tests together. No code yet -> §5.1 preserved.
      return specCriticGate(state);

    case "tests-written":
      // When the twin is enabled, the independent oracle (reference model + invariants) is
      // authored by its OWN isolated station BEFORE the spec PR, so it is reviewed together with
      // the spec + tests. Default off -> straight to the spec PR (chain unchanged).
      return state.twinEnabled
        ? { kind: "SPAWN_STATION", station: "spec-to-twin" }
        : { kind: "OPEN_SPEC_PR" };

    case "twin-written":
      return { kind: "OPEN_SPEC_PR" };

    case "spec-pr-open":
      // Invariant 2 (#46): conditional spec stop, a real CODEOWNER review on the spec PR (anchor b)
      // where it applies. Changes requested -> re-spec (specify amends per the review), then re-review.
      if (state.reviewDecision === "changes-requested") {
        return { kind: "SPAWN_STATION", station: "specify" };
      }
      return specPrGate(state);

    case "spec-merged":
      // Spec is on main; implement (separate, isolated) builds on it: unskip + code.
      return { kind: "SPAWN_STATION", station: "implement" };

    case "implemented":
      return { kind: "RUN_GATES" };

    case "gated":
      // Green -> adversarial critic; red -> back-edge (loop on the reversible pre-stage).
      return state.gateVerdict === "green"
        ? { kind: "SPAWN_STATION", station: "critic" }
        : handleRedGate(state);

    case "critiqued": {
      const c = state.critic;
      if (!c) return { kind: "SPAWN_STATION", station: "critic" };
      if (c.status === "not-run") {
        // Exactly one restart; a second not-run is an escalation, never "no findings".
        return c.retried
          ? { kind: "ESCALATE", reason: "critic-not-run" }
          : { kind: "SPAWN_STATION", station: "critic" };
      }
      if (c.verdict === "rejected") return handleRedGate(state); // back-edge via nextLoopDecision
      // accepted: mark ready first (arms auto-merge), then behave like merge-pending. `ready` must
      // mirror GitHub: the executor resets it to false on RE_GEN with markDraft, so new code after a
      // human back-edge passes the smoke gate again before MARK_READY.
      if (state.ready === true) return handleReady(state);
      return smokeGate(state) ?? { kind: "MARK_READY" };
    }

    case "merge-pending":
      // Invariant 7: merge-pending is only legitimate for a ready PR (= accepted critic round).
      // Anything else goes back to the critic.
      if (state.ready !== true) return { kind: "SPAWN_STATION", station: "critic" };
      return handleReady(state);
  }
}
