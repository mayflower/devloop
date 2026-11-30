// #46: Artefakte (Prompts, Skills, Doku) tragen den neuen Ablauf. Stil wie artifacts.test.ts: pruefen,
// dass die Stellen existieren und die tragenden Begriffe nennen; die Wirkung selbst pruefen die Treiber-/CLI-Tests.
import { test, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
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
  expect(tools).not.toMatch(/\bWrite\b|\bEdit\b/);
});

test("[REQ-SPECKRIT-1][REQ-ENTSCHEID-1][REQ-MESS-1] der loop-Skill nennt spec-critic, decision, die Marke und die Messdatei", () => {
  const md = read("skills/loop/SKILL.md");
  expect(md).toMatch(/spec-critic/);
  expect(md).toMatch(/\bdecision\b/);
  expect(md).toContain("devloop:decision-open");
  expect(md).toMatch(/spec-critic-verdict/);
  expect(md).toMatch(/spec-review-need/);
  expect(md).toContain(".devloop/spec-kritik/");
});

test("[REQ-SPECKRIT-3] der loop-Skill beschreibt das Rundenlimit (2 Rueckkanten) und den fail-closed-Stopp", () => {
  const md = read("skills/loop/SKILL.md");
  expect(md).toMatch(/spec-critic[\s\S]{0,600}(Runde|round)/i);
  expect(md).toMatch(/fail-closed/);
});

test("[REQ-SICHER-3][REQ-SPECKRIT-DOKU] specify nennt Annahmen und Beruehrte Pfade (Agent und Skill)", () => {
  for (const f of ["agents/devloop-specify.md", "skills/specify/SKILL.md"]) {
    const md = read(f);
    expect(md, f).toMatch(/Annahmen/);
    expect(md, f).toMatch(/Berührte Pfade/);
  }
});

test("[REQ-MESS-2] specify haelt Rueckkanten in der Messdatei fest", () => {
  const md = read("agents/devloop-specify.md") + read("skills/specify/SKILL.md");
  expect(md).toContain("spec-kritik");
});

test("[REQ-ABNAHME-1] smoke nennt 'Hinweise des Spec-Kritikers'", () => {
  expect(read("agents/devloop-smoke.md")).toContain("Hinweise des Spec-Kritikers");
});

test("[REQ-SPECKRIT-DOKU] USAGE nennt specReview.globs und den Upgrade-Hinweis", () => {
  const md = read("USAGE.md");
  expect(md).toContain("specReview.globs");
  expect(md).toMatch(/0\.18/);
});

test("[REQ-SPECKRIT-DOKU] resume-Skill kennt den neuen Ablauf (spec-critic oder decision)", () => {
  expect(read("skills/resume/SKILL.md")).toMatch(/spec-critic|decision/);
});

test("[REQ-SPECKRIT-DOKU] Version 0.18.0 in package.json und plugin.json", () => {
  expect(JSON.parse(read("package.json")).version).toBe("0.18.0");
  expect(JSON.parse(read(".claude-plugin/plugin.json")).version).toBe("0.18.0");
});
