// CLI: local test<->code seam check before OPEN_PR (#46, REQ-LOKAL-3).
// Usage: seam-check <repo> <slug> <testsCommit>
// Checks out devloop/spec/<slug> into a temporary detached worktree (verify-unskip looks at HEAD, so the
// repo's own HEAD must never decide), requires testsCommit as ancestor, runs verify-unskip there.
// stdout = seam JSON ({"status":"ok"} | {"status":"violation"|"error","detail":...}); exit 0 only for ok.
import { runSeamCheck } from "../core/seam.js";
const [, , repo, slug, testsCommit] = process.argv;
if (!repo || !slug || !testsCommit) {
    process.stderr.write("usage: seam-check <repo> <slug> <testsCommit>\n");
    process.exit(64);
}
const seam = runSeamCheck({ repo, slug, testsCommit });
process.stdout.write(JSON.stringify(seam) + "\n");
process.exit(seam.status === "ok" ? 0 : 1);
