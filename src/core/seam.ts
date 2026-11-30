// Local test<->code seam result (#46, REQ-LOKAL-3). The executor runs
//   verify-unskip <repo> <testsCommit> devloop/<slug>
// before OPEN_PR and maps its outcome here. Anything but a clean exit 0 blocks the PR: exit 1 is a
// violation (or a read error that verify-unskip itself reports as exit 1), every other outcome is an error.

export type Seam = { status: "ok" } | { status: "violation" | "error"; detail: string };

export function seamFromVerifyUnskip(exitCode: number | null, stdout: string, stderr: string): Seam {
  const detail = [stdout.trim(), stderr.trim()].filter((x) => x !== "").join("\n");
  if (exitCode === 0) return { status: "ok" };
  if (exitCode === 1) return { status: "violation", detail: detail || "verify-unskip: exit 1" };
  return { status: "error", detail: detail || `verify-unskip: exit ${exitCode}` };
}
