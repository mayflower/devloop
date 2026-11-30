// #46 REQ-LOKAL-3 (Blocker B1): seam-check <repo> <slug> <testsCommit> prueft die Trennung im ECHTEN Ablauf.
//   devloop/spec/<slug>: spec-to-tests-Commit (= testsCommit); devloop/<slug>: implement; --no-ff-Merge von
//   devloop/<slug> nach devloop/spec/<slug>. Der Check muss auf dem Stand von devloop/spec/<slug> laufen (temporaerer
//   detached Worktree), egal welcher Branch im <repo> ausgecheckt ist, und den Worktree immer wieder entfernen.
import { test, expect, beforeEach, afterEach } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const cli = resolve(dirname(fileURLToPath(import.meta.url)), "../../dist/cli/seam-check.js");

let repo: string;
const dirs: string[] = [];
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" },
  }).trim();
const commit = (cwd: string, m: string) => git(cwd, "-c", "commit.gpgsign=false", "commit", "-q", "-m", m);

const SKIPPED = `import { test, expect } from "vitest";
test.skip("REQ-A-1 works", () => { expect(thing()).toBe(42); });
`;
const UNSKIPPED = SKIPPED.replace("test.skip(", "test(");
const TAMPERED = UNSKIPPED.replace("toBe(42)", "toBe(0)");
let testsCommit: string;

// Baut den echten Ablauf; implTest = Inhalt von a.test.ts im implement-Commit. Danach steht <repo> auf `checkedOut`.
function build(implTest: string, checkedOut = "main"): void {
  repo = realpathSync(mkdtempSync(join(tmpdir(), "devloop-seamcheck-")));
  dirs.push(repo);
  git(repo, "init", "-q", "-b", "main");
  writeFileSync(join(repo, "README.md"), "x\n");
  git(repo, "add", "-A");
  commit(repo, "init");
  git(repo, "checkout", "-q", "-b", "devloop/spec/foo");
  writeFileSync(join(repo, "a.test.ts"), SKIPPED);
  writeFileSync(join(repo, "spec.md"), "# foo\n");
  git(repo, "add", "-A");
  commit(repo, "spec-to-tests");
  testsCommit = git(repo, "rev-parse", "HEAD");
  git(repo, "checkout", "-q", "-b", "devloop/foo");
  writeFileSync(join(repo, "a.test.ts"), implTest);
  writeFileSync(join(repo, "impl.ts"), "export const thing = () => 42;\n");
  git(repo, "add", "-A");
  commit(repo, "implement");
  git(repo, "checkout", "-q", "devloop/spec/foo");
  git(repo, "merge", "--no-ff", "-q", "-m", "merge impl", "devloop/foo");
  git(repo, "checkout", "-q", checkedOut);
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

const wtList = (cwd: string) => git(cwd, "worktree", "list", "--porcelain");
function check(cwd = repo, commitArg = testsCommit) {
  const before = wtList(cwd);
  const r = spawnSync("node", [cli, cwd, "foo", commitArg], { encoding: "utf8" });
  let out: any;
  try {
    out = JSON.parse(r.stdout);
  } catch {
    out = undefined;
  }
  return { r, out, worktreesUnchanged: wtList(cwd) === before };
}

test("[REQ-LOKAL-3] (a) Haupt-Checkout steht auf main, Assert geaendert -> nie ok (Exit != 0, status violation)", () => {
  build(TAMPERED, "main");
  const { r, out } = check();
  expect(r.status).not.toBe(0);
  expect(out?.status).toBe("violation");
  expect(out.detail).toContain("a.test.ts");
});

test("[REQ-LOKAL-3] (b) Assert geaendert, aufgerufen aus dem impl-Worktree (devloop/foo) -> nie ok", () => {
  build(TAMPERED, "main");
  const wt = join(mkdtempSync(join(tmpdir(), "devloop-seamcheck-wt-")), "impl");
  dirs.push(dirname(wt));
  git(repo, "worktree", "add", "-q", wt, "devloop/foo");
  const { r, out } = check(wt);
  expect(r.status).not.toBe(0);
  expect(out?.status).toBe("violation");
});

test("[REQ-LOKAL-3] (c) nur .skip entfernt -> ok, egal welcher Branch im <repo> ausgecheckt ist", () => {
  for (const branch of ["main", "devloop/foo", "devloop/spec/foo"]) {
    build(UNSKIPPED, branch);
    const { r, out } = check();
    expect(r.status, branch).toBe(0);
    expect(out, branch).toMatchObject({ status: "ok" });
  }
});

test("[REQ-LOKAL-3] (d) testsCommit ist kein Vorfahre von devloop/spec/<slug> -> error, nie ok", () => {
  build(UNSKIPPED, "main");
  git(repo, "checkout", "-q", "-b", "other", "main");
  writeFileSync(join(repo, "o.txt"), "o\n");
  git(repo, "add", "-A");
  commit(repo, "unrelated");
  const stranger = git(repo, "rev-parse", "HEAD");
  git(repo, "checkout", "-q", "main");
  const { r, out } = check(repo, stranger);
  expect(r.status).not.toBe(0);
  expect(out?.status).toBe("error");
});

test("[REQ-LOKAL-3] (d2) testsCommit nicht aufloesbar -> error", () => {
  build(UNSKIPPED, "main");
  const { r, out } = check(repo, "0000000000000000000000000000000000000000");
  expect(r.status).not.toBe(0);
  expect(out?.status).toBe("error");
});

test("[REQ-LOKAL-3] (d3) devloop/spec/<slug> existiert nicht -> error", () => {
  build(UNSKIPPED, "main");
  const r = spawnSync("node", [cli, repo, "gibtsnicht", testsCommit], { encoding: "utf8" });
  expect(r.status).not.toBe(0);
  expect(JSON.parse(r.stdout).status).toBe("error");
});

test("[REQ-LOKAL-3] (e) nach dem Lauf existiert kein zusaetzlicher Worktree: bei ok, Verletzung und error", () => {
  build(UNSKIPPED, "main");
  expect(check().worktreesUnchanged).toBe(true);
  build(TAMPERED, "main");
  expect(check().worktreesUnchanged).toBe(true);
  build(UNSKIPPED, "main");
  expect(check(repo, "0000000000000000000000000000000000000000").worktreesUnchanged).toBe(true);
});

test("[REQ-LOKAL-3] ein neuer verwalteter Test im implement-Commit (nicht von testsCommit) -> violation", () => {
  build(UNSKIPPED, "main");
  git(repo, "checkout", "-q", "devloop/spec/foo");
  writeFileSync(join(repo, "b.test.ts"), SKIPPED);
  git(repo, "add", "-A");
  commit(repo, "sneaked test file after the merge");
  git(repo, "checkout", "-q", "main");
  const { r, out } = check();
  expect(r.status).not.toBe(0);
  expect(out?.status).toBe("violation");
});

test("[REQ-LOKAL-3] Gegenprobe: ein weiterer Code-only-Commit auf devloop/spec/<slug> nach dem Merge -> weiter ok", () => {
  build(UNSKIPPED, "main");
  git(repo, "checkout", "-q", "devloop/spec/foo");
  writeFileSync(join(repo, "more.ts"), "export const m = 1;\n");
  git(repo, "add", "-A");
  commit(repo, "code only");
  git(repo, "checkout", "-q", "main");
  expect(check().out).toMatchObject({ status: "ok" });
});

test("[REQ-LOKAL-3] ohne Argumente -> Exit != 0 (nie ok)", () => {
  const r = spawnSync("node", [cli], { encoding: "utf8" });
  expect(r.status).not.toBe(0);
});

// ---- Runde 2: managed-tests.json darf vom implement-Commit nicht eingefuehrt/aufgeweicht werden ----
function buildFiles(testsFiles: Record<string, string>, implFiles: Record<string, string>): void {
  repo = realpathSync(mkdtempSync(join(tmpdir(), "devloop-seamcheck-")));
  dirs.push(repo);
  git(repo, "init", "-q", "-b", "main");
  writeFileSync(join(repo, "README.md"), "x\n");
  git(repo, "add", "-A");
  commit(repo, "init");
  git(repo, "checkout", "-q", "-b", "devloop/spec/foo");
  const put = (files: Record<string, string>) => {
    for (const [p, c] of Object.entries(files)) {
      mkdirSync(dirname(join(repo, p)), { recursive: true });
      writeFileSync(join(repo, p), c);
    }
  };
  put({ "a.test.ts": SKIPPED, "spec.md": "# foo\n", ...testsFiles });
  git(repo, "add", "-A");
  commit(repo, "spec-to-tests");
  testsCommit = git(repo, "rev-parse", "HEAD");
  git(repo, "checkout", "-q", "-b", "devloop/foo");
  put({ "impl.ts": "export const thing = () => 42;\n", ...implFiles });
  git(repo, "add", "-A");
  commit(repo, "implement");
  git(repo, "checkout", "-q", "devloop/spec/foo");
  git(repo, "merge", "--no-ff", "-q", "-m", "merge impl", "devloop/foo");
  git(repo, "checkout", "-q", "main");
}

test("[REQ-LOKAL-3] managed-tests.json erst im implement-Commit (testsCommit hatte keine) + Assert geaendert -> nie ok", () => {
  buildFiles({}, { ".devloop/managed-tests.json": JSON.stringify(["nothing/**/*.test.ts"]), "a.test.ts": TAMPERED });
  const { r, out } = check();
  expect(r.status).not.toBe(0);
  expect(out?.status === "ok").toBe(false);
  expect(["error", "violation"]).toContain(out?.status);
});

test("[REQ-LOKAL-3] Gegenprobe: managed-tests.json schon im testsCommit, implement aendert sie nicht, nur .skip entfernt -> ok", () => {
  buildFiles({ ".devloop/managed-tests.json": JSON.stringify(["**/*.test.ts"]) }, { "a.test.ts": UNSKIPPED });
  const { r, out } = check();
  expect(r.status).toBe(0);
  expect(out).toMatchObject({ status: "ok" });
});

test("[REQ-LOKAL-3] managed-tests.json im testsCommit, implement weicht sie auf und aendert einen Assert -> nie ok", () => {
  buildFiles(
    { ".devloop/managed-tests.json": JSON.stringify(["**/*.test.ts"]) },
    { ".devloop/managed-tests.json": JSON.stringify(["nothing/**/*.test.ts"]), "a.test.ts": TAMPERED },
  );
  const { r, out } = check();
  expect(r.status).not.toBe(0);
  expect(out?.status === "ok").toBe(false);
});

// ---- Slug-Regel: run-state und seam-check lehnen dieselben Slugs ab ----
test("[REQ-LOKAL-5] Slug 'a/b' (und weitere Pfadtricks) wird von run-state UND seam-check abgelehnt", () => {
  build(UNSKIPPED, "main");
  const runState = resolve(dirname(fileURLToPath(import.meta.url)), "../../dist/cli/run-state.js");
  const state = JSON.stringify({
    slug: "a/b", tier: "T2", guardians: { ok: true, missing: [] }, phase: "implemented", humanApprovals: {}, testsCommit, ledger: {},
  });
  for (const slug of ["a/b", "../x", "..", "a\\b"]) {
    const sc = spawnSync("node", [cli, repo, slug, testsCommit], { encoding: "utf8" });
    expect(sc.status, `seam-check ${slug}`).not.toBe(0);
    for (const sub of ["read", "write"]) {
      const rs = spawnSync("node", [runState, sub, repo, slug], { encoding: "utf8", input: state });
      expect(rs.status, `run-state ${sub} ${slug}`).not.toBe(0);
    }
  }
  // Gegenprobe: ein gueltiger Slug wird akzeptiert (write -> 0)
  const okState = state.replace('"a/b"', '"foo"');
  expect(spawnSync("node", [runState, "write", repo, "foo"], { encoding: "utf8", input: okState }).status).toBe(0);
});

// ---- REQ-LOKAL-2: testsCommit nach der LETZTEN Test-Station (bei twinEnabled spec-to-twin) ----
function buildTwin(): { specToTests: string; twin: string } {
  repo = realpathSync(mkdtempSync(join(tmpdir(), "devloop-seamcheck-")));
  dirs.push(repo);
  git(repo, "init", "-q", "-b", "main");
  writeFileSync(join(repo, "README.md"), "x\n");
  git(repo, "add", "-A");
  commit(repo, "init");
  git(repo, "checkout", "-q", "-b", "devloop/spec/foo");
  writeFileSync(join(repo, "a.test.ts"), SKIPPED);
  writeFileSync(join(repo, "spec.md"), "# foo\n");
  git(repo, "add", "-A");
  commit(repo, "spec-to-tests");
  const specToTests = git(repo, "rev-parse", "HEAD");
  mkdirSync(join(repo, "twin"), { recursive: true });
  writeFileSync(join(repo, "twin/inv.test.ts"), SKIPPED.replace("REQ-A-1", "REQ-A-2"));
  git(repo, "add", "-A");
  commit(repo, "spec-to-twin: invariants (skipped)");
  const twin = git(repo, "rev-parse", "HEAD");
  git(repo, "checkout", "-q", "-b", "devloop/foo");
  writeFileSync(join(repo, "a.test.ts"), UNSKIPPED);
  writeFileSync(join(repo, "twin/inv.test.ts"), SKIPPED.replace("REQ-A-1", "REQ-A-2").replace("test.skip(", "test("));
  writeFileSync(join(repo, "impl.ts"), "export const thing = () => 42;\n");
  git(repo, "add", "-A");
  commit(repo, "implement: unskip both");
  git(repo, "checkout", "-q", "devloop/spec/foo");
  git(repo, "merge", "--no-ff", "-q", "-m", "merge impl", "devloop/foo");
  git(repo, "checkout", "-q", "main");
  return { specToTests, twin };
}

test("[REQ-LOKAL-2] twinEnabled: testsCommit = Twin-Commit (letzte Test-Station), implement entfernt nur .skip in beiden -> ok", () => {
  const { twin } = buildTwin();
  const { r, out } = check(repo, twin);
  expect(r.status).toBe(0);
  expect(out).toMatchObject({ status: "ok" });
});

test("[REQ-LOKAL-2] Gegenprobe: testsCommit = spec-to-tests-Commit (zu frueh) -> violation: die Twin-Testdatei zaehlt als neu (zeigt, warum der Zeitpunkt zaehlt)", () => {
  const { specToTests } = buildTwin();
  const { r, out } = check(repo, specToTests);
  expect(r.status).not.toBe(0);
  expect(out?.status).toBe("violation");
  expect(out.detail).toContain("inv.test.ts");
});
