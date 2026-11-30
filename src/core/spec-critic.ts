// Spec critic output validation (#46, REQ-SPECKRIT-2/5). The status comes ONLY from validating the
// raw output against the schema, never from a field the critic supplies. Anything that does not
// validate is "not-run", never "completed without findings" (fail-closed at spec-pr-open).

export const SPEC_KATEGORIEN = [
  "widerspruch",
  "luecke",
  "nicht_verlangt",
  "offene_auslegung",
  "offene_entscheidung",
] as const;
export type SpecKategorie = (typeof SPEC_KATEGORIEN)[number];
export type SpecSchwere = "blocker" | "hinweis";

export interface SpecOption {
  option: string;
  folge: string;
}

export interface SpecFinding {
  req: string;
  kategorie: SpecKategorie;
  schwere: SpecSchwere;
  beleg: string;
  begruendung: string;
  optionen?: SpecOption[];
  empfehlung?: string;
}

export type SpecCriticVerdict =
  | { status: "completed"; round: number; blockers: number; openDecisions: number; findings: SpecFinding[] }
  | { status: "not-run"; round: number; reason: string };

/** Kategorien, deren blocker die Rueckkante an specify ausloesen (REQ-SPECKRIT-3). */
const BLOCKING_KATEGORIEN: readonly SpecKategorie[] = ["widerspruch", "luecke", "nicht_verlangt"];

const isStr = (x: unknown): x is string => typeof x === "string";

function toFinding(x: unknown, idx: number): SpecFinding | string {
  if (!x || typeof x !== "object" || Array.isArray(x)) return `Befund ${idx}: kein Objekt`;
  const f = x as Record<string, unknown>;
  if (!isStr(f.req) || f.req.trim() === "") return `Befund ${idx}: req fehlt`;
  if (!isStr(f.kategorie) || !(SPEC_KATEGORIEN as readonly string[]).includes(f.kategorie)) {
    return `Befund ${idx}: kategorie ungueltig`;
  }
  if (f.schwere !== "blocker" && f.schwere !== "hinweis") return `Befund ${idx}: schwere ungueltig`;
  if (!isStr(f.beleg) || f.beleg.trim() === "") return `Befund ${idx}: beleg fehlt (Zitatpflicht)`;
  if (!isStr(f.begruendung) || f.begruendung.trim() === "") return `Befund ${idx}: begruendung fehlt`;
  const out: SpecFinding = {
    req: f.req,
    kategorie: f.kategorie as SpecKategorie,
    schwere: f.schwere,
    beleg: f.beleg,
    begruendung: f.begruendung,
  };
  if (f.kategorie === "offene_entscheidung") {
    const o = f.optionen;
    if (!Array.isArray(o) || o.length < 2 || o.length > 4) return `Befund ${idx}: optionen verlangt 2 bis 4 Eintraege`;
    const optionen: SpecOption[] = [];
    for (const e of o) {
      const r = e as Record<string, unknown> | null;
      if (!r || typeof r !== "object" || !isStr(r.option) || r.option === "" || !isStr(r.folge) || r.folge === "") {
        return `Befund ${idx}: optionen-Eintrag ohne option/folge`;
      }
      optionen.push({ option: r.option, folge: r.folge });
    }
    if (!isStr(f.empfehlung) || f.empfehlung.trim() === "") return `Befund ${idx}: empfehlung fehlt`;
    out.optionen = optionen;
    out.empfehlung = f.empfehlung;
  }
  return out;
}

// Pure JSON text, or exactly one ```json fence around it (whitespace around is fine). Any other
// prose -> undefined (not-run): the schema is the only channel, prose could smuggle a second verdict.
function verdictObject(raw: string): Record<string, unknown> | undefined {
  let text = raw.trim();
  const fence = text.match(/^```json[ \t]*\r?\n([\s\S]*?)\r?\n?```$/);
  if (fence) text = fence[1].trim();
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

export function parseSpecCriticOutput(raw: string, round: number): SpecCriticVerdict {
  const notRun = (reason: string): SpecCriticVerdict => ({ status: "not-run", round, reason });
  const obj = verdictObject(raw);
  if (!obj) return notRun("weder reiner JSON-Text noch genau ein ```json-Zaun");
  if (!Array.isArray(obj.findings)) return notRun("findings ist kein Array");
  const findings: SpecFinding[] = [];
  for (let i = 0; i < obj.findings.length; i++) {
    const f = toFinding(obj.findings[i], i + 1);
    if (typeof f === "string") return notRun(f);
    findings.push(f);
  }
  return {
    status: "completed",
    round,
    blockers: findings.filter((f) => f.schwere === "blocker" && BLOCKING_KATEGORIEN.includes(f.kategorie)).length,
    openDecisions: findings.filter((f) => f.kategorie === "offene_entscheidung").length,
    findings,
  };
}
