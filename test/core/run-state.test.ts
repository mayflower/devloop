// #46 REQ-LOKAL-5: Laufzustand unter $(git rev-parse --git-common-dir)/devloop/<slug>.json.
// Kern-Helfer (src/core/run-state.ts) und CLI (dist/cli/run-state.js) gegen echte Git-Repos.
import { test, expect, beforeEach, afterEach } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { parseRunState, runStatePath, serializeRunState } from "../../src/core/run-state.js";

const cli = resolve(dirname(fileURLToPath(import.meta.url)), "../../dist/cli/run-state.js");

// Form (Schnitt v2 laesst sie offen, siehe Bericht): flach = DriverState + slug + ledger; testsCommit liegt im DriverState.
const STATE = {
  slug: "foo",
  tier: "T2",
  guardians: { ok: true, missing: [] },
  phase: "implemented",
  humanApprovals: { decision: true },
  testsCommit: "abc1234def5678",
  specCritic: { status: "completed", round: 2, blockers: 0, openDecisions: 0 },
  ledger: {},
};

let repo: string;
const dirs: string[] = [];
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" },
  }).trim();

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "devloop-runstate-"));
  dirs.push(repo);
  git(repo, "init", "-q", "-b", "main");
  writeFileSync(join(repo, "README.md"), "x\n");
  git(repo, "add", "-A");
  git(repo, "-c", "commit.gpgsign=false", "commit", "-q", "-m", "init");
});
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

const run = (args: string[], input = "", cwd?: string) =>
  spawnSync("node", [cli, ...args], { encoding: "utf8", input, cwd });
const commonDir = (cwd: string) => realpathSync(resolve(cwd, git(cwd, "rev-parse", "--git-common-dir")));
const text = (x: unknown) => (typeof x === "string" ? x : JSON.stringify(x));

// ------------------------------------------------------------------ Kern
test("[REQ-LOKAL-5] runStatePath legt die Datei unter <gitCommonDir>/devloop/<slug>.json ab", () => {
  const p = runStatePath("/x/repo/.git", "foo");
  expect(p).toBe("/x/repo/.git/devloop/foo.json");
});

test("[REQ-LOKAL-5] runStatePath: Slug mit Pfadtrick wird abgelehnt oder bleibt unter devloop/ (kein Ausbruch)", () => {
  for (const slug of ["../evil", "a/b", "..", ""]) {
    let p: string | undefined;
    try {
      p = runStatePath("/x/repo/.git", slug);
    } catch {
      continue; // Ablehnen ist in Ordnung
    }
    expect(resolve(p as string).startsWith("/x/repo/.git/devloop/"), slug).toBe(true);
    expect(resolve(p as string)).not.toBe(resolve("/x/repo/.git/devloop/"));
  }
});

test("[REQ-LOKAL-5] serialize -> parse ist verlustfrei fuer Zustand, testsCommit, Ledger und Slug", () => {
  const t = text(serializeRunState(STATE as never, { slug: "foo", ledger: {}, testsCommit: "abc1234def5678" } as never));
  const parsed = parseRunState(t) as unknown;
  const j = JSON.stringify(parsed);
  for (const must of ["foo", "abc1234def5678", "implemented", "T2"]) expect(j).toContain(must);
});

test("[REQ-LOKAL-5] parseRunState: ungueltig -> Fehler, nie ein stilles Default", () => {
  const bad: unknown[] = [
    "kein json",
    "",
    "null",
    "[]",
    "{}",
    { ...STATE, phase: "spec-pr-open-gibts-nicht" },
    { ...STATE, phase: undefined },
    { ...STATE, tier: "T9" },
    { ...STATE, guardians: undefined },
    { ...STATE, humanApprovals: "ja" },
    { ...STATE, testsCommit: 42 },
    { ...STATE, slug: undefined },
  ];
  for (const b of bad) expect(() => parseRunState(text(b)), JSON.stringify(b)).toThrow();
});

// ------------------------------------------------------------------ CLI
test("[REQ-LOKAL-5] write legt die Datei unter dem git-common-dir an, read liest sie identisch", () => {
  const w = run(["write", repo, "foo"], JSON.stringify(STATE));
  expect(w.status).toBe(0);
  const file = join(commonDir(repo), "devloop", "foo.json");
  expect(existsSync(file)).toBe(true);
  const r = run(["read", repo, "foo"]);
  expect(r.status).toBe(0);
  expect(JSON.parse(r.stdout)).toMatchObject({ phase: "implemented", testsCommit: "abc1234def5678", tier: "T2" });
});

test("[REQ-LOKAL-5] die Datei liegt nicht im Repo (git status sauber, kein Pfad im Arbeitsbaum)", () => {
  run(["write", repo, "foo"], JSON.stringify(STATE));
  expect(git(repo, "status", "--porcelain")).toBe("");
});

test("[REQ-LOKAL-5] fuer alle Worktrees sichtbar: write im Worktree, read im Hauptrepo und umgekehrt", () => {
  const wt = join(mkdtempSync(join(tmpdir(), "devloop-runstate-wt-")), "wt");
  dirs.push(dirname(wt));
  git(repo, "worktree", "add", "-q", "-b", "devloop/spec/foo", wt);
  expect(run(["write", wt, "foo"], JSON.stringify(STATE)).status).toBe(0);
  const fromMain = run(["read", repo, "foo"]);
  expect(fromMain.status).toBe(0);
  expect(JSON.parse(fromMain.stdout).testsCommit).toBe("abc1234def5678");
  expect(run(["write", repo, "bar"], JSON.stringify({ ...STATE, slug: "bar", phase: "gated" })).status).toBe(0);
  expect(JSON.parse(run(["read", wt, "bar"]).stdout).phase).toBe("gated");
});

test("[REQ-LOKAL-5] read ohne Datei -> Exit 1 (kein stilles Default)", () => {
  const r = run(["read", repo, "gibt-es-nicht"]);
  expect(r.status).toBe(1);
  expect(r.stdout.trim()).toBe("");
});

test("[REQ-LOKAL-5] read bei beschaedigter Datei -> Exit 1", () => {
  mkdirSync(join(commonDir(repo), "devloop"), { recursive: true });
  writeFileSync(join(commonDir(repo), "devloop", "foo.json"), "{kaputt");
  expect(run(["read", repo, "foo"]).status).toBe(1);
});

test("[REQ-LOKAL-5] read bei Datei mit ungueltigem Zustand (unbekannte Phase) -> Exit 1", () => {
  mkdirSync(join(commonDir(repo), "devloop"), { recursive: true });
  writeFileSync(join(commonDir(repo), "devloop", "foo.json"), JSON.stringify({ ...STATE, phase: "nirgendwo" }));
  expect(run(["read", repo, "foo"]).status).toBe(1);
});

test("[REQ-LOKAL-5] write mit ungueltiger stdin -> Exit 1 und eine bestehende gute Datei bleibt unveraendert", () => {
  expect(run(["write", repo, "foo"], JSON.stringify(STATE)).status).toBe(0);
  const file = join(commonDir(repo), "devloop", "foo.json");
  const before = readFileSync(file, "utf8");
  for (const bad of ["kein json", "{}", JSON.stringify({ ...STATE, phase: "x" })]) {
    expect(run(["write", repo, "foo"], bad).status, bad).toBe(1);
    expect(readFileSync(file, "utf8")).toBe(before);
  }
});

test("[REQ-LOKAL-5] write ist atomar: nach dem Schreiben bleibt keine Temp-Datei im Verzeichnis, Ueberschreiben liefert gueltiges JSON", () => {
  for (const phase of ["implemented", "gated", "critiqued"]) {
    expect(run(["write", repo, "foo"], JSON.stringify({ ...STATE, phase })).status).toBe(0);
    const dir = join(commonDir(repo), "devloop");
    expect(readdirSync(dir)).toEqual(["foo.json"]);
    expect(JSON.parse(readFileSync(join(dir, "foo.json"), "utf8")).phase).toBe(phase);
  }
});

test("[REQ-LOKAL-5] CLI ohne Unterbefehl oder mit unbekanntem Unterbefehl -> Exit ungleich 0", () => {
  expect(run([]).status).not.toBe(0);
  expect(run(["frobnicate", repo, "foo"]).status).not.toBe(0);
});
