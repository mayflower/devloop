// CLI: raw spec-critic output (stdin) -> validated, DERIVED verdict (#46, REQ-SPECKRIT-2/5).
// Usage: spec-critic-verdict --round <n>   (stdin: the critic's raw JSON text {"findings":[...]})
// Invalid output -> {"status":"not-run",...} with exit 0 (the driver retries once, then stops fail-closed).
import { parseSpecCriticOutput } from "../core/spec-critic.js";
import { readStdin } from "./_stdin.js";
const args = process.argv.slice(2);
const i = args.indexOf("--round");
const round = i >= 0 ? Number(args[i + 1]) : NaN;
if (!Number.isInteger(round) || round < 1) {
    process.stderr.write("usage: spec-critic-verdict --round <n>   (stdin: raw critic output)\n");
    process.exit(64);
}
process.stdout.write(JSON.stringify(parseSpecCriticOutput(await readStdin(), round)) + "\n");
