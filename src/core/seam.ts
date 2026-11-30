// Local test<->code seam result (#46, REQ-LOKAL-3). The executor runs
//   verify-unskip <repo> <testsCommit> devloop/<slug>
// before OPEN_PR and maps its outcome here. Anything but a clean exit 0 blocks the PR: exit 1 is a
// violation (or a read error that verify-unskip itself reports as exit 1), every other outcome is an error.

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
