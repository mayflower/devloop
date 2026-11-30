// #46 REQ-SPECKRIT-2: CLI spec-critic-verdict prueft die Rohausgabe des Spec-Kritikers gegen das Schema
// und zaehlt blocker/openDecisions. Gegen das gebaute dist (pretest baut), wie critic-verdict.test.ts.
import { test, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const script = resolve(root, "dist/cli/spec-critic-verdict.js");

function run(stdin: string, args: string[] = ["--round", "1"]) {
  const r = spawnSync("node", [script, ...args], { encoding: "utf8", input: stdin, cwd: root });
  let out: any;
  try {
    out = JSON.parse(r.stdout);
  } catch {
    out = undefined;
  }
  return { status: r.status, out, stderr: r.stderr };
}

const F = (over: Record<string, unknown> = {}) => ({
  req: "REQ-X-1",
  kategorie: "luecke",
  schwere: "blocker",
  beleg: "Issue: \"muss sofort sein\"",
  begruendung: "die Spec nennt keinen Zeitraum",
  ...over,
});
const OPT = (n: number) => Array.from({ length: n }, (_, i) => ({ option: `Option ${i + 1}`, folge: `Folge ${i + 1}` }));
const D = (over: Record<string, unknown> = {}) =>
  F({ kategorie: "offene_entscheidung", schwere: "hinweis", optionen: OPT(2), empfehlung: "Option 1", ...over });
const raw = (findings: unknown[]) => JSON.stringify({ findings });

test("[REQ-SPECKRIT-2] leere Befundliste ist gueltig: completed, 0 blocker, 0 Entscheidungen, Runde wird uebernommen", () => {
  const { status, out } = run(raw([]), ["--round", "2"]);
  expect(status).toBe(0);
  expect(out).toMatchObject({ status: "completed", round: 2, blockers: 0, openDecisions: 0, findings: [] });
});

test("[REQ-SPECKRIT-2] blocker zaehlt nur fuer widerspruch|luecke|nicht_verlangt", () => {
  const findings = [
    F({ kategorie: "widerspruch" }),
    F({ kategorie: "luecke" }),
    F({ kategorie: "nicht_verlangt" }),
    F({ kategorie: "offene_auslegung" }), // blocker, aber keine Rueckkante
    D({ schwere: "blocker" }), // offene_entscheidung als blocker: keine Rueckkante, nur Entscheidung
  ];
  const { out } = run(raw(findings));
  expect(out.status).toBe("completed");
  expect(out.blockers).toBe(3);
  expect(out.openDecisions).toBe(1);
});

test("[REQ-SPECKRIT-2] Hinweise zaehlen nie als blocker (jede Kategorie)", () => {
  const findings = ["widerspruch", "luecke", "nicht_verlangt", "offene_auslegung"].map((k) =>
    F({ kategorie: k, schwere: "hinweis" }),
  );
  const { out } = run(raw(findings));
  expect(out.blockers).toBe(0);
  expect(out.openDecisions).toBe(0);
});

test("[REQ-SPECKRIT-2] offene_entscheidung mit 2, 3 und 4 Optionen und Empfehlung ist gueltig; Zaehlung openDecisions", () => {
  const { out } = run(raw([D({ optionen: OPT(2) }), D({ optionen: OPT(3) }), D({ optionen: OPT(4) })]));
  expect(out.status).toBe("completed");
  expect(out.openDecisions).toBe(3);
  expect(out.blockers).toBe(0);
});

test("[REQ-SPECKRIT-2] die Befunde werden unveraendert durchgereicht", () => {
  const f = D({ req: "REQ-Y-7" });
  const { out } = run(raw([f]));
  expect(out.findings).toEqual([f]);
});

const invalid: Array<[string, string]> = [
  ["kein JSON", "das ist kein JSON"],
  ["leere Eingabe", ""],
  ["JSON ohne findings", "{}"],
  ["findings kein Array", JSON.stringify({ findings: "x" })],
  ["Befund kein Objekt", raw(["x"])],
  ["unbekannte Kategorie", raw([F({ kategorie: "meinung" })])],
  ["unbekannte Schwere", raw([F({ schwere: "major" })])],
  ["beleg fehlt", raw([F({ beleg: undefined })])],
  ["beleg leer (Zitatpflicht)", raw([F({ beleg: "" })])],
  ["begruendung fehlt", raw([F({ begruendung: undefined })])],
  ["req fehlt", raw([F({ req: undefined })])],
  ["offene_entscheidung ohne optionen", raw([D({ optionen: undefined })])],
  ["offene_entscheidung mit 1 Option", raw([D({ optionen: OPT(1) })])],
  ["offene_entscheidung mit 5 Optionen", raw([D({ optionen: OPT(5) })])],
  ["offene_entscheidung ohne empfehlung", raw([D({ empfehlung: undefined })])],
  ["offene_entscheidung mit leerer empfehlung", raw([D({ empfehlung: "" })])],
  ["Option ohne folge", raw([D({ optionen: [{ option: "a" }, { option: "b", folge: "x" }] })])],
  ["Prosa vor dem JSON", "Hier mein Ergebnis:\n" + raw([])],
  ["Prosa nach dem JSON", raw([]) + "\nViel Erfolg!"],
  ["Prosa vor dem Zaun", "Ergebnis:\n```json\n" + raw([]) + "\n```"],
  ["Prosa nach dem Zaun", "```json\n" + raw([]) + "\n```\nDanke"],
  ["ein gueltiger und ein ungueltiger Befund (alles oder nichts)", raw([F(), F({ kategorie: "meinung" })])],
];

for (const [name, input] of invalid) {
  test(`[REQ-SPECKRIT-2][REQ-SPECKRIT-5] ungueltig (${name}) -> not-run mit reason und Runde, Exit 0, kein Zaehlwert`, () => {
    const { status, out } = run(input, ["--round", "2"]);
    expect(status).toBe(0);
    expect(out.status).toBe("not-run");
    expect(out.round).toBe(2);
    expect(typeof out.reason).toBe("string");
    expect(out.reason.length).toBeGreaterThan(0);
    expect(out).not.toHaveProperty("blockers");
    expect(out).not.toHaveProperty("openDecisions");
  });
}

test("[REQ-SPECKRIT-2] Exit 64 ohne --round (auch bei gueltiger Eingabe)", () => {
  const r = run(raw([]), []);
  expect(r.status).toBe(64);
});

test("[REQ-SPECKRIT-2] ein 'status: completed' in der Rohausgabe ersetzt die Pruefung nicht (Status kommt aus dem Schema)", () => {
  const { out } = run(JSON.stringify({ status: "completed", blockers: 0, findings: [F({ kategorie: "meinung" })] }));
  expect(out.status).toBe("not-run");
});

test("[REQ-SPECKRIT-2] blockers wird gezaehlt, nicht uebernommen: behaupteter Zaehler in der Eingabe zaehlt nicht", () => {
  const { out } = run(JSON.stringify({ blockers: 0, openDecisions: 0, findings: [F()] }));
  expect(out.status).toBe("completed");
  expect(out.blockers).toBe(1);
});

test("[REQ-SPECKRIT-2] genau ein umschliessender ```json-Zaun ist gueltig und liefert dieselben Zaehlwerte", () => {
  const findings = [F(), D()];
  const { status, out } = run("```json\n" + raw(findings) + "\n```\n");
  expect(status).toBe(0);
  expect(out).toMatchObject({ status: "completed", blockers: 1, openDecisions: 1 });
});
