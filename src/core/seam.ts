// Local test<->code seam result (#46, REQ-LOKAL-3). The executor runs `seam-check <repo> <slug> <testsCommit>`
// before OPEN_PR (never verify-unskip directly: that one checks the HEAD of <repo>, not the feature branch).
// seam-check checks out devloop/spec/<slug> into a temporary detached worktree, verifies that testsCommit is
// an ancestor, runs verify-unskip there and maps the outcome with seamFromVerifyUnskip. Fail-closed.

import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export type Seam = { status: "ok" } | { status: "violation" | "error"; detail: string };

export function seamFromVerifyUnskip(exitCode: number | null, stdout: string, stderr: string): Seam {
  const detail = [stdout.trim(), stderr.trim()].filter((x) => x !== "").join("\n");
  let parsed: { ok?: unknown; violations?: unknown } | undefined;
  try {
    const v: unknown = JSON.parse(stdout);
    if (v && typeof v === "object" && !Array.isArray(v)) parsed = v as { ok?: unknown; violations?: unknown };
  } catch {
    /* no JSON -> never ok */
  }
  // Fail-closed: only exit 0 AND ok:true is ok; exit 1 AND a non-empty violations array is a violation;
  // everything else (read error, exit 1 without violations, exit 0 with ok:false, no JSON) is an error.
  if (exitCode === 0 && parsed?.ok === true) return { status: "ok" };
  if (exitCode === 1 && Array.isArray(parsed?.violations) && parsed.violations.length > 0) {
    return { status: "violation", detail };
  }
  return { status: "error", detail: detail || `verify-unskip: exit ${exitCode}` };
}

const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const SLUG = /^[A-Za-z0-9][A-Za-z0-9._\/-]*$/;
const SHA = /^[0-9a-f]{7,64}$/i;

const git = (cwd: string, args: string[]): string =>
  execFileSync("git", ["-C", cwd, "--literal-pathspecs", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });

const err = (detail: string): Seam => ({ status: "error", detail });

/** Test files that testsCommit added or changed against its parent (root commit: all of its files). */
function testFilesOf(repo: string, testsCommit: string): string[] {
  const out = git(repo, ["diff-tree", "--root", "--no-commit-id", "--name-only", "-r", "-z", "--no-renames", testsCommit]);
  return out.split("\0").filter((f) => f !== "" && TEST_FILE.test(f));
}

export function runSeamCheck(input: { repo: string; slug: string; testsCommit: string }): Seam {
  const { repo, slug, testsCommit } = input;
  if (!SLUG.test(slug) || slug.includes("..") || slug.endsWith("/")) return err(`ungueltiger slug: ${JSON.stringify(slug)}`);
  if (!SHA.test(testsCommit)) return err(`ungueltiger testsCommit: ${JSON.stringify(testsCommit)}`);
  const branch = `devloop/spec/${slug}`;
  let tmp: string | undefined;
  let wt: string | undefined;
  try {
    try {
      git(repo, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}^{commit}`]);
    } catch {
      return err(`Feature-Branch ${branch} nicht gefunden`);
    }
    let changedTests: string[];
    try {
      git(repo, ["rev-parse", "--verify", "--quiet", `${testsCommit}^{commit}`]);
      changedTests = testFilesOf(repo, testsCommit);
    } catch (e) {
      return err(`testsCommit ${testsCommit} nicht lesbar: ${(e as Error).message}`);
    }
    tmp = mkdtempSync(join(tmpdir(), "devloop-seam-"));
    wt = join(tmp, "wt");
    try {
      git(repo, ["worktree", "add", "--detach", wt, `refs/heads/${branch}`]);
    } catch (e) {
      wt = undefined;
      return err(`Worktree fuer ${branch} nicht anlegbar: ${(e as Error).message}`);
    }
    try {
      git(wt, ["merge-base", "--is-ancestor", testsCommit, "HEAD"]);
    } catch {
      return err(`testsCommit ${testsCommit} ist kein Vorfahre von ${branch}`);
    }
    const cli = fileURLToPath(new URL("../cli/verify-unskip.js", import.meta.url));
    const r = spawnSync(process.execPath, [cli, wt, testsCommit, `devloop/${slug}`], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const stdout = r.stdout ?? "";
    const seam = seamFromVerifyUnskip(r.error ? null : r.status, stdout, r.stderr ?? "");
    if (seam.status !== "ok") return seam;
    // Fail-closed plausibility: testsCommit wrote managed tests, yet verify-unskip checked nothing -> it did not look.
    let parsed: { checked?: unknown; unmanaged?: unknown } = {};
    try {
      parsed = JSON.parse(stdout) as typeof parsed;
    } catch {
      /* seamFromVerifyUnskip already required valid JSON */
    }
    const checked = Array.isArray(parsed.checked) ? parsed.checked : [];
    const unmanaged = new Set(Array.isArray(parsed.unmanaged) ? (parsed.unmanaged as unknown[]) : []);
    const unseen = changedTests.filter((f) => !unmanaged.has(f));
    if (checked.length === 0 && unseen.length > 0) {
      return err(`verify-unskip meldet checked:[], obwohl testsCommit Testdateien geschrieben hat: ${unseen.join(", ")}`);
    }
    return seam;
  } catch (e) {
    return err((e as Error).message);
  } finally {
    if (wt) {
      try {
        git(repo, ["worktree", "remove", "--force", wt]);
      } catch {
        /* removed below */
      }
    }
    if (tmp) rmSync(tmp, { recursive: true, force: true });
    try {
      git(repo, ["worktree", "prune"]);
    } catch {
      /* best effort */
    }
  }
}
