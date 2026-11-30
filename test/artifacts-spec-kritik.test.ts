// #46: Artefakte (Prompts, Skills, Doku) tragen den neuen Ablauf. Stil wie artifacts.test.ts: pruefen,
// dass die Stellen existieren und die tragenden Begriffe nennen; die Wirkung selbst pruefen die Treiber-/CLI-Tests.
import { test, expect } from "vitest";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
const has = (rel: string) => existsSync(resolve(root, rel));

test("[REQ-SPECKRIT-2] agents/devloop-spec-critic.md existiert, ist nur lesend und nennt offene_entscheidung samt Kategorien", () => {
  expect(has("agents/devloop-spec-critic.md")).toBe(true);
  const md = read("agents/devloop-spec-critic.md");
  expect(md).toMatch(/offene_entscheidung/);
  for (const k of ["widerspruch", "luecke", "nicht_verlangt", "offene_auslegung"]) expect(md).toContain(k);
  expect(md).toMatch(/blocker/);
  const fm = md.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
  expect(fm).toMatch(/name:\s*devloop-spec-critic/);
  // nur lesend: kein Write/Edit in der Werkzeugliste
  const tools = fm.match(/tools:\s*(.*)/)?.[1] ?? "";
  expect(tools.split(",").map((t) => t.trim()).sort()).toEqual(["Glob", "Grep", "Read"]);
});

test("[REQ-DOKU-1] skills/spec-critic/SKILL.md existiert (Skill-Wrapper der Station) und nennt spec-critic-verdict", () => {
  expect(has("skills/spec-critic/SKILL.md")).toBe(true);
  const md = read("skills/spec-critic/SKILL.md");
  expect(md).toMatch(/^---\n[\s\S]*?name:\s*spec-critic/);
  expect(md).toMatch(/spec-critic-verdict/);
});

test("[REQ-SPECKRIT-1][REQ-LOKAL-4][REQ-MESS-1][REQ-LOKAL-5] der loop-Skill nennt spec-critic, decision, VERIFY_SEAM, OPEN_PR, Messdatei und Zustandsdatei", () => {
  const md = read("skills/loop/SKILL.md");
  expect(md).toMatch(/spec-critic/);
  expect(md).toMatch(/\bdecision\b/);
  expect(md).toMatch(/spec-critic-verdict/);
  expect(md).toMatch(/spec-review-need/);
  expect(md).toMatch(/VERIFY_SEAM/);
  expect(md).toMatch(/OPEN_PR/);
  expect(md).toContain("spec-kritik.json");
  expect(md).toMatch(/run-state/);
  expect(md).toMatch(/verify-unskip/);
});

test("[REQ-LOKAL-1] der loop-Skill fuehrt OPEN_SPEC_PR/MERGE_SPEC_PR/MARK_READY nicht mehr als Aktion und kennt die Marke nicht mehr", () => {
  const md = read("skills/loop/SKILL.md");
  expect(md).not.toMatch(/^\|\s*`(OPEN_SPEC_PR|MERGE_SPEC_PR|MARK_READY)`/m);
  expect(md).not.toContain("devloop:decision-open");
});

test("[REQ-PR-3] der loop-Skill nennt merge-review fuer jedes Tier (T0/T1 mergen nicht mehr automatisch)", () => {
  const md = read("skills/loop/SKILL.md");
  expect(md).toMatch(/merge-review/);
  expect(md).not.toMatch(/T0\/T1[^\n]{0,80}Auto-?Merge[^\n]{0,40}(bei|at) green/i);
});

test("[REQ-SPECKRIT-3] der loop-Skill beschreibt das Rundenlimit und den fail-closed-Stopp", () => {
  const md = read("skills/loop/SKILL.md");
  expect(md).toMatch(/spec-critic[\s\S]{0,600}(Runde|round)/i);
  expect(md).toMatch(/fail-closed/);
});

test("[REQ-LOKAL-1][REQ-DOKU-1] implement committet lokal und oeffnet keinen PR mehr (kein 'gh pr create')", () => {
  const md = read("agents/devloop-implement.md");
  expect(md).not.toMatch(/gh pr create/);
  expect(md).toMatch(/kein(en)? PR|nicht pushen|pusht nicht|kein Push/i);
});

test("[REQ-SICHER-2][REQ-DOKU-1] specify nennt Annahmen und Beruehrte Pfade (Agent und Skill)", () => {
  for (const f of ["agents/devloop-specify.md", "skills/specify/SKILL.md"]) {
    const md = read(f);
    expect(md, f).toMatch(/Annahmen/);
    expect(md, f).toMatch(/Berührte Pfade/);
  }
});

test("[REQ-MESS-2] specify haelt Rueckkanten in der Messdatei fest", () => {
  const md = read("agents/devloop-specify.md") + read("skills/specify/SKILL.md");
  expect(md).toContain("spec-kritik.json");
});

test("[REQ-DOKU-1] USAGE nennt specReview.globs und die Version 0.18", () => {
  const md = read("USAGE.md");
  expect(md).toContain("specReview.globs");
  expect(md).toMatch(/0\.18/);
});

test("[REQ-LOKAL-5][REQ-DOKU-1] resume-Skill kennt 'resume <slug>' ueber run-state und 'resume <pr>' ueber pr-state", () => {
  const md = read("skills/resume/SKILL.md");
  expect(md).toMatch(/run-state/);
  expect(md).toMatch(/<slug>/);
  expect(md).toMatch(/pr-state/);
});

test("[REQ-ABNAHME][REQ-DOKU-1] smoke laeuft lokal vor OPEN_PR und die Anleitung geht in den PR", () => {
  const md = read("agents/devloop-smoke.md");
  expect(md).toMatch(/OPEN_PR/);
});

test("[REQ-DOKU-1] USAGE: T0/T1 mergen nicht mehr automatisch, keine neue Pflicht fuer Ziel-Repos", () => {
  const md = read("USAGE.md");
  expect(md).toMatch(/T0\/T1[^\n]*(nicht mehr|kein)[^\n]*(automatisch|Auto-?Merge)|(nicht mehr|kein)[^\n]*(automatisch|Auto-?Merge)[^\n]*T0\/T1/i);
  expect(md).toMatch(/specReview\.globs/);
});

test("[REQ-DOKU-1] Version 0.18.0 in package.json und plugin.json", () => {
  expect(JSON.parse(read("package.json")).version).toBe("0.18.0");
  expect(JSON.parse(read(".claude-plugin/plugin.json")).version).toBe("0.18.0");
});

test("[REQ-LOKAL-3] loop- und resume-Skill nennen seam-check fuer VERIFY_SEAM", () => {
  expect(read("skills/loop/SKILL.md")).toMatch(/seam-check/);
  expect(read("skills/resume/SKILL.md")).toMatch(/seam-check/);
});

test("[REQ-LOKAL-4][REQ-PR-4] loop-Skill: bei einer Spec-Rueckkante werden humanApprovals decision und spec-review zurueckgesetzt", () => {
  const md = read("skills/loop/SKILL.md");
  expect(md).toMatch(/(zur(ue|ü)ck(gesetzt|setzen)|reset|l(oe|ö)sch)[^\n]{0,200}decision|decision[^\n]{0,200}(zur(ue|ü)ck(gesetzt|setzen)|reset|l(oe|ö)sch)/i);
  expect(md).toMatch(/spec-review[^\n]{0,200}(zur(ue|ü)ck|reset|l(oe|ö)sch)|(zur(ue|ü)ck|reset|l(oe|ö)sch)[^\n]{0,200}spec-review/i);
});

test("[REQ-LOKAL-5] resume-Skill nennt testsCommit aus der Zustandsdatei", () => {
  expect(read("skills/resume/SKILL.md")).toMatch(/testsCommit/);
});

test("[REQ-LOKAL-1] skills/implement nennt keinen Draft-PR mehr", () => {
  const md = read("skills/implement/SKILL.md");
  expect(md).not.toMatch(/--draft|als Draft|Draft-PR/i);
});

test("[REQ-LOKAL-1] agents spec-to-tests und specify nennen keinen Spec-PR mehr", () => {
  for (const f of ["agents/devloop-spec-to-tests.md", "agents/devloop-specify.md"]) {
    expect(read(f), f).not.toMatch(/Spec-PR/);
  }
});

test("[REQ-PR-4] loop-Skill: nach RE_GEN aus pr-open wird die Phase auf implemented (bzw. specified) gesetzt, reviewDecision geloescht, der naechste Push kommt erst ueber OPEN_PR nach VERIFY_SEAM", () => {
  const md = read("skills/loop/SKILL.md");
  expect(md).toMatch(/pr-open[\s\S]{0,600}implemented/);
  expect(md).toMatch(/specified/);
  expect(md).toMatch(/reviewDecision[^\n]{0,200}(gel(ö|oe)scht|l(ö|oe)sch|zur(ü|ue)ck|entfern|reset)|(gel(ö|oe)scht|l(ö|oe)sch|zur(ü|ue)ck|entfern|reset)[^\n]{0,200}reviewDecision/i);
  expect(md).toMatch(/OPEN_PR[^\n]{0,300}VERIFY_SEAM|VERIFY_SEAM[^\n]{0,300}OPEN_PR/);
  expect(md).toMatch(/Push[^\n]{0,300}OPEN_PR|OPEN_PR[^\n]{0,300}Push/i);
});

test("[REQ-MESS-1] Messdatei liegt im Verzeichnis der Spec: '.devloop/spec-kritik' kommt in skills, agents und USAGE nicht mehr vor", () => {
  const files = [
    "USAGE.md",
    ...readdirSync(resolve(root, "agents")).filter((f) => f.endsWith(".md")).map((f) => `agents/${f}`),
    ...readdirSync(resolve(root, "skills")).map((d) => `skills/${d}/SKILL.md`).filter(has),
  ];
  for (const f of files) expect(read(f), f).not.toContain(".devloop/spec-kritik");
});

test("[REQ-LOKAL-2] loop-Skill: testsCommit wird bei twinEnabled erst nach spec-to-twin gesetzt", () => {
  const md = read("skills/loop/SKILL.md");
  expect(md).toMatch(/twinEnabled[^\n]{0,400}testsCommit|testsCommit[^\n]{0,400}(spec-to-twin|twinEnabled)/);
  expect(md).toMatch(/spec-to-twin[^\n]{0,300}testsCommit|testsCommit[^\n]{0,300}spec-to-twin/);
});
