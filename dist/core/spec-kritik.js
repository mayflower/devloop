// Messdatei des Spec-Kritikers: .devloop/spec-kritik/<slug>.json (#46, REQ-MESS-1/2).
// Der Treiber schreibt sie im Spec-PR (Runde, Befunde, Stopp); `specify` ergaenzt spaeter Rueckkanten.
// verify-review liest nur `stopp` (REQ-SICHER-2), und zwar aus der BASIS.
import { readTreeEntry } from "./tree-entry.js";
export const STOPP_WERTE = ["keiner", "decision", "spec-review"];
export class SpecKritikError extends Error {
}
export const specKritikPath = (slug) => `.devloop/spec-kritik/${slug}.json`;
const isNum = (x) => typeof x === "number" && Number.isInteger(x) && x >= 0;
const isStopp = (x) => STOPP_WERTE.includes(x);
function parseJsonObject(raw) {
    let v;
    try {
        v = JSON.parse(raw);
    }
    catch {
        throw new SpecKritikError("kein gueltiges JSON");
    }
    if (!v || typeof v !== "object" || Array.isArray(v))
        throw new SpecKritikError("kein JSON-Objekt");
    return v;
}
/** Validiert die volle Form (Schnitt #46). Wirft SpecKritikError. */
export function parseSpecKritik(raw) {
    const o = parseJsonObject(raw);
    if (typeof o.slug !== "string" || o.slug === "")
        throw new SpecKritikError("slug fehlt");
    if (!isStopp(o.stopp))
        throw new SpecKritikError("stopp ungueltig");
    if (!Array.isArray(o.runden))
        throw new SpecKritikError("runden ist kein Array");
    if (!Array.isArray(o.rueckkanten))
        throw new SpecKritikError("rueckkanten ist kein Array");
    for (const r of o.runden) {
        if (!r || typeof r !== "object" || !isNum(r.runde) || r.runde < 1 || !isNum(r.blocker) || !isNum(r.offeneEntscheidungen) || !Array.isArray(r.befunde)) {
            throw new SpecKritikError("runden-Eintrag ungueltig");
        }
    }
    for (const r of o.rueckkanten) {
        if (!r || typeof r !== "object" || typeof r.datum !== "string" || typeof r.req !== "string" || typeof r.kritikerHatteEsGenannt !== "boolean" || typeof r.befund !== "string") {
            throw new SpecKritikError("rueckkanten-Eintrag ungueltig");
        }
    }
    return o;
}
/** Nur das Feld `stopp` aus dem Rohtext (verify-review liest nichts anderes). Wirft SpecKritikError. */
export function parseStopp(raw) {
    const o = parseJsonObject(raw);
    if (!isStopp(o.stopp))
        throw new SpecKritikError("stopp ungueltig");
    return o.stopp;
}
/**
 * `stopp` der Messdatei zu <slug> aus der BASIS. null = Datei fehlt (keine Zusatzpflicht).
 * Unlesbar, kein regulaeres Blob oder ungueltiger stopp -> wirft SpecKritikError.
 */
export function readBaseStopp(repo, baseRef, slug) {
    const path = specKritikPath(slug);
    let entry;
    try {
        entry = readTreeEntry(repo, baseRef, path);
    }
    catch (e) {
        throw new SpecKritikError(`${path} in der Basis ${baseRef} nicht lesbar: ${e.message}`);
    }
    if (entry.kind === "missing")
        return null;
    if (entry.kind !== "file")
        throw new SpecKritikError(`${path} in der Basis ${baseRef} ist kein regulaeres Blob (${entry.kind})`);
    try {
        return parseStopp(entry.content);
    }
    catch (e) {
        throw new SpecKritikError(`${path} (Basis): ${e.message}`);
    }
}
