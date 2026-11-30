// Messdatei des Spec-Kritikers: spec-kritik.json im Verzeichnis der Spec, neben spec.md (#46, REQ-MESS-1/2).
// Der Executor schreibt sie mit dem End-PR (Runde, Befunde, Stopp); `specify` ergaenzt spaeter Rueckkanten.
import { posix } from "node:path";
export const STOPP_WERTE = ["keiner", "decision", "spec-review"];
export class SpecKritikError extends Error {
}
/** Pfad der Messdatei: im Verzeichnis der Spec (repo-relativ, mit "/"), neben spec.md. */
export const specKritikPath = (specPath) => posix.join(posix.dirname(specPath), "spec-kritik.json");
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
