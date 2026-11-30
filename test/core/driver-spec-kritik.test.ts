// #46: Spec-Kritik statt Spec-Stopp. Zustandsfolgen des Treibers (REQ-SPECKRIT-1/3/4/5,
// REQ-ENTSCHEID-1..4). Geprueft wird die Wirkung (welche Aktion kommt), nicht der Quelltext.
import { test, expect } from "vitest";
import { nextAction, type DriverState } from "../../src/core/driver.js";

type Tier = "T0" | "T1" | "T2" | "T3";
const TIERS: Tier[] = ["T0", "T1", "T2", "T3"];

type SpecCritic =
  | { status: "completed"; round: number; blockers: number; openDecisions: number }
  | { status: "not-run"; round: number; retried: boolean };
type NeedsHuman = { reqChanged: boolean; securityPath: boolean };
type St = Omit<DriverState, "humanApprovals"> & {
  humanApprovals: Record<string, boolean>;
  specCritic?: SpecCritic;
  specNeedsHuman?: NeedsHuman;
};

const state = (over: Partial<St> & { phase: DriverState["phase"] }): DriverState =>
  ({
    tier: "T2",
    guardians: { ok: true, missing: [] },
    humanApprovals: {},
    ...over,
  }) as DriverState;

const completed = (blockers: number, openDecisions: number, round = 1): SpecCritic => ({
  status: "completed",
  round,
  blockers,
  openDecisions,
});
const clean: NeedsHuman = { reqChanged: false, securityPath: false };

const SPAWN = (station: string) => ({ kind: "SPAWN_STATION", station });
const STOP = (stop: string) => ({ kind: "STOP_FOR_HUMAN", stop });
const MERGE = { kind: "MERGE_SPEC_PR" };

// ---------------------------------------------------------------- specified
test("[REQ-SPECKRIT-1] specified ohne Verdikt -> spec-critic, fuer jeden Tier", () => {
  for (const tier of TIERS) {
    expect(nextAction(state({ tier, phase: "specified" }))).toEqual(SPAWN("spec-critic"));
  }
});

test("[REQ-SPECKRIT-5] not-run, noch nicht wiederholt -> spec-critic noch einmal", () => {
  const s = state({ phase: "specified", specCritic: { status: "not-run", round: 1, retried: false } });
  expect(nextAction(s)).toEqual(SPAWN("spec-critic"));
});

test("[REQ-SPECKRIT-5] not-run nach der Wiederholung -> weiter mit spec-to-tests (der Stopp kommt bei spec-pr-open), keine Endlosschleife", () => {
  const s = state({ phase: "specified", specCritic: { status: "not-run", round: 1, retried: true } });
  expect(nextAction(s)).toEqual(SPAWN("spec-to-tests"));
});

test("[REQ-SPECKRIT-3] blocker in Runde 1 und 2 -> Rueckkante an specify", () => {
  for (const round of [1, 2]) {
    expect(nextAction(state({ phase: "specified", specCritic: completed(1, 0, round) }))).toEqual(SPAWN("specify"));
    expect(nextAction(state({ phase: "specified", specCritic: completed(4, 2, round) }))).toEqual(SPAWN("specify"));
  }
});

test("[REQ-SPECKRIT-3/4] Rundenlimit: blocker in Runde 3 (und darueber) -> weiter, keine dritte Rueckkante", () => {
  // Mutation 'Rundenlimit entfernt' macht genau diesen Test rot (specify statt spec-to-tests).
  for (const round of [3, 4, 9]) {
    expect(nextAction(state({ phase: "specified", specCritic: completed(2, 0, round) }))).toEqual(SPAWN("spec-to-tests"));
  }
});

test("[REQ-SPECKRIT-3] kein blocker -> weiter; offene Entscheidungen allein loesen keine Rueckkante aus", () => {
  expect(nextAction(state({ phase: "specified", specCritic: completed(0, 0) }))).toEqual(SPAWN("spec-to-tests"));
  expect(nextAction(state({ phase: "specified", specCritic: completed(0, 3) }))).toEqual(SPAWN("spec-to-tests"));
});

test("[REQ-SPECKRIT-1] spec-critic liegt zwischen specified und spec-to-tests, nicht dahinter: tests-written bleibt OPEN_SPEC_PR", () => {
  expect(nextAction(state({ phase: "tests-written" }))).toEqual({ kind: "OPEN_SPEC_PR" });
});

// ------------------------------------------------------------ spec-pr-open
test("[REQ-ENTSCHEID-4] Normalfall: sauberes Verdikt, keine REQ-Aenderung, kein Sicherheitspfad -> MERGE_SPEC_PR ohne humanApprovals, jeder Tier", () => {
  for (const tier of TIERS) {
    const s = state({ tier, phase: "spec-pr-open", specCritic: completed(0, 0), specNeedsHuman: clean });
    expect(nextAction(s)).toEqual(MERGE);
  }
});

test("[REQ-SPECKRIT-4] blocker nach Runde 3 halten die Kette nicht an: MERGE_SPEC_PR", () => {
  const s = state({ phase: "spec-pr-open", specCritic: completed(3, 0, 3), specNeedsHuman: clean });
  expect(nextAction(s)).toEqual(MERGE);
});

test("[REQ-ENTSCHEID-1] 1..5 offene Entscheidungen, ohne Antwort -> STOP decision (nicht spec-review)", () => {
  for (const n of [1, 2, 3, 4, 5]) {
    const s = state({ phase: "spec-pr-open", specCritic: completed(0, n), specNeedsHuman: clean });
    expect(nextAction(s), `n=${n}`).toEqual(STOP("decision"));
  }
});

test("[REQ-ENTSCHEID-1] decision-Stopp mit Approval 'decision' oder 'spec-review' -> MERGE_SPEC_PR", () => {
  for (const key of ["decision", "spec-review"]) {
    const s = state({
      phase: "spec-pr-open",
      specCritic: completed(0, 3),
      specNeedsHuman: clean,
      humanApprovals: { [key]: true },
    });
    expect(nextAction(s), key).toEqual(MERGE);
  }
});

test("[REQ-ENTSCHEID-1] Gegenprobe: eine fremde Approval (t3-merge) oeffnet den decision-Stopp nicht", () => {
  const s = state({
    phase: "spec-pr-open",
    specCritic: completed(0, 2),
    specNeedsHuman: clean,
    humanApprovals: { "t3-merge": true },
  });
  expect(nextAction(s)).toEqual(STOP("decision"));
});

test("[REQ-ENTSCHEID-1] changes-requested bei offener Entscheidung -> specify (Amend mit den Antworten)", () => {
  const s = state({
    phase: "spec-pr-open",
    reviewDecision: "changes-requested",
    specCritic: completed(0, 2),
    specNeedsHuman: clean,
  });
  expect(nextAction(s)).toEqual(SPAWN("specify"));
});

test("[REQ-ENTSCHEID-2] mehr als 5 offene Entscheidungen -> voller spec-review-Stopp, nicht decision", () => {
  for (const n of [6, 7, 20]) {
    const s = state({ phase: "spec-pr-open", specCritic: completed(0, n), specNeedsHuman: clean });
    expect(nextAction(s), `n=${n}`).toEqual(STOP("spec-review"));
  }
});

test("[REQ-ENTSCHEID-2] Gegenprobe: bei > 5 reicht die decision-Approval nicht; spec-review-Approval merged", () => {
  const mk = (humanApprovals: Record<string, boolean>) =>
    state({ phase: "spec-pr-open", specCritic: completed(0, 6), specNeedsHuman: clean, humanApprovals });
  expect(nextAction(mk({ decision: true }))).toEqual(STOP("spec-review"));
  expect(nextAction(mk({ "spec-review": true }))).toEqual(MERGE);
});

test("[REQ-ENTSCHEID-3] REQ geaendert/gestrichen -> spec-review, auch mit sauberem Verdikt, jeder Tier", () => {
  for (const tier of TIERS) {
    const s = state({
      tier,
      phase: "spec-pr-open",
      specCritic: completed(0, 0),
      specNeedsHuman: { reqChanged: true, securityPath: false },
    });
    expect(nextAction(s)).toEqual(STOP("spec-review"));
  }
});

test("[REQ-ENTSCHEID-3][REQ-SICHER-1] Sicherheitspfad -> spec-review, jeder Tier", () => {
  for (const tier of TIERS) {
    const s = state({
      tier,
      phase: "spec-pr-open",
      specCritic: completed(0, 0),
      specNeedsHuman: { reqChanged: false, securityPath: true },
    });
    expect(nextAction(s)).toEqual(STOP("spec-review"));
  }
});

test("[REQ-ENTSCHEID-3] REQ-Aenderung schlaegt decision: bei REQ geaendert + 3 offene Entscheidungen bleibt es spec-review, die decision-Approval genuegt nicht", () => {
  const mk = (humanApprovals: Record<string, boolean>) =>
    state({
      phase: "spec-pr-open",
      specCritic: completed(0, 3),
      specNeedsHuman: { reqChanged: true, securityPath: false },
      humanApprovals,
    });
  expect(nextAction(mk({}))).toEqual(STOP("spec-review"));
  expect(nextAction(mk({ decision: true }))).toEqual(STOP("spec-review"));
  expect(nextAction(mk({ "spec-review": true }))).toEqual(MERGE);
});

test("[REQ-SPECKRIT-5] ungueltiges Verdikt (not-run) -> spec-review, auch wenn specNeedsHuman sauber ist (fail-closed)", () => {
  // Mutation 'fail-closed bei ungueltigem Verdikt entfernt' macht diesen Test rot (MERGE_SPEC_PR).
  for (const retried of [false, true]) {
    const s = state({
      phase: "spec-pr-open",
      specCritic: { status: "not-run", round: 1, retried },
      specNeedsHuman: clean,
    });
    expect(nextAction(s), `retried=${retried}`).toEqual(STOP("spec-review"));
  }
  const approved = state({
    phase: "spec-pr-open",
    specCritic: { status: "not-run", round: 1, retried: true },
    specNeedsHuman: clean,
    humanApprovals: { "spec-review": true },
  });
  expect(nextAction(approved)).toEqual(MERGE);
});

test("[REQ-ENTSCHEID-3] specNeedsHuman fehlt -> spec-review (fail-closed), auch bei sauberem Verdikt", () => {
  const s = state({ phase: "spec-pr-open", specCritic: completed(0, 0) });
  expect(nextAction(s)).toEqual(STOP("spec-review"));
});

test("[REQ-SPECKRIT-5] specCritic fehlt in spec-pr-open (Altzustand) -> spec-review, auch mit sauberem specNeedsHuman", () => {
  expect(nextAction(state({ phase: "spec-pr-open", specNeedsHuman: clean }))).toEqual(STOP("spec-review"));
  expect(nextAction(state({ phase: "spec-pr-open" }))).toEqual(STOP("spec-review"));
});

test("[REQ-ENTSCHEID-3] jeder Stopp-Grund fuer spec-review: changes-requested geht trotzdem an specify (Rueckkante bleibt)", () => {
  const cases: Partial<St>[] = [
    { specCritic: completed(0, 0), specNeedsHuman: { reqChanged: true, securityPath: false } },
    { specCritic: completed(0, 0), specNeedsHuman: { reqChanged: false, securityPath: true } },
    { specCritic: { status: "not-run", round: 1, retried: true }, specNeedsHuman: clean },
    { specCritic: completed(0, 9), specNeedsHuman: clean },
    {},
  ];
  for (const c of cases) {
    const s = state({ phase: "spec-pr-open", reviewDecision: "changes-requested", ...c });
    expect(nextAction(s)).toEqual(SPAWN("specify"));
  }
});

test("[REQ-ENTSCHEID-4] Gegenprobe: ein 'spec-review'-Approval-Flag macht aus dem Normalfall nichts anderes (merged weiterhin)", () => {
  const s = state({
    phase: "spec-pr-open",
    specCritic: completed(0, 0),
    specNeedsHuman: clean,
    humanApprovals: { "spec-review": true },
  });
  expect(nextAction(s)).toEqual(MERGE);
});

test("[REQ-ABNAHME-2] Merge-Stopp fuer T2/T3 und Auto-Merge fuer T0/T1 bleiben unveraendert", () => {
  const mp = (tier: Tier, humanApprovals: Record<string, boolean> = {}) =>
    state({ tier, phase: "merge-pending", gateVerdict: "green", ready: true, humanApprovals } as Partial<St> & {
      phase: DriverState["phase"];
    });
  expect(nextAction(mp("T0"))).toEqual({ kind: "DONE" });
  expect(nextAction(mp("T1"))).toEqual({ kind: "DONE" });
  expect(nextAction(mp("T2"))).toEqual(STOP("merge-review"));
  expect(nextAction(mp("T3"))).toEqual(STOP("t3-merge"));
});
