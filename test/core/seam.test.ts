// #46 REQ-LOKAL-2/3: lokale Trennungspruefung vor OPEN_PR. seamFromVerifyUnskip uebersetzt das Ergebnis von
// `verify-unskip <repo> <testsCommit> devloop/<slug>` in den DriverState.seam. Hier gegen ECHTE Git-Repos und
// das echte CLI (dist/cli/verify-unskip.js), nicht gegen erfundene Ausgaben.
import { test, expect, beforeEach, afterEach } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { seamFromVerifyUnskip } from "../../src/core/seam.js";

const cli = resolve(dirname(fileURLToPath(import.meta.url)), "../../dist/cli/verify-unskip.js");

let repo: string;
const git = (...args: string[]) =>
  execFileSync("git", ["-C", repo, ...args], {
    encoding: "utf8",
    env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" },
  }).trim();
const commit = (m: string) => git("-c", "commit.gpgsign=false", "commit", "-q", "-m", m);

const SKIPPED = `import { test, expect } from "vitest";
test.skip("REQ-A-1 works", () => { expect(thing()).toBe(42); });
`;
let testsCommit: string;

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "devloop-seam-"));
  git("init", "-q", "-b", "main");
  writeFileSync(join(repo, "README.md"), "x\n");
  git("add", "-A");
  commit("init");
  // Lokale Kette: Branch devloop/spec/foo, spec-to-tests-Commit = testsCommit (REQ-LOKAL-2).
  git("checkout", "-q", "-b", "devloop/spec/foo");
  mkdirSync(join(repo, "specs/foo"), { recursive: true });
  writeFileSync(join(repo, "specs/foo/spec.md"), "# foo\n");
  writeFileSync(join(repo, "a.test.ts"), SKIPPED);
  git("add", "-A");
  commit("spec-to-tests: skipped tests");
  testsCommit = git("rev-parse", "HEAD");
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

// Wie der Executor es tut: verify-unskip gegen testsCommit, Ergebnis an den Helfer.
const seam = (base = testsCommit) => {
  const r = spawnSync("node", [cli, repo, base, "devloop/foo"], { encoding: "utf8" });
  return { r, seam: seamFromVerifyUnskip(r.status ?? -1, r.stdout, r.stderr) };
};

test("[REQ-LOKAL-3] nur .skip entfernt (Code dazu) -> seam ok", () => {
  writeFileSync(join(repo, "a.test.ts"), SKIPPED.replace("test.skip(", "test("));
  writeFileSync(join(repo, "impl.ts"), "export const thing = () => 42;\n");
  git("add", "-A");
  commit("implement: unskip + code");
  const { seam: s } = seam();
  expect(s).toEqual({ status: "ok" });
});

test("[REQ-LOKAL-3] geaenderter Assert -> violation, detail nennt die Datei (kein OPEN_PR)", () => {
  writeFileSync(join(repo, "a.test.ts"), SKIPPED.replace("test.skip(", "test(").replace("toBe(42)", "toBe(0)"));
  git("add", "-A");
  commit("implement: tamper");
  const { r, seam: s } = seam();
  expect(r.status).toBe(1);
  expect(s.status).toBe("violation");
  expect((s as { detail: string }).detail).toContain("a.test.ts");
});

test("[REQ-LOKAL-3] geloeschter Test und zusaetzlich hinzugefuegtes .skip -> violation", () => {
  writeFileSync(join(repo, "a.test.ts"), SKIPPED.replace("test.skip(", "test(") + 'test.skip("REQ-A-2", () => {});\n');
  git("add", "-A");
  commit("implement: sneak a skip");
  expect(seam().seam.status).toBe("violation");
});

test("[REQ-LOKAL-3] neue verwaltete Testdatei im Implement-Stand -> violation", () => {
  writeFileSync(join(repo, "b.test.ts"), SKIPPED);
  git("add", "-A");
  commit("implement: new test file");
  expect(seam().seam.status).toBe("violation");
});

test("[REQ-LOKAL-3] Lesefehler (testsCommit nicht aufloesbar) -> error, nie ok", () => {
  writeFileSync(join(repo, "a.test.ts"), SKIPPED.replace("test.skip(", "test("));
  git("add", "-A");
  commit("implement");
  const { r, seam: s } = seam("0000000000000000000000000000000000000000");
  expect(r.status).not.toBe(0);
  expect(s.status).toBe("error");
  expect(typeof (s as { detail: string }).detail).toBe("string");
});

test("[REQ-LOKAL-3] Gegenprobe: ein Commit nach testsCommit, der die Tests nicht anruehrt -> seam ok (kein pauschales violation)", () => {
  writeFileSync(join(repo, "impl.ts"), "export const x = 1;\n");
  git("add", "-A");
  commit("implement: code only");
  expect(seam().seam).toEqual({ status: "ok" });
});

// ------------------------------------------------- reine Abbildung (Exit-Code-Tabelle)
test("[REQ-LOKAL-3] Abbildung: Exit 0 -> ok; Exit 1 mit violations -> violation; alles andere -> error", () => {
  const viol = JSON.stringify({ ok: false, violations: [{ file: "a.test.ts", reason: "changed" }] });
  expect(seamFromVerifyUnskip(0, JSON.stringify({ ok: true }), "")).toEqual({ status: "ok" });
  const v = seamFromVerifyUnskip(1, viol, "");
  expect(v.status).toBe("violation");
  expect((v as { detail: string }).detail).toContain("a.test.ts");
  for (const [code, out, err] of [
    [1, "", "verify-unskip: cannot read base"],
    [2, viol, ""],
    [64, "", "usage"],
    [127, "", "node: not found"],
    [-1, "", ""],
  ] as const) {
    const e = seamFromVerifyUnskip(code, out, err);
    expect(e.status, `${code}`).toBe("error");
  }
});

test("[REQ-LOKAL-3] Abbildung: Exit 0, aber ok:false in der Ausgabe -> nie ok (fail-closed)", () => {
  const s = seamFromVerifyUnskip(0, JSON.stringify({ ok: false, violations: [{ file: "a.test.ts", reason: "x" }] }), "");
  expect(s.status).not.toBe("ok");
});
