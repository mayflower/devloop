// Messdatei des Spec-Kritikers: .devloop/spec-kritik/<slug>.json (#46, REQ-MESS-1/2).
// Der Treiber schreibt sie im Spec-PR (Runde, Befunde, Stopp); `specify` ergaenzt spaeter Rueckkanten.
// verify-review liest nur `stopp` (REQ-SICHER-2), und zwar aus der BASIS.

import { readTreeEntry } from "./tree-entry.js";

export const STOPP_WERTE = ["keiner", "decision", "spec-review"] as const;
export type SpecKritikStopp = (typeof STOPP_WERTE)[number];

export interface SpecKritikRunde {
  runde: number;
  blocker: number;
  offeneEntscheidungen: number;
  befunde: unknown[];
}
export interface SpecKritikRueckkante {
  datum: string;
  req: string;
  kritikerHatteEsGenannt: boolean;
  befund: string;
}
export interface SpecKritik {
  slug: string;
  stopp: SpecKritikStopp;
  runden: SpecKritikRunde[];
  rueckkanten: SpecKritikRueckkante[];
}

export class SpecKritikError extends Error {}

export const specKritikPath = (slug: string): string => `.devloop/spec-kritik/${slug}.json`;

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0;
const isStopp = (x: unknown): x is SpecKritikStopp => (STOPP_WERTE as readonly unknown[]).includes(x);

function parseJsonObject(raw: string): Record<string, unknown> {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    throw new SpecKritikError("kein gueltiges JSON");
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new SpecKritikError("kein JSON-Objekt");
  return v as Record<string, unknown>;
}

/** Validiert die volle Form (Schnitt #46). Wirft SpecKritikError. */
export function parseSpecKritik(raw: string): SpecKritik {
  const o = parseJsonObject(raw);
  if (typeof o.slug !== "string" || o.slug === "") throw new SpecKritikError("slug fehlt");
  if (!isStopp(o.stopp)) throw new SpecKritikError("stopp ungueltig");
  if (!Array.isArray(o.runden)) throw new SpecKritikError("runden ist kein Array");
  if (!Array.isArray(o.rueckkanten)) throw new SpecKritikError("rueckkanten ist kein Array");
  for (const r of o.runden as Record<string, unknown>[]) {
    if (!r || typeof r !== "object" || !isNum(r.runde) || r.runde < 1 || !isNum(r.blocker) || !isNum(r.offeneEntscheidungen) || !Array.isArray(r.befunde)) {
      throw new SpecKritikError("runden-Eintrag ungueltig");
    }
  }
  for (const r of o.rueckkanten as Record<string, unknown>[]) {
    if (!r || typeof r !== "object" || typeof r.datum !== "string" || typeof r.req !== "string" || typeof r.kritikerHatteEsGenannt !== "boolean" || typeof r.befund !== "string") {
      throw new SpecKritikError("rueckkanten-Eintrag ungueltig");
    }
  }
  return o as unknown as SpecKritik;
}

/** Nur das Feld `stopp` aus dem Rohtext (verify-review liest nichts anderes). Wirft SpecKritikError. */
export function parseStopp(raw: string): SpecKritikStopp {
  const o = parseJsonObject(raw);
  if (!isStopp(o.stopp)) throw new SpecKritikError("stopp ungueltig");
  return o.stopp;
}

/**
 * `stopp` der Messdatei zu <slug> aus der BASIS. null = Datei fehlt (keine Zusatzpflicht).
 * Unlesbar, kein regulaeres Blob oder ungueltiger stopp -> wirft SpecKritikError.
 */
export function readBaseStopp(repo: string, baseRef: string, slug: string): SpecKritikStopp | null {
  const path = specKritikPath(slug);
  let entry;
  try {
    entry = readTreeEntry(repo, baseRef, path);
  } catch (e) {
    throw new SpecKritikError(`${path} in der Basis ${baseRef} nicht lesbar: ${(e as Error).message}`);
  }
  if (entry.kind === "missing") return null;
  if (entry.kind !== "file") throw new SpecKritikError(`${path} in der Basis ${baseRef} ist kein regulaeres Blob (${entry.kind})`);
  try {
    return parseStopp(entry.content);
  } catch (e) {
    throw new SpecKritikError(`${path} (Basis): ${(e as Error).message}`);
  }
}
