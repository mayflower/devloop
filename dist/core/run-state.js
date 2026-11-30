// Local run state (#46, REQ-LOKAL-5): DriverState + ledger + spec-critic rounds, stored by the executor
// after every step under $(git rev-parse --git-common-dir)/devloop/<slug>.json (outside the repo, shared
// by all worktrees). Invalid content is an error, never a silent default.
import { join } from "node:path";
import { PHASES } from "./driver.js";
export class RunStateError extends Error {
}
const SLUG = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const TIERS = ["T0", "T1", "T2", "T3"];
export function assertSlug(slug) {
    if (!SLUG.test(slug) || slug.includes(".."))
        throw new RunStateError(`ungueltiger slug: ${JSON.stringify(slug)}`);
}
export function runStatePath(gitCommonDir, slug) {
    assertSlug(slug);
    return join(gitCommonDir, "devloop", `${slug}.json`);
}
const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
function validateState(st) {
    if (typeof st.tier !== "string" || !TIERS.includes(st.tier))
        throw new RunStateError("tier ungueltig");
    const g = st.guardians;
    if (!isObj(g) || typeof g.ok !== "boolean" || !Array.isArray(g.missing) || !g.missing.every((m) => typeof m === "string")) {
        throw new RunStateError("guardians ungueltig");
    }
    if (typeof st.phase !== "string" || !PHASES.includes(st.phase))
        throw new RunStateError("phase ungueltig");
    const ha = st.humanApprovals;
    if (!isObj(ha) || !Object.values(ha).every((v) => typeof v === "boolean"))
        throw new RunStateError("humanApprovals ungueltig");
    if (st.testsCommit !== undefined && (typeof st.testsCommit !== "string" || st.testsCommit === "")) {
        throw new RunStateError("testsCommit ungueltig");
    }
    for (const k of ["specCritic", "seam", "critic", "smoke", "loop", "loopParams"]) {
        if (st[k] !== undefined && !isObj(st[k]))
            throw new RunStateError(`${k} ungueltig`);
    }
}
export function serializeRunState(obj) {
    const text = JSON.stringify(obj, null, 2) + "\n";
    parseRunState(text); // never write what cannot be read back
    return text;
}
export function parseRunState(text) {
    let v;
    try {
        v = JSON.parse(text);
    }
    catch {
        throw new RunStateError("kein gueltiges JSON");
    }
    if (!isObj(v))
        throw new RunStateError("kein JSON-Objekt");
    if (typeof v.slug !== "string")
        throw new RunStateError("slug fehlt");
    assertSlug(v.slug);
    if (v.ledger !== undefined && !isObj(v.ledger))
        throw new RunStateError("ledger ungueltig");
    if (v.specRounds !== undefined && !Array.isArray(v.specRounds))
        throw new RunStateError("specRounds ungueltig");
    validateState(v);
    return v;
}
