// #46 REQ-PR-2: renderPrBody erzeugt den PR-Body mit festen Ueberschriften; fehlt ein Teil, steht "keine".
// Eingabeform laut Schnitt v2: {reqDelta, securityHits, specCriticOpen, annahmen, entscheidungen, ledgerTable}.
import { test, expect } from "vitest";
import { renderPrBody } from "../../src/core/pr-body.js";

const HEADINGS = [
  "## REQ-Delta",
  "## Sicherheitspfade",
  "## Offene Befunde des Spec-Kritikers",
  "## Annahmen",
  "## Entscheidungen des Menschen",
  "## Ledger",
];

const empty = {
  reqDelta: { added: [], changed: [], removed: [] },
  securityHits: [],
  specCriticOpen: [],
  annahmen: [],
  entscheidungen: [],
  ledgerTable: "",
};
const render = (over: Record<string, unknown> = {}) => renderPrBody({ ...empty, ...over } as never) as string;

// Text zwischen einer Ueberschrift und der naechsten.
function section(md: string, heading: string): string {
  const i = md.indexOf(heading);
  if (i < 0) return "";
  const rest = md.slice(i + heading.length);
  const j = rest.search(/^## /m);
  return (j < 0 ? rest : rest.slice(0, j)).trim();
}

test("[REQ-PR-2] alle sechs festen Ueberschriften, je genau einmal, in dieser Reihenfolge", () => {
  const md = render();
  let last = -1;
  for (const h of HEADINGS) {
    expect(md.split(h).length - 1, h).toBe(1);
    const at = md.indexOf(h);
    expect(at).toBeGreaterThan(last);
    last = at;
  }
});

test("[REQ-PR-2] leerer Teil -> genau 'keine' unter der Ueberschrift (jeder der sechs Abschnitte)", () => {
  const md = render();
  for (const h of HEADINGS) expect(section(md, h), h).toBe("keine");
});

test("[REQ-PR-2] REQ-Delta: geaenderte und gestrichene REQs stehen im Abschnitt, 'keine' verschwindet dort", () => {
  const md = render({ reqDelta: { added: ["REQ-X-3"], changed: ["REQ-X-1"], removed: ["REQ-X-2"] } });
  const s = section(md, "## REQ-Delta");
  for (const id of ["REQ-X-1", "REQ-X-2", "REQ-X-3"]) expect(s).toContain(id);
  expect(s).not.toBe("keine");
  expect(section(md, "## Sicherheitspfade")).toBe("keine");
});

test("[REQ-PR-2] Sicherheitspfade: Treffer stehen im Abschnitt und nur dort", () => {
  const md = render({ securityHits: ["src/auth/login.ts"] });
  expect(section(md, "## Sicherheitspfade")).toContain("src/auth/login.ts");
  expect(section(md, "## Sicherheitspfade")).not.toBe("keine");
  expect(section(md, "## REQ-Delta")).not.toContain("src/auth/login.ts");
});

test("[REQ-PR-2][REQ-SPECKRIT-4] offene Kritiker-Befunde stehen im eigenen Abschnitt", () => {
  const md = render({
    specCriticOpen: [{ req: "REQ-X-7", kategorie: "luecke", schwere: "blocker", beleg: "Issue: 'sofort'", begruendung: "kein Zeitraum" }],
  });
  const s = section(md, "## Offene Befunde des Spec-Kritikers");
  expect(s).toContain("REQ-X-7");
  expect(s).not.toBe("keine");
});

test("[REQ-PR-2] Annahmen und Entscheidungen des Menschen landen unter ihren Ueberschriften", () => {
  const md = render({ annahmen: ["Zeitzone ist UTC"], entscheidungen: ["Frage 1: Option B"] });
  expect(section(md, "## Annahmen")).toContain("Zeitzone ist UTC");
  expect(section(md, "## Entscheidungen des Menschen")).toContain("Option B");
  expect(section(md, "## Annahmen")).not.toContain("Option B");
});

test("[REQ-PR-2] Ledger-Tabelle wird unveraendert uebernommen", () => {
  const table = "| Befund | Zustand |\n|---|---|\n| review:REQ-X-1 | offen |";
  const md = render({ ledgerTable: table });
  expect(section(md, "## Ledger")).toBe(table);
});

test("[REQ-PR-2] Teile sind unabhaengig: ein gefuellter Abschnitt macht die anderen nicht 'keine'-frei", () => {
  const md = render({ annahmen: ["a"] });
  for (const h of HEADINGS.filter((x) => x !== "## Annahmen")) expect(section(md, h), h).toBe("keine");
});
