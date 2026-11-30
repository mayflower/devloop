// #46 REQ-SPECGATE-10/11, REQ-SICHER-2: verify-review verlangt fuer Spec-PRs nur noch bei REQ-Aenderung,
// Sicherheitspfad oder Marke devloop:decision-open eine menschliche Approval. Echte Git-Repos in tmp.
import { test, expect, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, resolve, join } from "node:path";

const cli = resolve(dirname(fileURLToPath(import.meta.url)), "../../dist/cli/verify-review.js");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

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

// Basis-Commit auf "base" (CODEOWNERS decken specs/ und src/ standardmaessig), Arbeitsbaum = PR-Stand.
function makeRepo(baseFiles: Record<string, string> = {}, workFiles: Record<string, string> = {}): string {
  const repo = mkdtempSync(join(tmpdir(), "verify-review-spec-kritik-"));
  dirs.push(repo);
  git(repo, "init", "-q", "-b", "base");
  git(repo, "config", "user.name", "Test");
  git(repo, "config", "user.email", "test@example.invalid");
  write(repo, "README.md", "x\n");
  const files = { CODEOWNERS: "/specs/ @alice\n/src/ @alice\n", ...baseFiles };
  for (const [p, c] of Object.entries(files)) write(repo, p, c);
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "base");
  for (const [p, c] of Object.entries(workFiles)) write(repo, p, c);
  return repo;
}

const baseReq = { prAuthor: "agent-bot", headSha: "abc123", botLogins: ["agent-bot"], protectedGlobs: [] as string[], tier: "T0", baseRef: "base" };
function run(repo: string, req: object) {
  const r = spawnSync("node", [cli], { encoding: "utf8", input: JSON.stringify({ ...baseReq, repo, ...req }), cwd: root });
  let out: any = {};
  try {
    out = JSON.parse(r.stdout);
  } catch {
    /* leer lassen */
  }
  return { status: r.status, out, stdout: r.stdout };
}

const SPEC = "specs/x/spec.md";
const REQ = (id: string, text: string) => `- **${id}** *(ubiquitous)* — ${text}\n`;
const spec = (reqs: string[], extra = "") => `# X\n\n## Anforderungen\n\n${reqs.join("\n")}\n${extra}`;
const A = REQ("REQ-X-1", "Das System soll A tun.");
const A2 = REQ("REQ-X-1", "Das System soll A nur manchmal tun.");
const B = REQ("REQ-X-2", "Das System soll B tun.");
const specPr = { headRef: "devloop/spec/x", diffPaths: [SPEC], reviews: [] as object[] };
const human = { user: "alice", state: "APPROVED", commit_id: "abc123" };
const bot = { user: "agent-bot", state: "APPROVED", commit_id: "abc123" };

// ------------------------------------------------- Spec-PR ohne Approval-Pflicht
test("[REQ-SPECGATE-10] neue Spec, keine REQ-Aenderung, keine Approval -> ok:true, nicht pending (T0)", () => {
  const r = run(makeRepo({}, { [SPEC]: spec([A, B]) }), specPr);
  expect(r.status).toBe(0);
  expect(r.out.ok).toBe(true);
  expect(r.out.pending).toBeFalsy();
  expect(r.out.specReviewNeed).toMatchObject({ reqChanged: false, securityPath: false });
});

test("[REQ-SPECGATE-10] nur hinzugefuegte REQs gegen eine bestehende Spec -> ok, nicht pending", () => {
  const r = run(makeRepo({ [SPEC]: spec([A]) }, { [SPEC]: spec([A, B]) }), specPr);
  expect(r.status).toBe(0);
  expect(r.out.ok).toBe(true);
  expect(r.out.pending).toBeFalsy();
});

test("[REQ-SPECGATE-10] ohne Approval-Pflicht zaehlt das Diff-Tier: T1 mit Bot-Approval ok, T2 ohne Review pending", () => {
  const repo = makeRepo({}, { [SPEC]: spec([A]) });
  const t1 = run(repo, { ...specPr, tier: "T1", reviews: [bot] });
  expect(t1.status).toBe(0);
  expect(t1.out.ok).toBe(true);
  expect(t1.out.pending).toBeFalsy();
  const t2 = run(repo, { ...specPr, tier: "T2" });
  expect(t2.status).toBe(0);
  expect(t2.out.pending).toBe(true);
});

test("[REQ-SPECGATE-10] prBody ohne die Marke (anderer Text) aendert nichts: weiterhin nicht pending", () => {
  const repo = makeRepo({}, { [SPEC]: spec([A]) });
  const r = run(repo, { ...specPr, prBody: "Spec fuer x.\n\nAnnahmen: keine. decision-open ist hier nur ein Wort." });
  expect(r.out.ok).toBe(true);
  expect(r.out.pending).toBeFalsy();
});

test("[REQ-SPECGATE-10] Gegenprobe: ungedeckter Spec-Pfad bleibt spec-unguarded, auch ohne Approval-Pflicht (REQ-SPECGATE-2)", () => {
  const repo = makeRepo({ CODEOWNERS: "/src/ @alice\n" }, { [SPEC]: spec([A]) });
  const r = run(repo, specPr);
  expect(r.status).toBe(1);
  expect(r.out.reason).toMatch(/^spec-unguarded/);
  expect(r.stdout).toContain(SPEC);
});

test("[REQ-SPECGATE-10] Gegenprobe: Basis ohne CODEOWNERS -> spec-unguarded auch fuer eine neue Spec ohne REQ-Aenderung", () => {
  const repo = makeRepo({}, { [SPEC]: spec([A]) });
  // makeRepo setzt Standard-CODEOWNERS; hier die Datei in der Basis entfernen.
  const bare = mkdtempSync(join(tmpdir(), "verify-review-spec-kritik-bare-"));
  dirs.push(bare);
  git(bare, "init", "-q", "-b", "base");
  git(bare, "config", "user.name", "Test");
  git(bare, "config", "user.email", "test@example.invalid");
  write(bare, "README.md", "x\n");
  git(bare, "add", "-A");
  git(bare, "commit", "-q", "-m", "base");
  write(bare, SPEC, spec([A]));
  expect(run(repo, specPr).out.ok).toBe(true);
  const r = run(bare, specPr);
  expect(r.status).toBe(1);
  expect(r.out.reason).toMatch(/^spec-unguarded/);
});

// ------------------------------------------------ Spec-PR mit Approval-Pflicht
test("[REQ-SPECGATE-10][REQ-ENTSCHEID-3] REQ geaendert -> pending; mit menschlicher Approval ok; mit Bot-Approval Fehlschlag", () => {
  const repo = makeRepo({ [SPEC]: spec([A, B]) }, { [SPEC]: spec([A2, B]) });
  const pend = run(repo, specPr);
  expect(pend.status).toBe(0);
  expect(pend.out.pending).toBe(true);
  expect(pend.out.specReviewNeed.reqChanged).toBe(true);
  const ok = run(repo, { ...specPr, reviews: [human] });
  expect(ok.status).toBe(0);
  expect(ok.out.ok).toBe(true);
  expect(ok.out.pending).toBeFalsy();
  const badApproval = run(repo, { ...specPr, reviews: [bot] });
  expect(badApproval.status).toBe(1);
  expect(badApproval.out.ok).toBe(false);
});

test("[REQ-SPECGATE-10][REQ-ENTSCHEID-3] REQ gestrichen -> pending (Mutation 'removed ignoriert' wird rot)", () => {
  const repo = makeRepo({ [SPEC]: spec([A, B]) }, { [SPEC]: spec([A]) });
  const r = run(repo, specPr);
  expect(r.status).toBe(0);
  expect(r.out.pending).toBe(true);
  expect(r.out.specReviewNeed.delta.removed).toEqual(["REQ-X-2"]);
});

test("[REQ-SPECGATE-10] Marke devloop:decision-open im prBody -> pending, mit menschlicher Approval ok, Bot-Approval Fehlschlag (Mutation 'Marke ignoriert' wird rot)", () => {
  const repo = makeRepo({}, { [SPEC]: spec([A]) });
  const body = "## Offene Entscheidungen\n\n1. Frage?\n\n<!-- devloop:decision-open -->\n";
  const pend = run(repo, { ...specPr, prBody: body });
  expect(pend.status).toBe(0);
  expect(pend.out.pending).toBe(true);
  const ok = run(repo, { ...specPr, prBody: body, reviews: [human] });
  expect(ok.out.ok).toBe(true);
  expect(ok.out.pending).toBeFalsy();
  const bad = run(repo, { ...specPr, prBody: body, reviews: [bot] });
  expect(bad.status).toBe(1);
});

test("[REQ-SPECGATE-10] Marke gilt auch ohne Zeilenumbruch-Kontext (Marke als einziger Body-Inhalt)", () => {
  const repo = makeRepo({}, { [SPEC]: spec([A]) });
  expect(run(repo, { ...specPr, prBody: "devloop:decision-open" }).out.pending).toBe(true);
});

test("[REQ-SPECGATE-10][REQ-SICHER-1] Sicherheitspfad unter 'Berührte Pfade' -> pending; ohne den Pfad -> nicht pending", () => {
  const withSec = spec([A], "\n## Berührte Pfade\n\n- `src/auth/login.ts`\n");
  const without = spec([A], "\n## Berührte Pfade\n\n- `src/ui/button.ts`\n");
  const pend = run(makeRepo({}, { [SPEC]: withSec }), specPr);
  expect(pend.status).toBe(0);
  expect(pend.out.pending).toBe(true);
  expect(pend.out.specReviewNeed.securityPath).toBe(true);
  const free = run(makeRepo({}, { [SPEC]: without }), specPr);
  expect(free.out.ok).toBe(true);
  expect(free.out.pending).toBeFalsy();
});

test("[REQ-SPECGATE-10][REQ-SICHER-1] Spec-PR aendert selbst einen Sicherheitspfad (diffPaths) -> pending", () => {
  const repo = makeRepo({}, { [SPEC]: spec([A]) });
  const r = run(repo, { ...specPr, diffPaths: [SPEC, "src/payment/charge.ts"] });
  expect(r.status).toBe(0);
  expect(r.out.pending).toBe(true);
  expect(r.out.specReviewNeed.securityPath).toBe(true);
});

test("[REQ-SICHER-1] Globs aus der Basis-config gelten fuer den Spec-PR (billing), nicht die Arbeitsbaum-config", () => {
  const cfg = (g: string[]) => JSON.stringify({ specReview: { globs: g } });
  const repo = makeRepo(
    { ".devloop/config.json": cfg(["**/billing/**"]) },
    { ".devloop/config.json": cfg(["nichts/**"]), [SPEC]: spec([A]) },
  );
  const r = run(repo, { ...specPr, diffPaths: [SPEC, "src/billing/a.ts"] });
  expect(r.out.pending).toBe(true);
});

test("[REQ-SICHER-1] ungueltiges specReview.globs in der Basis -> Spec-PR ist sicherheitsrelevant (pending), nie frei", () => {
  const repo = makeRepo({ ".devloop/config.json": JSON.stringify({ specReview: { globs: [] } }) }, { [SPEC]: spec([A]) });
  const r = run(repo, specPr);
  expect(r.out.ok === false || r.out.pending === true).toBe(true);
});

test("[REQ-SPECGATE-10] specPath waehlt die geprueften Spec-Datei: aenderndes REQ in der angegebenen Spec -> pending", () => {
  const other = "specs/a/spec.md";
  const repo = makeRepo(
    { [SPEC]: spec([A]), [other]: spec([B]) },
    { [SPEC]: spec([A2]), [other]: spec([B]) },
  );
  const r = run(repo, { ...specPr, diffPaths: [other, SPEC], specPath: SPEC });
  expect(r.out.pending).toBe(true);
  expect(r.out.specReviewNeed.reqChanged).toBe(true);
});

// ------------------------------------------------------ Impl-PR (REQ-SPECGATE-11)
test("[REQ-SPECGATE-11] Impl-PR mit Spec-Pfad im Diff verlangt weiter Approval (pending), auch ohne REQ-Aenderung", () => {
  const repo = makeRepo({}, { [SPEC]: spec([A]) });
  const r = run(repo, { headRef: "devloop/x", diffPaths: [SPEC, "src/a.ts"], reviews: [] });
  expect(r.status).toBe(0);
  expect(r.out.pending).toBe(true);
});

test("[REQ-SPECGATE-11] Impl-PR mit Spec-Pfad und Bot-Approval bei T1 -> Fehlschlag wie bisher", () => {
  const repo = makeRepo({}, { [SPEC]: spec([A]) });
  const r = run(repo, { headRef: "devloop/x", diffPaths: [SPEC], tier: "T1", reviews: [bot] });
  expect(r.status).toBe(1);
  expect(r.out.ok).toBe(false);
});

// ------------------------------------------------------------ REQ-SICHER-2
const KRITIK = (stopp: string) => JSON.stringify({ slug: "foo", stopp, runden: [], rueckkanten: [] });
const BILLING = JSON.stringify({ specReview: { globs: ["**/billing/**"] } });
const impl = { headRef: "devloop/foo", diffPaths: ["src/billing/a.ts"], reviews: [] as object[] };

test("[REQ-SICHER-2] Messdatei stopp 'keiner' in der Basis + Impl-Diff trifft specReview.globs -> pending trotz T0", () => {
  const repo = makeRepo({ ".devloop/config.json": BILLING, ".devloop/spec-kritik/foo.json": KRITIK("keiner") });
  const r = run(repo, impl);
  expect(r.status).toBe(0);
  expect(r.out.pending).toBe(true);
});

test("[REQ-SICHER-2] ... mit menschlicher Approval ok, mit Bot-Approval Fehlschlag (ungueltig -> hart)", () => {
  const repo = makeRepo({ ".devloop/config.json": BILLING, ".devloop/spec-kritik/foo.json": KRITIK("keiner") });
  const ok = run(repo, { ...impl, reviews: [human] });
  expect(ok.status).toBe(0);
  expect(ok.out.ok).toBe(true);
  expect(ok.out.pending).toBeFalsy();
  const bad = run(repo, { ...impl, reviews: [bot] });
  expect(bad.status).toBe(1);
  expect(bad.out.ok).toBe(false);
});

test("[REQ-SICHER-2] Gegenprobe: Messdatei fehlt in der Basis -> keine Zusatzpflicht (T0 ok)", () => {
  const repo = makeRepo({ ".devloop/config.json": BILLING });
  const r = run(repo, impl);
  expect(r.status).toBe(0);
  expect(r.out.ok).toBe(true);
  expect(r.out.pending).toBeFalsy();
});

test("[REQ-SICHER-2] Gegenprobe: Messdatei nur im Arbeitsbaum (PR legt sie selbst an) zaehlt nicht", () => {
  const repo = makeRepo({ ".devloop/config.json": BILLING }, { ".devloop/spec-kritik/foo.json": KRITIK("keiner") });
  const r = run(repo, impl);
  expect(r.out.ok).toBe(true);
  expect(r.out.pending).toBeFalsy();
});

test("[REQ-SICHER-2] Gegenprobe: stopp 'decision' oder 'spec-review' (Mensch war beteiligt) -> keine Zusatzpflicht", () => {
  for (const stopp of ["decision", "spec-review"]) {
    const repo = makeRepo({ ".devloop/config.json": BILLING, ".devloop/spec-kritik/foo.json": KRITIK(stopp) });
    const r = run(repo, impl);
    expect(r.out.ok, stopp).toBe(true);
    expect(r.out.pending, stopp).toBeFalsy();
  }
});

test("[REQ-SICHER-2] Gegenprobe: Diff trifft keinen Glob -> keine Zusatzpflicht, auch bei stopp 'keiner'", () => {
  const repo = makeRepo({ ".devloop/config.json": BILLING, ".devloop/spec-kritik/foo.json": KRITIK("keiner") });
  const r = run(repo, { ...impl, diffPaths: ["src/ui/a.ts"] });
  expect(r.out.ok).toBe(true);
  expect(r.out.pending).toBeFalsy();
});

test("[REQ-SICHER-2] Messdatei eines anderen Slugs zaehlt nicht", () => {
  const repo = makeRepo({ ".devloop/config.json": BILLING, ".devloop/spec-kritik/bar.json": KRITIK("keiner") });
  const r = run(repo, impl);
  expect(r.out.ok).toBe(true);
  expect(r.out.pending).toBeFalsy();
});

test("[REQ-SICHER-2] Default-Globs gelten, wenn die Basis-config kein specReview setzt: src/auth -> pending", () => {
  const repo = makeRepo({ ".devloop/spec-kritik/foo.json": KRITIK("keiner") });
  const r = run(repo, { ...impl, diffPaths: ["src/auth/login.ts"] });
  expect(r.status).toBe(0);
  expect(r.out.pending).toBe(true);
});

test("[REQ-SPECGATE-10] Marke als Teilstring irgendwo im Body (mitten im Satz) -> pending", () => {
  const repo = makeRepo({}, { [SPEC]: spec([A]) });
  expect(run(repo, { ...specPr, prBody: "Vor der Marke devloop:decision-open und danach Text." }).out.pending).toBe(true);
});
