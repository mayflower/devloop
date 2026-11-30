// The driver state machine (design §3/§8) — the heart of the orchestration.
// PURE function: given the current state, return the next action. The Slash-Command is
// merely its executor; the safety-relevant invariants live HERE and are unit-tested.
//
// Flow (#46, Fassung 2: local chain, ONE PR at the end). Nothing is pushed and no PR is opened
// before the chain is done; the human's review of the single end-PR is the acceptance:
//   specify -> spec-critic (back-edge to specify, max 2) -> spec-to-tests(skipped) -> [spec-to-twin]
//   -> implement (unskip + code, local commits) -> gates (local, advisory) -> critic (-> smoke)
//   -> VERIFY_SEAM (local test<->code seam) -> OPEN_PR (devloop/spec/<slug>) -> merge-review / t3-merge.
//
// Invariants proven by driver.test.ts:
//   1. Guardians missing  -> REFUSE_GUARDIANS (no path loops without the guardians).
//   2. (#46) Local human stops: "decision" (1..5 open product decisions) and "spec-review" (more than
//      5 open decisions, or no valid spec-critic verdict after one retry). Answered in the chat; the
//      executor sets humanApprovals afterwards. Not a CI gate: the end-PR review backs the chain.
//   3. After OPEN_PR EVERY tier stops at merge-review (T3: t3-merge). No auto-merge: the PR carries a spec change.
//   4. The driver NEVER produces an artifact inline — SPAWN_STATION is the only producer.
//   5. The back-edge feedback is a defect SIGNAL, never a solution (type-enforced).
//   6. T3's irreversible step stays human-gated (t3-merge).
//   7. (REQ-LOKAL-1/3, REQ-PR-1) No action before the end of the chain pushes or opens a PR: OPEN_PR only
//      comes from "critiqued" with an accepted "completed" critic round, a passed smoke (where the tier
//      opted in) and a local seam check with status "ok". A seam violation/error is a defect signal (RE_GEN).
//      A not-run critic is retried once, then ESCALATE (never read as "no findings").
//   8. (REQ-SMOKE-1..4) Where the repo opts a tier into the smoke station (.devloop smoke.tiers),
//      OPEN_PR additionally requires a DERIVED smoke result "passed" or "not-applicable" —
//      produced by the smoke-verdict CLI, never by the station's own label. "failed" is a defect
//      signal (back-edge), "not-run" is retried once, then ESCALATE. Tiers not opted in: unchanged.

import type { Tier } from "./tier.js";
import type { Stop } from "./types.js";
import { nextLoopDecision, type LoopState, type LoopParams } from "./loop.js";

export type Station = "specify" | "spec-critic" | "spec-to-tests" | "spec-to-twin" | "implement" | "critic" | "smoke";

export const PHASES = [
  "init",
  "specified",
  "tests-written",
  "twin-written",
  "implemented",
  "gated",
  "critiqued",
  "pr-open",
] as const;
export type Phase = (typeof PHASES)[number];
export type Action =
  | { kind: "REFUSE_GUARDIANS"; missing: string[] }
  | { kind: "SPAWN_STATION"; station: Station }
  | { kind: "VERIFY_SEAM" } // local: verify-unskip <repo> <testsCommit> devloop/<slug>
  | { kind: "OPEN_PR" } // push devloop/spec/<slug> and open the ONE end-PR (or push to the open one)
  | { kind: "RUN_GATES" } // local + advisory until pr-open; CI is authoritative afterwards
  | { kind: "STOP_FOR_HUMAN"; stop: Stop }
  | { kind: "RE_GEN"; feedback: "defect-signal"; freshContext: boolean }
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
  // Commit in which spec-to-tests wrote the tests (REQ-LOKAL-2); the seam check compares against it.
  testsCommit?: string;
  // Result of VERIFY_SEAM (verify-unskip <repo> <testsCommit> devloop/<slug>), set by the executor,
  // cleared on every RE_GEN (new code -> new evidence).
  seam?: { status: "ok" } | { status: "violation" | "error"; detail: string };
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
  // spawn the critic. After the human answered an open decision the executor records openDecisions 0
  // (no new round); for a spec back-edge from the PR review it resets phase to "specified" and clears it.
  specCritic?:
    | { status: "completed"; round: number; blockers: number; openDecisions: number }
    | { status: "not-run"; round: number; retried: boolean };
  loop?: LoopState;
  loopParams?: LoopParams;
}

// Spec critic rounds: at most 2 back-edges to specify, the 3rd round's blockers do not stop the chain.
const MAX_SPEC_CRITIC_ROUNDS = 3;

function specCriticGate(state: DriverState): Action {
  const c = state.specCritic;
  const approvals = state.humanApprovals;
  const toTests: Action = { kind: "SPAWN_STATION", station: "spec-to-tests" };
  if (!c) return { kind: "SPAWN_STATION", station: "spec-critic" };
  if (c.status === "not-run") {
    if (!c.retried) return { kind: "SPAWN_STATION", station: "spec-critic" };
    // No valid verdict after one retry: fail-closed, a local human decides (continue or abort).
    return approvals["spec-review"] ? toTests : { kind: "STOP_FOR_HUMAN", stop: "spec-review" };
  }
  if (c.blockers > 0 && c.round < MAX_SPEC_CRITIC_ROUNDS) return { kind: "SPAWN_STATION", station: "specify" };
  if (c.openDecisions > 5) return approvals["spec-review"] ? toTests : { kind: "STOP_FOR_HUMAN", stop: "spec-review" };
  if (c.openDecisions >= 1) {
    // The answer goes to specify (amend), which records it; the executor then sets openDecisions 0.
    return approvals["decision"] ? { kind: "SPAWN_STATION", station: "specify" } : { kind: "STOP_FOR_HUMAN", stop: "decision" };
  }
  return toTests;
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

// After OPEN_PR: the human review of the end-PR is the acceptance, for EVERY tier (REQ-PR-3).
// A "changes requested" is a defect signal -> back-edge (the executor picks the target: specify when
// the review concerns the spec, else implement; for specify it resets phase to "specified").
function handlePrOpen(state: DriverState): Action {
  if (state.reviewDecision === "changes-requested") {
    return { kind: "RE_GEN", feedback: "defect-signal", freshContext: false };
  }
  if (state.gateVerdict === "red") return handleRedGate(state); // CI is authoritative on the PR
  return state.tier === "T3"
    ? state.humanApprovals["t3-merge"]
      ? { kind: "DONE" }
      : { kind: "STOP_FOR_HUMAN", stop: "t3-merge" }
    : state.humanApprovals["merge-review"]
      ? { kind: "DONE" }
      : { kind: "STOP_FOR_HUMAN", stop: "merge-review" };
}

// Local seam check before the PR (REQ-LOKAL-3): "ok" opens the PR. A violation, a read error and any
// unknown status are fail-closed: like a red gate they go through nextLoopDecision (same back-edge, same
// limits: max iterations, oscillation, stagnation); the seam violation is the defect signal.
function seamGate(state: DriverState): Action {
  const s = state.seam;
  if (!s) return { kind: "VERIFY_SEAM" };
  if (s.status === "ok") return { kind: "OPEN_PR" };
  return handleRedGate(state);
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
      return specCriticGate(state);

    case "tests-written":
      // When the twin is enabled, the independent oracle is authored by its OWN isolated station
      // before implement. Default off -> straight to implement (chain unchanged).
      return state.twinEnabled
        ? { kind: "SPAWN_STATION", station: "spec-to-twin" }
        : { kind: "SPAWN_STATION", station: "implement" };

    case "twin-written":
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
      // accepted: smoke gate (opted-in tiers), then the local seam check, then the ONE end-PR.
      return smokeGate(state) ?? seamGate(state);
    }

    case "pr-open":
      return handlePrOpen(state);
  }
}
