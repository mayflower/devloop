// Stateless resume: reconstruct the driver phase from a PR's GitHub facts (no local run-state —
// GitHub + the repo ARE the durable state). A new session can pick up a feature mid-flight,
// including after the human ended the session, reviewed, and requested changes.

import type { Phase } from "./driver.js";
import type { Stop } from "./types.js";

export interface PrFacts {
  headBranch: string; // github.event.pull_request.head.ref / `gh pr view --json headRefName`
  merged: boolean;
  reviewDecision: "approved" | "changes-requested" | "none";
  checks: "green" | "red" | "pending";
  draft: boolean; // `gh pr view --json isDraft`
}

export interface Reconstructed {
  phase: Phase;
  humanApprovals: Partial<Record<Stop, boolean>>;
  reviewDecision?: "approved" | "changes-requested";
  gateVerdict?: "green" | "red";
  done: boolean;
}

// Map GitHub's statusCheckRollup entries to a single checks verdict. No checks yet -> pending
// (don't mistake "CI hasn't run" for green); any incomplete -> pending; any non-success
// conclusion -> red; otherwise green.
const PASSING = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);
export function rollupStatus(
  entries: { status?: string; conclusion?: string }[],
): "green" | "red" | "pending" {
  if (entries.length === 0) return "pending";
  if (entries.some((e) => e.status && e.status !== "COMPLETED")) return "pending";
  if (entries.some((e) => !PASSING.has(e.conclusion ?? ""))) return "red";
  return "green";
}

export function reconstructState(facts: PrFacts): Reconstructed {
  const out: Reconstructed = { phase: "pr-open", humanApprovals: {}, done: false };
  if (facts.reviewDecision === "changes-requested") out.reviewDecision = "changes-requested";

  // #46 (Fassung 2): every open PR on devloop/* (end-PR on devloop/spec/<slug>, or a later impl PR on
  // devloop/<slug>) is at the human review: pr-open, CI is authoritative there; merged -> done.
  // Local runs without a PR are not reconstructed from GitHub but from the run-state file (resume <slug>).
  out.phase = "pr-open";
  if (facts.merged) {
    out.done = true;
    return out;
  }
  if (facts.checks === "red") out.gateVerdict = "red";
  else if (facts.checks === "green") out.gateVerdict = "green";
  if (facts.reviewDecision === "approved") {
    out.humanApprovals["merge-review"] = true;
    out.humanApprovals["t3-merge"] = true; // GitHub approval satisfies whichever the tier needs
  }
  return out;
}
