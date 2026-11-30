// Local test<->code seam result (#46, REQ-LOKAL-3). The executor runs `seam-check <repo> <slug> <testsCommit>`
// before OPEN_PR (never verify-unskip directly: that one checks the HEAD of <repo>, not the feature branch).
// seam-check checks out devloop/spec/<slug> into a temporary detached worktree, verifies that testsCommit is
// an ancestor, runs verify-unskip there and maps the outcome with seamFromVerifyUnskip. Fail-closed.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isValidSlug } from "./slug.js";
export function seamFromVerifyUnskip(exitCode, stdout, stderr) {
    const detail = [stdout.trim(), stderr.trim()].filter((x) => x !== "").join("\n");
    let parsed;
    try {
        const v = JSON.parse(stdout);
        if (v && typeof v === "object" && !Array.isArray(v))
            parsed = v;
    }
    catch {
        /* no JSON -> never ok */
    }
    // Fail-closed: only exit 0 AND ok:true is ok; exit 1 AND a non-empty violations array is a violation;
    // everything else (read error, exit 1 without violations, exit 0 with ok:false, no JSON) is an error.
    if (exitCode === 0 && parsed?.ok === true)
        return { status: "ok" };
    if (exitCode === 1 && Array.isArray(parsed?.violations) && parsed.violations.length > 0) {
        return { status: "violation", detail };
    }
    return { status: "error", detail: detail || `verify-unskip: exit ${exitCode}` };
}
const SHA = /^[0-9a-f]{7,64}$/i;
const git = (cwd, args) => execFileSync("git", ["-C", cwd, "--literal-pathspecs", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
const err = (detail) => ({ status: "error", detail });
export function runSeamCheck(input) {
    const { repo, slug, testsCommit } = input;
    if (!isValidSlug(slug))
        return err(`ungueltiger slug: ${JSON.stringify(slug)}`);
    if (!SHA.test(testsCommit))
        return err(`ungueltiger testsCommit: ${JSON.stringify(testsCommit)}`);
    const branch = `devloop/spec/${slug}`;
    let tmp;
    let wt;
    try {
        try {
            git(repo, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}^{commit}`]);
        }
        catch {
            return err(`Feature-Branch ${branch} nicht gefunden`);
        }
        try {
            git(repo, ["rev-parse", "--verify", "--quiet", `${testsCommit}^{commit}`]);
        }
        catch {
            return err(`testsCommit ${testsCommit} nicht lesbar`);
        }
        tmp = mkdtempSync(join(tmpdir(), "devloop-seam-"));
        wt = join(tmp, "wt");
        try {
            git(repo, ["worktree", "add", "--detach", wt, `refs/heads/${branch}`]);
        }
        catch (e) {
            wt = undefined;
            return err(`Worktree fuer ${branch} nicht anlegbar: ${e.message}`);
        }
        try {
            git(wt, ["merge-base", "--is-ancestor", testsCommit, "HEAD"]);
        }
        catch {
            return err(`testsCommit ${testsCommit} ist kein Vorfahre von ${branch}`);
        }
        // verify-unskip reads the managed scope from the base (testsCommit); if .devloop/managed-tests.json is absent
        // there it falls back to the working tree, so implement could switch the seam off by touching it.
        let changed;
        try {
            changed = git(wt, ["diff", "--name-only", "-z", "--no-renames", testsCommit, "HEAD"]).split("\0");
        }
        catch (e) {
            return err(`Diff testsCommit..HEAD nicht lesbar: ${e.message}`);
        }
        if (changed.includes(".devloop/managed-tests.json"))
            return err("managed-tests.json nach testsCommit geändert");
        const cli = fileURLToPath(new URL("../cli/verify-unskip.js", import.meta.url));
        const r = spawnSync(process.execPath, [cli, wt, testsCommit, `devloop/${slug}`], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
        const stdout = r.stdout ?? "";
        return seamFromVerifyUnskip(r.error ? null : r.status, r.stdout ?? "", r.stderr ?? "");
    }
    catch (e) {
        return err(e.message);
    }
    finally {
        if (wt) {
            try {
                git(repo, ["worktree", "remove", "--force", wt]);
            }
            catch {
                /* removed below */
            }
        }
        if (tmp)
            rmSync(tmp, { recursive: true, force: true });
        try {
            git(repo, ["worktree", "prune"]);
        }
        catch {
            /* best effort */
        }
    }
}
