// CLI: does a human have to see this spec PR? (#46, REQ-ENTSCHEID-3, REQ-SICHER-1)
// stdin JSON: { repo, baseRef, specPath, diffPaths? } -> { reqChanged, securityPath, securityHits, delta, globsSource }
// Exit 64 on unusable input, exit 1 when the base cannot be read (stderr names ref and path).

import { specReviewNeed } from "../core/spec-review-need.js";
import { readStdin } from "./_stdin.js";

let input: { repo?: unknown; baseRef?: unknown; specPath?: unknown; diffPaths?: unknown } = {};
try {
  input = JSON.parse(await readStdin());
} catch {
  /* falls through to the usage error */
}
const { repo, baseRef, specPath, diffPaths } = input;
if (
  typeof repo !== "string" ||
  typeof baseRef !== "string" ||
  typeof specPath !== "string" ||
  (diffPaths !== undefined && !(Array.isArray(diffPaths) && diffPaths.every((p) => typeof p === "string")))
) {
  process.stderr.write("usage: stdin JSON {repo, baseRef, specPath, diffPaths?: string[]}\n");
  process.exit(64);
}
try {
  const out = specReviewNeed({ repo, baseRef, specPath, diffPaths: diffPaths as string[] | undefined });
  process.stdout.write(JSON.stringify(out) + "\n");
} catch (e) {
  process.stderr.write(`spec-review-need: cannot read ${specPath} (working tree) or @ ${baseRef}: ${(e as Error).message}\n`);
  process.exit(1);
}
