// #46 REQ-ENTSCHEID-3, REQ-SICHER-1: CLI spec-review-need entscheidet gegen die BASIS, ob ein Mensch
// die Spec sehen muss (REQ geaendert/gestrichen, Sicherheitspfad). Echte Git-Repos in tmp.
import { test, expect, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, resolve, join } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const cli = resolve(root, "dist/cli/spec-review-need.js");

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function git(repo: string, ...args: string[]): void {
  const r = spawnSync("git", ["-c", "commit.gpgsign=false", ...args], { cwd: repo, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
}
function write(repo: string, rel: string, content: string): void {
  const p = join(repo, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content);
}

const SPEC_PATH = "specs/x/spec.md";
const REQ = (id: string, text: string) => `- **${id}** *(ubiquitous)* — ${text}\n`;
const spec = (reqs: string[], extra = "") => `# Spec X\n\n## Anforderungen\n\n${reqs.join("\n")}\n${extra}`;
const paths = (...p: string[]) => `\n## Berührte Pfade\n\n${p.map((x) => x).join("\n")}\n`;

// Basis-Commit auf Branch "base" mit baseFiles; danach liegen workFiles im Arbeitsbaum (PR-Stand).
function makeRepo(baseFiles: Record<string, string>, workFiles: Record<string, string> = {}): string {
  const repo = mkdtempSync(join(tmpdir(), "spec-review-need-"));
  dirs.push(repo);
  git(repo, "init", "-q", "-b", "base");
  git(repo, "config", "user.name", "Test");
  git(repo, "config", "user.email", "test@example.invalid");
  write(repo, "README.md", "x\n");
  for (const [p, c] of Object.entries(baseFiles)) write(repo, p, c);
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "base");
  for (const [p, c] of Object.entries(workFiles)) write(repo, p, c);
  return repo;
}

function run(repo: string, over: Record<string, unknown> = {}) {
  const r = spawnSync("node", [cli], {
    encoding: "utf8",
    input: JSON.stringify({ repo, baseRef: "base", specPath: SPEC_PATH, ...over }),
    cwd: root,
  });
  let out: any;
  try {
    out = JSON.parse(r.stdout);
  } catch {
    out = undefined;
  }
  return { status: r.status, out, stderr: r.stderr, stdout: r.stdout };
}

const cfg = (globs: unknown) => JSON.stringify({ specReview: { globs } });
const A = REQ("REQ-X-1", "Das System soll A tun.");
const B = REQ("REQ-X-2", "Das System soll B tun.");
const C = REQ("REQ-X-3", "Das System soll C tun.");

// ------------------------------------------------------------------ reqChanged
test("[REQ-ENTSCHEID-3] neue Spec (in der Basis nicht vorhanden) -> reqChanged false, REQs als added", () => {
  const repo = makeRepo({}, { [SPEC_PATH]: spec([A, B]) });
  const r = run(repo);
  expect(r.status).toBe(0);
  expect(r.out.reqChanged).toBe(false);
  expect(r.out.delta.added.sort()).toEqual(["REQ-X-1", "REQ-X-2"]);
  expect(r.out.delta.changed).toEqual([]);
  expect(r.out.delta.removed).toEqual([]);
});

test("[REQ-ENTSCHEID-3] REQ-Text gegen die Basis geaendert -> reqChanged true, delta.changed", () => {
  const repo = makeRepo(
    { [SPEC_PATH]: spec([A, B]) },
    { [SPEC_PATH]: spec([REQ("REQ-X-1", "Das System soll A nur manchmal tun."), B]) },
  );
  const r = run(repo);
  expect(r.out.reqChanged).toBe(true);
  expect(r.out.delta.changed).toEqual(["REQ-X-1"]);
});

test("[REQ-ENTSCHEID-3] REQ gestrichen -> reqChanged true, delta.removed (Mutation 'removed aus der Pruefung genommen' wird rot)", () => {
  const repo = makeRepo({ [SPEC_PATH]: spec([A, B]) }, { [SPEC_PATH]: spec([A]) });
  const r = run(repo);
  expect(r.out.reqChanged).toBe(true);
  expect(r.out.delta.removed).toEqual(["REQ-X-2"]);
  expect(r.out.delta.changed).toEqual([]);
});

test("[REQ-ENTSCHEID-3] REQ nur hinzugefuegt -> reqChanged false (Gegenprobe: neue REQs sind kein Fall)", () => {
  const repo = makeRepo({ [SPEC_PATH]: spec([A, B]) }, { [SPEC_PATH]: spec([A, B, C]) });
  const r = run(repo);
  expect(r.out.reqChanged).toBe(false);
  expect(r.out.delta.added).toEqual(["REQ-X-3"]);
});

test("[REQ-ENTSCHEID-3] unveraenderte Spec -> reqChanged false, leeres delta", () => {
  const s = spec([A, B]);
  const r = run(makeRepo({ [SPEC_PATH]: s }, { [SPEC_PATH]: s }));
  expect(r.out.reqChanged).toBe(false);
  expect(r.out.delta).toEqual({ added: [], changed: [], removed: [] });
});

test("[REQ-ENTSCHEID-3] hinzugefuegt UND gestrichen im selben PR -> reqChanged true (Streichung wird nicht durch Zugabe verdeckt)", () => {
  const repo = makeRepo({ [SPEC_PATH]: spec([A, B]) }, { [SPEC_PATH]: spec([A, C]) });
  expect(run(repo).out.reqChanged).toBe(true);
});

// -------------------------------------------------------------- securityPath
test("[REQ-SICHER-1] Pfad in 'Berührte Pfade' (Backticks) trifft Default-Glob -> securityPath true, securityHits nennt ihn", () => {
  const repo = makeRepo({}, { [SPEC_PATH]: spec([A], paths("- `src/auth/login.ts`", "- `src/ui/button.ts`")) });
  const r = run(repo);
  expect(r.out.securityPath).toBe(true);
  expect(r.out.securityHits).toEqual(["src/auth/login.ts"]);
  expect(r.out.reqChanged).toBe(false);
});

test("[REQ-SICHER-1] Pfad als erstes Wort des Listenpunkts (ohne Backticks) zaehlt", () => {
  const repo = makeRepo({}, { [SPEC_PATH]: spec([A], paths("- src/payment/charge.ts (neu)")) });
  const r = run(repo);
  expect(r.out.securityPath).toBe(true);
  expect(r.out.securityHits).toContain("src/payment/charge.ts");
});

test("[REQ-SICHER-1] Gegenprobe: unkritische Pfade in 'Berührte Pfade' -> securityPath false, securityHits leer", () => {
  const repo = makeRepo({}, { [SPEC_PATH]: spec([A], paths("- `src/ui/button.ts`", "- `docs/readme.md`")) });
  const r = run(repo);
  expect(r.out.securityPath).toBe(false);
  expect(r.out.securityHits).toEqual([]);
});

test("[REQ-SICHER-1] Gegenprobe: ein Sicherheitspfad ausserhalb von 'Berührte Pfade' (z. B. unter Annahmen) zaehlt nicht", () => {
  const extra = "\n## Annahmen\n\n- Wir fassen src/auth/login.ts nicht an.\n" + paths("- `src/ui/button.ts`");
  const repo = makeRepo({}, { [SPEC_PATH]: spec([A], extra) });
  expect(run(repo).out.securityPath).toBe(false);
});

test("[REQ-SICHER-1] diffPaths trifft Default-Glob -> securityPath true, auch ohne Abschnitt in der Spec", () => {
  const repo = makeRepo({}, { [SPEC_PATH]: spec([A]) });
  const r = run(repo, { diffPaths: [SPEC_PATH, "services/security/policy.ts"] });
  expect(r.out.securityPath).toBe(true);
  expect(r.out.securityHits).toEqual(["services/security/policy.ts"]);
});

test("[REQ-SICHER-1] diffPaths ohne Treffer -> false", () => {
  const repo = makeRepo({}, { [SPEC_PATH]: spec([A]) });
  expect(run(repo, { diffPaths: [SPEC_PATH, "src/a.ts"] }).out.securityPath).toBe(false);
});

test("[REQ-SICHER-1] Default-Globs: auth, security und payment treffen (Mutation 'Default leer' wird rot), globsSource=default", () => {
  for (const p of ["src/auth/a.ts", "src/security/a.ts", "src/payment/a.ts"]) {
    const repo = makeRepo({}, { [SPEC_PATH]: spec([A]) });
    const r = run(repo, { diffPaths: [p] });
    expect(r.out.securityPath, p).toBe(true);
    expect(r.out.globsSource).toBe("default");
  }
});

test("[REQ-SICHER-1] Config ohne specReview-Feld -> Default gilt", () => {
  const repo = makeRepo({ ".devloop/config.json": JSON.stringify({ smoke: { tiers: ["T2"] } }) }, { [SPEC_PATH]: spec([A]) });
  const r = run(repo, { diffPaths: ["src/auth/a.ts"] });
  expect(r.out.securityPath).toBe(true);
  expect(r.out.globsSource).toBe("default");
});

test("[REQ-SICHER-1] Globs aus der BASIS-config ersetzen den Default: billing trifft, auth nicht; globsSource=base", () => {
  const files = { ".devloop/config.json": cfg(["**/billing/**"]) };
  const hit = run(makeRepo(files, { [SPEC_PATH]: spec([A]) }), { diffPaths: ["src/billing/a.ts"] });
  expect(hit.out.securityPath).toBe(true);
  expect(hit.out.globsSource).toBe("base");
  const miss = run(makeRepo(files, { [SPEC_PATH]: spec([A]) }), { diffPaths: ["src/auth/a.ts"] });
  expect(miss.out.securityPath).toBe(false);
});

test("[REQ-SICHER-1] ein PR kann die Globs nicht aendern: Arbeitsbaum-config mit anderen Globs wird ignoriert", () => {
  // Basis kennt billing; der PR (Arbeitsbaum) will billing herausnehmen und auth-Pfade freigeben.
  const repo = makeRepo(
    { ".devloop/config.json": cfg(["**/billing/**"]) },
    { ".devloop/config.json": cfg(["nichts/**"]), [SPEC_PATH]: spec([A]) },
  );
  const r = run(repo, { diffPaths: ["src/billing/a.ts"] });
  expect(r.out.securityPath).toBe(true);
  expect(r.out.globsSource).toBe("base");
});

test("[REQ-SICHER-1] ein PR kann die Globs nicht per neuer Config abschalten: Basis ohne Datei, Arbeitsbaum leere Globs -> Default gilt", () => {
  const repo = makeRepo({}, { ".devloop/config.json": cfg([]), [SPEC_PATH]: spec([A]) });
  const r = run(repo, { diffPaths: ["src/auth/a.ts"] });
  expect(r.out.securityPath).toBe(true);
  expect(r.out.globsSource).toBe("default");
});

const badGlobs: Array<[string, unknown]> = [
  ["leeres Array", []],
  ["kein Array", "**/auth/**"],
  ["Nicht-String-Element", [1]],
  ["leerer String", [""]],
  ["gemischt", ["**/auth/**", null]],
];
for (const [name, g] of badGlobs) {
  test(`[REQ-SICHER-1] ungueltiges specReview.globs (${name}) in der Basis -> alles sicherheitsrelevant (fail-closed), globsSource=invalid`, () => {
    // Spec ohne Berührte Pfade, diffPaths unkritisch: nur das ungueltige Feld kann true erzwingen.
    const repo = makeRepo({ ".devloop/config.json": cfg(g) }, { [SPEC_PATH]: spec([A]) });
    const r = run(repo, { diffPaths: [SPEC_PATH] });
    expect(r.status).toBe(0);
    expect(r.out.securityPath).toBe(true);
    expect(r.out.globsSource).toBe("invalid");
  });
}

test("[REQ-SICHER-1] Basis-config ist kein JSON -> securityPath true, globsSource invalid, Exit 0", () => {
  const repo = makeRepo({ ".devloop/config.json": "{kaputt" }, { [SPEC_PATH]: spec([A]) });
  const r = run(repo, { diffPaths: [SPEC_PATH] });
  expect(r.status).toBe(0);
  expect(r.out.securityPath).toBe(true);
  expect(r.out.globsSource).toBe("invalid");
});

test("[REQ-ENTSCHEID-3] Spec im Arbeitsbaum nicht lesbar -> Exit 1, stderr nennt den Pfad", () => {
  const repo = makeRepo({ [SPEC_PATH]: spec([A]) }, {});
  const r = run(repo, { specPath: "specs/fehlt/spec.md" });
  expect(r.status).toBe(1);
  expect(r.stderr).toContain("specs/fehlt/spec.md");
});

// ---------------------------------------------------------------- Lesefehler
test("[REQ-ENTSCHEID-3] Basis-Ref nicht lesbar -> Exit 1, stderr nennt Ref und Pfad (nie still 'neue Spec')", () => {
  const repo = makeRepo({}, { [SPEC_PATH]: spec([A]) });
  const r = run(repo, { baseRef: "gibt-es-nicht" });
  expect(r.status).toBe(1);
  expect(r.stderr).toContain("gibt-es-nicht");
  expect(r.stderr).toContain(SPEC_PATH);
});
