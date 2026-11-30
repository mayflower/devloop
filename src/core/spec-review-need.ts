// Does a human have to see a spec PR regardless of the spec critic? (#46, REQ-ENTSCHEID-3,
// REQ-SICHER-1). Two independent triggers, both measured against the BASE, never the PR head:
//  - reqChanged: req-delta(base spec, new spec) has `changed` or `removed` (new REQs do not count);
//  - securityPath: a path the spec lists under "Berührte Pfade" or the PR diff touches matches a
//    glob of `specReview.globs` in the base's .devloop/config.json.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { matchesAnyGlob } from "./glob.js";
import { reqDelta, type ReqDelta } from "./req-delta.js";
import { readBaseFile } from "./spec-change.js";
import { HEADING } from "./spec-sections.js";
import { readTreeEntry } from "./tree-entry.js";

export const DEVLOOP_CONFIG_PATH = ".devloop/config.json";
export const DEFAULT_SECURITY_GLOBS: readonly string[] = ["**/auth/**", "**/security/**", "**/payment/**"];

export type GlobsSource = "base" | "default" | "invalid";

export interface SpecReviewNeed {
  reqChanged: boolean;
  securityPath: boolean;
  securityHits: string[];
  delta: ReqDelta;
  globsSource: GlobsSource;
}

/**
 * specReview.globs aus der BASIS. Datei fehlt oder Feld fehlt -> Default. Feld vorhanden, aber kein
 * nicht-leeres Array nicht-leerer Strings (ein leeres Array schaltete die Erkennung ab), oder die
 * Datei ist kein JSON-Objekt -> invalid (fail-closed: alles ist sicherheitsrelevant).
 */
export function readSecurityGlobs(repo: string, baseRef: string): { globs: string[]; source: GlobsSource } {
  const dflt = { globs: [...DEFAULT_SECURITY_GLOBS], source: "default" as const };
  const bad = { globs: [] as string[], source: "invalid" as const };
  assertRef(repo, baseRef);
  let entry;
  try {
    entry = readTreeEntry(repo, baseRef, DEVLOOP_CONFIG_PATH);
  } catch {
    return bad;
  }
  if (entry.kind === "missing") return dflt;
  if (entry.kind !== "file") return bad;
  let cfg: unknown;
  try {
    cfg = JSON.parse(entry.content);
  } catch {
    return bad;
  }
  if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) return bad;
  const sr = (cfg as Record<string, unknown>).specReview;
  if (sr === undefined) return dflt;
  if (!sr || typeof sr !== "object" || Array.isArray(sr)) return bad;
  const g = (sr as Record<string, unknown>).globs;
  if (g === undefined) return dflt;
  if (!Array.isArray(g) || g.length === 0 || !g.every((x) => typeof x === "string" && x.length > 0)) return bad;
  return { globs: g as string[], source: "base" };
}

function assertRef(repo: string, baseRef: string): void {
  // readBaseFile throws on an unresolvable ref; a probe read makes that explicit.
  readBaseFile(repo, baseRef, DEVLOOP_CONFIG_PATH);
}

const SECTION_TITLE = /^(Berührte|Beruehrte) Pfade\s*$/i;

/** Pfade aus dem Abschnitt "Berührte Pfade": Listenpunkte, Pfad(e) in Backticks, sonst erstes Wort. */
export function touchedPaths(spec: string): string[] {
  const lines = spec.split("\n").map((l) => l.replace(/\r$/, ""));
  const out: string[] = [];
  let level: number | null = null;
  for (const line of lines) {
    if (HEADING.test(line)) {
      const l = line.indexOf(" ");
      if (level !== null && l <= level) level = null;
      if (level === null && SECTION_TITLE.test(line.slice(l + 1).trim())) level = l;
      continue;
    }
    if (level === null) continue;
    const m = line.match(/^\s*(?:[-*]|\d+[.)])\s+(.*)$/);
    if (!m) continue;
    const ticks = [...m[1].matchAll(/`([^`]+)`/g)].map((t) => t[1].trim());
    const found = ticks.length > 0 ? ticks : [m[1].trim().split(/\s+/)[0].replace(/[,:;]+$/, "")];
    for (const p of found) if (p) out.push(p.replace(/^\.\//, ""));
  }
  return out;
}

const hits = (p: string, globs: string[]): boolean => matchesAnyGlob(p, globs) || matchesAnyGlob(p + "/", globs);

/** Pfade (dedupliziert), die einen Glob treffen. Verzeichnisse ohne Schraegstrich zaehlen mit. */
export function securityHitsOf(paths: string[], globs: string[]): string[] {
  return [...new Set(paths.filter((p) => hits(p, globs)))];
}

export interface SpecReviewNeedInput {
  repo: string;
  baseRef: string;
  specPath: string;
  diffPaths?: string[];
}

export function specReviewNeed(input: SpecReviewNeedInput): SpecReviewNeed {
  const { repo, baseRef, specPath } = input;
  const baseSpec = readBaseFile(repo, baseRef, specPath); // throws on an unresolvable ref
  let newSpec: string;
  try {
    newSpec = readFileSync(join(repo, specPath), "utf8");
  } catch (e) {
    // A deleted spec reads as empty: every REQ is "removed" -> a human must see it.
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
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
