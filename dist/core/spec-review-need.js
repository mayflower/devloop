// Does a human have to see a spec PR regardless of the spec critic? (#46, REQ-ENTSCHEID-3,
// REQ-SICHER-1). Two independent triggers, both measured against the BASE, never the PR head:
//  - reqChanged: req-delta(base spec, new spec) has `changed` or `removed` (new REQs do not count);
//  - securityPath: a path the spec lists under "Berührte Pfade" or the PR diff touches matches a
//    glob of `specReview.globs` in the base's .devloop/config.json.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { matchesAnyGlob } from "./glob.js";
import { reqDelta } from "./req-delta.js";
import { readBaseFile } from "./spec-change.js";
import { HEADING } from "./spec-sections.js";
import { readTreeEntry } from "./tree-entry.js";
export const DEVLOOP_CONFIG_PATH = ".devloop/config.json";
export const DEFAULT_SECURITY_GLOBS = ["**/auth/**", "**/security/**", "**/payment/**"];
/**
 * specReview.globs aus der BASIS. Datei fehlt oder Feld fehlt -> Default. Feld vorhanden, aber kein
 * nicht-leeres Array nicht-leerer Strings (ein leeres Array schaltete die Erkennung ab), oder die
 * Datei ist kein JSON-Objekt -> invalid (fail-closed: alles ist sicherheitsrelevant).
 */
export function readSecurityGlobs(repo, baseRef) {
    const dflt = { globs: [...DEFAULT_SECURITY_GLOBS], source: "default" };
    const bad = { globs: [], source: "invalid" };
    assertRef(repo, baseRef);
    let entry;
    try {
        entry = readTreeEntry(repo, baseRef, DEVLOOP_CONFIG_PATH);
    }
    catch {
        return bad;
    }
    if (entry.kind === "missing")
        return dflt;
    if (entry.kind !== "file")
        return bad;
    let cfg;
    try {
        cfg = JSON.parse(entry.content);
    }
    catch {
        return bad;
    }
    if (!cfg || typeof cfg !== "object" || Array.isArray(cfg))
        return bad;
    const sr = cfg.specReview;
    if (sr === undefined)
        return dflt;
    if (!sr || typeof sr !== "object" || Array.isArray(sr))
        return bad;
    const g = sr.globs;
    if (g === undefined)
        return dflt;
    if (!Array.isArray(g) || g.length === 0 || !g.every((x) => typeof x === "string" && x.length > 0))
        return bad;
    return { globs: g, source: "base" };
}
function assertRef(repo, baseRef) {
    // readBaseFile throws on an unresolvable ref; a probe read makes that explicit.
    readBaseFile(repo, baseRef, DEVLOOP_CONFIG_PATH);
}
const SECTION_TITLE = /^(Berührte|Beruehrte) Pfade\s*$/i;
/** Pfade aus dem Abschnitt "Berührte Pfade": Listenpunkte, Pfad(e) in Backticks, sonst erstes Wort. */
export function touchedPaths(spec) {
    const lines = spec.split("\n").map((l) => l.replace(/\r$/, ""));
    const out = [];
    let level = null;
    for (const line of lines) {
        if (HEADING.test(line)) {
            const l = line.indexOf(" ");
            if (level !== null && l <= level)
                level = null;
            if (level === null && SECTION_TITLE.test(line.slice(l + 1).trim()))
                level = l;
            continue;
        }
        if (level === null)
            continue;
        const m = line.match(/^\s*(?:[-*]|\d+[.)])\s+(.*)$/);
        if (!m)
            continue;
        const ticks = [...m[1].matchAll(/`([^`]+)`/g)].map((t) => t[1].trim());
        const found = ticks.length > 0 ? ticks : [m[1].trim().split(/\s+/)[0].replace(/[,:;]+$/, "")];
        for (const p of found)
            if (p)
                out.push(p.replace(/^\.\//, ""));
    }
    return out;
}
const hits = (p, globs) => matchesAnyGlob(p, globs) || matchesAnyGlob(p + "/", globs);
/** Pfade (dedupliziert), die einen Glob treffen. Verzeichnisse ohne Schraegstrich zaehlen mit. */
export function securityHitsOf(paths, globs) {
    return [...new Set(paths.filter((p) => hits(p, globs)))];
}
export function specReviewNeed(input) {
    const { repo, baseRef, specPath } = input;
    const baseSpec = readBaseFile(repo, baseRef, specPath); // throws on an unresolvable ref
    let newSpec;
    try {
        newSpec = readFileSync(join(repo, specPath), "utf8");
    }
    catch (e) {
        // A deleted spec reads as empty: every REQ is "removed" -> a human must see it.
        if (e.code !== "ENOENT")
            throw e;
        newSpec = "";
    }
    const delta = reqDelta(baseSpec ?? "", newSpec);
    const { globs, source } = readSecurityGlobs(repo, baseRef);
    const candidates = [...touchedPaths(newSpec), ...(input.diffPaths ?? [])];
    const securityHits = source === "invalid" ? candidates : securityHitsOf(candidates, globs);
    return {
        reqChanged: delta.changed.length > 0 || delta.removed.length > 0,
        securityPath: source === "invalid" || securityHits.length > 0,
        securityHits: [...new Set(securityHits)],
        delta,
        globsSource: source,
    };
}
