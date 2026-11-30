// #46 Fassung 2: Spec-Kritik-Schleife und lokale Stopps im Treiber (REQ-SPECKRIT-1/3/4/5, REQ-LOKAL-1/4).
// Geprueft wird die Wirkung (welche Aktion kommt), nicht der Quelltext.
import { test, expect } from "vitest";
import { nextAction, type DriverState } from "../../src/core/driver.js";

type Tier = "T0" | "T1" | "T2" | "T3";
const TIERS: Tier[] = ["T0", "T1", "T2", "T3"];

type SpecCritic =
  | { status: "completed"; round: number; blockers: number; openDecisions: number }
  | { status: "not-run"; round: number; retried: boolean };

const specified = (over: Record<string, unknown> = {}): DriverState =>
  ({
    tier: "T2",
    guardians: { ok: true, missing: [] },
    humanApprovals: {},
    phase: "specified",
    ...over,
  }) as unknown as DriverState;

const completed = (blockers: number, openDecisions: number, round = 1): SpecCritic => ({
  status: "completed",
  round,
  blockers,
  openDecisions,
});

const SPAWN = (station: string) => ({ kind: "SPAWN_STATION", station });
const STOP = (stop: string) => ({ kind: "STOP_FOR_HUMAN", stop });

test("[REQ-SPECKRIT-1] specified ohne Verdikt -> spec-critic, fuer jeden Tier", () => {
  for (const tier of TIERS) expect(nextAction(specified({ tier }))).toEqual(SPAWN("spec-critic"));
});

test("[REQ-SPECKRIT-5] not-run, noch nicht wiederholt -> spec-critic noch einmal", () => {
  const s = specified({ specCritic: { status: "not-run", round: 1, retried: false } });
  expect(nextAction(s)).toEqual(SPAWN("spec-critic"));
});

test("[REQ-SPECKRIT-5] not-run nach der Wiederholung -> lokaler Stopp spec-review (fail-closed, nie weiter)", () => {
  // Mutation 'fail-closed bei ungueltigem Verdikt entfernt' macht diesen Test rot (spec-to-tests).
  for (const tier of TIERS) {
    const s = specified({ tier, specCritic: { status: "not-run", round: 1, retried: true } });
    expect(nextAction(s)).toEqual(STOP("spec-review"));
  }
});

test("[REQ-SPECKRIT-5] spec-review-Stopp wegen ungueltigem Verdikt: Approval 'spec-review' (Chat: weiter) -> spec-to-tests; 'decision' genuegt nicht", () => {
  const nr = { status: "not-run", round: 1, retried: true };
  expect(nextAction(specified({ specCritic: nr, humanApprovals: { "spec-review": true } }))).toEqual(SPAWN("spec-to-tests"));
  expect(nextAction(specified({ specCritic: nr, humanApprovals: { decision: true } }))).toEqual(STOP("spec-review"));
});

test("[REQ-SPECKRIT-3] blocker in Runde 1 und 2 -> Rueckkante an specify", () => {
  for (const round of [1, 2]) {
    expect(nextAction(specified({ specCritic: completed(1, 0, round) }))).toEqual(SPAWN("specify"));
    expect(nextAction(specified({ specCritic: completed(4, 0, round) }))).toEqual(SPAWN("specify"));
  }
});

test("[REQ-SPECKRIT-3/4] Rundenlimit: blocker in Runde 3 (und darueber) -> weiter, keine dritte Rueckkante", () => {
  // Mutation 'Rundenlimit entfernt' macht genau diesen Test rot (specify statt spec-to-tests).
  for (const round of [3, 4, 9]) {
    expect(nextAction(specified({ specCritic: completed(2, 0, round) }))).toEqual(SPAWN("spec-to-tests"));
  }
});

test("[REQ-SPECKRIT-3] kein blocker -> weiter", () => {
  expect(nextAction(specified({ specCritic: completed(0, 0) }))).toEqual(SPAWN("spec-to-tests"));
});

test("[REQ-SPECKRIT-4] nach Runde 3 mit offenen blockern laeuft die Kette bis spec-to-tests, jeder Tier", () => {
  for (const tier of TIERS) {
    expect(nextAction(specified({ tier, specCritic: completed(3, 0, 3) }))).toEqual(SPAWN("spec-to-tests"));
  }
});

// ---------------------------------------------------- REQ-LOKAL-4 lokale Stopps
test("[REQ-LOKAL-4] 1..5 offene Entscheidungen, ohne Antwort -> STOP decision (lokal)", () => {
  for (const n of [1, 2, 3, 4, 5]) {
    expect(nextAction(specified({ specCritic: completed(0, n) })), `n=${n}`).toEqual(STOP("decision"));
  }
});

test("[REQ-LOKAL-4] nach der Antwort im Chat (Approval 'decision') -> specify im Amend-Modus (traegt Antworten ein)", () => {
  for (const n of [1, 5]) {
    const s = specified({ specCritic: completed(0, n), humanApprovals: { decision: true } });
    expect(nextAction(s), `n=${n}`).toEqual(SPAWN("specify"));
  }
});

test("[REQ-LOKAL-4] Gegenprobe: eine fremde Approval (merge-review, t3-merge) oeffnet den decision-Stopp nicht", () => {
  const s = specified({ specCritic: completed(0, 2), humanApprovals: { "merge-review": true, "t3-merge": true } });
  expect(nextAction(s)).toEqual(STOP("decision"));
});

test("[REQ-LOKAL-4] Konvention: nach der Antwort traegt der Executor openDecisions 0 ein -> weiter mit spec-to-tests, kein neuer Stopp", () => {
  const s = specified({ specCritic: completed(0, 0), humanApprovals: { decision: true } });
  expect(nextAction(s)).toEqual(SPAWN("spec-to-tests"));
});

test("[REQ-LOKAL-4] mehr als 5 offene Entscheidungen -> spec-review statt decision", () => {
  for (const n of [6, 7, 20]) {
    expect(nextAction(specified({ specCritic: completed(0, n) })), `n=${n}`).toEqual(STOP("spec-review"));
  }
});

test("[REQ-LOKAL-4] bei > 5 reicht die decision-Approval nicht; spec-review-Approval geht weiter", () => {
  const mk = (humanApprovals: Record<string, boolean>) => specified({ specCritic: completed(0, 6), humanApprovals });
  expect(nextAction(mk({ decision: true }))).toEqual(STOP("spec-review"));
  expect(nextAction(mk({ "spec-review": true }))).toEqual(SPAWN("spec-to-tests"));
});

test("[REQ-SPECKRIT-3][REQ-LOKAL-4] Reihenfolge: blocker vor Entscheidungen in Runde 1/2 (erst specify), ab Runde 3 zaehlen die Entscheidungen", () => {
  expect(nextAction(specified({ specCritic: completed(1, 3, 1) }))).toEqual(SPAWN("specify"));
  expect(nextAction(specified({ specCritic: completed(1, 3, 3) }))).toEqual(STOP("decision"));
  expect(nextAction(specified({ specCritic: completed(1, 7, 3) }))).toEqual(STOP("spec-review"));
});

test("[REQ-LOKAL-1] in specified entsteht nie eine Push-/PR-Aktion oder ein Merge-Stopp", () => {
  const critics: unknown[] = [
    undefined,
    { status: "not-run", round: 1, retried: false },
    { status: "not-run", round: 1, retried: true },
    ...[0, 1, 3, 6].flatMap((b) => [0, 2, 7].flatMap((d) => [1, 2, 3].map((r) => completed(b, d, r)))),
  ];
  for (const tier of TIERS)
    for (const specCritic of critics)
      for (const humanApprovals of [{}, { decision: true }, { "spec-review": true }, { "merge-review": true, "t3-merge": true }]) {
        const a = nextAction(specified({ tier, specCritic, humanApprovals })) as { kind: string; stop?: string };
        expect(["OPEN_PR", "DONE", "VERIFY_SEAM", "OPEN_SPEC_PR", "MERGE_SPEC_PR", "MARK_READY"]).not.toContain(a.kind);
        if (a.kind === "STOP_FOR_HUMAN") expect(["decision", "spec-review"]).toContain(a.stop);
      }
});

test("[REQ-PR-4] Rueckkante an specify: Executor setzt specCritic zurueck -> der Treiber startet den Spec-Kritiker neu", () => {
  expect(nextAction(specified({ specCritic: undefined, reviewDecision: "changes-requested" }))).toEqual(SPAWN("spec-critic"));
});

test("[REQ-LOKAL-4] Gegenprobe zu M6: eine 'spec-review'-Approval (z. B. aus frueherem Stopp) oeffnet den decision-Stopp nicht", () => {
  // Mutation 'decision || spec-review' macht diesen Test rot.
  for (const n of [1, 2, 3, 4, 5]) {
    for (const tier of TIERS) {
      const s = specified({ tier, specCritic: completed(0, n), humanApprovals: { "spec-review": true } });
      expect(nextAction(s), `n=${n}/${tier}`).toEqual(STOP("decision"));
    }
  }
});
