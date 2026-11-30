// CLI: local run state of a devloop run (#46, REQ-LOKAL-5).
//   run-state read  <repo> <slug>   -> stdout: the stored JSON; exit 1 if missing or invalid
//   run-state write <repo> <slug>   <- stdin: {"state":<DriverState>,"ledger"?:{},"specRounds"?:[]}; atomic (tmp + rename)
// Location: $(git rev-parse --git-common-dir)/devloop/<slug>.json (not in the repo, shared by all worktrees).

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseRunState, runStatePath, serializeRunState } from "../core/run-state.js";
import { readStdin } from "./_stdin.js";

const [, , cmd, repo, slug] = process.argv;
if ((cmd !== "read" && cmd !== "write") || !repo || !slug) {
  process.stderr.write("usage: run-state <read|write> <repo> <slug>\n");
  process.exit(64);
}
const die = (msg: string): never => {
  process.stderr.write(`run-state: ${msg}\n`);
  process.exit(1);
};

let path: string;
try {
  const common = execFileSync("git", ["-C", repo, "rev-parse", "--git-common-dir"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  path = runStatePath(resolve(repo, common), slug);
} catch (e) {
  die((e as Error).message);
  throw e;
}

if (cmd === "read") {
  try {
    const text = readFileSync(path, "utf8");
    parseRunState(text);
    process.stdout.write(text);
  } catch (e) {
    die(`${path}: ${(e as Error).message}`);
  }
} else {
  try {
    const input = JSON.parse(await readStdin()) as { state?: unknown; ledger?: Record<string, unknown>; specRounds?: unknown[] };
    const text = serializeRunState(input.state as never, { slug, ledger: input.ledger, specRounds: input.specRounds });
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.${process.pid}.tmp`;
    writeFileSync(tmp, text);
    renameSync(tmp, path);
  } catch (e) {
    die(`write ${path}: ${(e as Error).message}`);
  }
}
