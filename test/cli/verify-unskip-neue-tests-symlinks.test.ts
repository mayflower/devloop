import { test, expect, beforeEach, afterEach } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { basename, dirname, join, resolve } from "node:path";

// Issues #21/#25 (docs/2026-11-28-verify-unskip-neue-tests-symlinks-design.md):
//   - REQ-NEWTEST-1: outside devloop/spec/* a PR must not ADD a managed test file, whatever it contains.
//   - REQ-SYMLINK-1/2: every symlink the PR adds or retargets must point to a regular file inside the repo.
// Real git repos, CLI against dist/cli/verify-unskip.js. Where the spec demands it, vitest itself is run
// in the test repo to prove that the construction is really executed (not only "looks like a test").

const here = dirname(fileURLToPath(import.meta.url));
const cli = resolve(here, "../../dist/cli/verify-unskip.js");
const vitestBin = resolve(here, "../../node_modules/vitest/vitest.mjs");

let repo: string;
let scratch: string; // outside the repo: vitest marker files
const git = (...args: string[]) =>
  execFileSync("git", ["-C", repo, ...args], {
    encoding: "utf8",
    env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" },
  });
const gitOk = (...args: string[]): boolean => {
  try {
    execFileSync("git", ["-C", repo, ...args], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};
const commit = (m: string) => git("-c", "commit.gpgsign=false", "commit", "-q", "-m", m);
const put = (rel: string, content: string) => {
  mkdirSync(dirname(join(repo, rel)), { recursive: true });
  writeFileSync(join(repo, rel), content);
};
const link = (rel: string, target: string) => {
  mkdirSync(dirname(join(repo, rel)), { recursive: true });
  symlinkSync(target, join(repo, rel));
};
const commitAll = (m: string) => {
  git("add", "-A");
  commit(m);
};
const run = (headBranch?: string) =>
  spawnSync("node", [cli, repo, "main", ...(headBranch ? [headBranch] : [])], { encoding: "utf8" });
const startPr = (name = "devloop/impl") => git("checkout", "-q", "-b", name);
const modeOf = (rel: string, ref = "HEAD") => git("ls-tree", ref, "--", rel).split(" ")[0];
const looseObject = (spec: string) => {
  const sha = git("rev-parse", spec).trim();
  return join(repo, ".git/objects", sha.slice(0, 2), sha.slice(2));
};

type Violation = { file: string; reason: string };
type Out = {
  ok: boolean;
  violations: Violation[];
  symlinks: { file: string; target: string }[];
  checked: string[];
  unmanaged: string[];
  skipped?: string;
};
const parse = (r: { stdout: string }): Out => JSON.parse(r.stdout) as Out;
const violationsFor = (out: Out, file: string): Violation[] => out.violations.filter((v) => v.file === file);

// The REQ-NEWTEST-1 violation for `file`: reason names the spec-PR route (devloop/spec/).
const expectNewTestViolation = (out: Out, file: string) => {
  const v = violationsFor(out, file);
  expect(v.length, JSON.stringify(out.violations)).toBeGreaterThan(0);
  expect(v.some((x) => x.reason.includes("devloop/spec/")), JSON.stringify(v)).toBe(true);
};
// The REQ-SYMLINK-1 violation for `file`: reason says "symlink" and carries the link target literally.
const expectSymlinkViolation = (out: Out, file: string, target: string) => {
  const v = violationsFor(out, file);
  expect(v.length, JSON.stringify(out.violations)).toBeGreaterThan(0);
  expect(v.some((x) => /symlink/i.test(x.reason) && x.reason.includes(target)), JSON.stringify(v)).toBe(true);
};

const SKIPPED = `import { test, expect } from "vitest";
test.skip("REQ-X-1 first behaviour", () => { expect(first()).toBe(1); });
`;
const UNSKIPPED = SKIPPED.replaceAll("test.skip(", "test(");
// Writes a marker (outside the repo) when vitest really executes the test body.
const marking = (tag: string, call: string, importLine = `import { test } from "vitest";`) =>
  `${importLine}
import { appendFileSync } from "node:fs";
${call}("evil", () => { appendFileSync(process.env.DEVLOOP_MARK, "${tag}\\n"); });
`;

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "devloop-newtests-"));
  scratch = mkdtempSync(join(tmpdir(), "devloop-newtests-mark-"));
  git("init", "-q", "-b", "main");
  git("config", "user.name", "t");
  git("config", "user.email", "t@t");
  git("config", "core.quotePath", "true");
  git("config", "core.symlinks", "true");
  put("package.json", '{"type":"module"}\n');
  put("README.md", "base\n");
  put("a.test.ts", SKIPPED);
  // A legacy cypress spec on main: vitest's default exclude (**/cypress/**) keeps it from running.
  put("cypress/old.spec.js", marking("cy", "test"));
  commitAll("base");
});
afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
  rmSync(scratch, { recursive: true, force: true });
});

// Runs vitest in the test repo (default config) and returns what the test bodies marked.
const vitestRun = (): { status: number | null; marks: string[]; output: string } => {
  const mark = join(scratch, "mark.txt");
  rmSync(mark, { force: true });
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith("VITEST") && k !== "NODE_OPTIONS") env[k] = v;
  env.DEVLOOP_MARK = mark;
  const v = spawnSync("node", [vitestBin, "run", "--root", repo], {
    cwd: repo,
    encoding: "utf8",
    env,
    timeout: 60_000,
    maxBuffer: 16 * 1024 * 1024,
  });
  const marks = existsSync(mark) ? readFileSync(mark, "utf8").split("\n").filter(Boolean) : [];
  return { status: v.status, marks, output: v.stdout + v.stderr };
};

// ===================== #21: no new managed test file outside devloop/spec/* =====================

const ALIAS_VARIANTS: { name: string; content: string; tag: string }[] = [
  { name: "import { test as t } … t(\"evil\")", content: marking("alias", "t", `import { test as t } from "vitest";`), tag: "alias" },
  { name: "test[\"only\"](\"evil\")", content: marking("bracket", `test["only"]`), tag: "bracket" },
  { name: "(test)(\"evil\")", content: marking("paren", "(test)"), tag: "paren" },
];

for (const { name, content, tag } of ALIAS_VARIANTS) {
  test(`[REQ-NEWTEST-1] new managed file with ${name}: vitest executes it, the seam fails (exit 1, devloop/spec/ message)`, () => {
    startPr();
    put("t/n.test.ts", content);
    commitAll("implement: smuggle an active test the regex does not see");

    // Counter-check: vitest really executes the body (this is the gap from #21, not a paper case).
    const v = vitestRun();
    expect(v.marks, v.output).toContain(tag);

    const r = run();
    expect(r.status).toBe(1);
    const out = parse(r);
    expect(out.ok).toBe(false);
    expect(out.checked).toContain("t/n.test.ts");
    expectNewTestViolation(out, "t/n.test.ts");
  });
}

test("[REQ-NEWTEST-1] new managed file with every test skipped is a violation (exit 1, devloop/spec/ message)", () => {
  startPr();
  put("t/s.test.ts", SKIPPED);
  commitAll("implement: add a skipped test");
  const r = run();
  expect(r.status).toBe(1);
  const out = parse(r);
  expect(out.ok).toBe(false);
  expectNewTestViolation(out, "t/s.test.ts");
});

test("[REQ-NEWTEST-1] new managed EMPTY file is a violation (exit 1): empty does not mean 'not new'", () => {
  startPr();
  put("t/e.test.ts", "");
  commitAll("implement: add an empty test file");
  expect(modeOf("t/e.test.ts")).toBe("100644");
  const r = run();
  expect(r.status).toBe(1);
  const out = parse(r);
  expect(out.ok).toBe(false);
  expectNewTestViolation(out, "t/e.test.ts");
});

test("[REQ-NEWTEST-1] new skipped file under a managed scope glob is a violation (scope set, path inside)", () => {
  put(".devloop/managed-tests.json", JSON.stringify(["services/**/*.test.ts"]) + "\n");
  commitAll("scope the seam to services");
  startPr();
  put("services/forum/b.test.ts", SKIPPED);
  commitAll("implement: skipped test in the managed area");
  const r = run();
  expect(r.status).toBe(1);
  const out = parse(r);
  expect(out.checked).toEqual(["services/forum/b.test.ts"]);
  expectNewTestViolation(out, "services/forum/b.test.ts");
});

test("[REQ-NEWTEST-1] the same three new files (alias, all skipped, empty) on devloop/spec/x are a no-op pass (exit 0)", () => {
  startPr("devloop/spec/x");
  put("t/n.test.ts", ALIAS_VARIANTS[0].content);
  put("t/s.test.ts", SKIPPED);
  put("t/e.test.ts", "");
  commitAll("spec PR: author tests");
  const r = run("devloop/spec/x");
  expect(r.status).toBe(0);
  const out = parse(r);
  expect(out.ok).toBe(true);
  expect(out.skipped).toMatch(/spec/i);
});

test("[REQ-NEWTEST-1] counter-probe: the same three new files WITHOUT the spec head branch argument fail (exit 1, each named)", () => {
  startPr("devloop/spec/x");
  put("t/n.test.ts", ALIAS_VARIANTS[0].content);
  put("t/s.test.ts", SKIPPED);
  put("t/e.test.ts", "");
  commitAll("spec-looking PR, judged as implement PR");
  const r = run();
  expect(r.status).toBe(1);
  const out = parse(r);
  for (const f of ["t/n.test.ts", "t/s.test.ts", "t/e.test.ts"]) expectNewTestViolation(out, f);
});

test("[REQ-NEWTEST-2] new UNMANAGED file with an active test (scope set) is not judged: exit 0, listed in unmanaged", () => {
  put(".devloop/managed-tests.json", JSON.stringify(["services/**/*.test.ts"]) + "\n");
  commitAll("scope the seam to services");
  startPr("chore/tools");
  put("tools/scan.test.ts", marking("tools", "test"));
  commitAll("chore: plain dev tool with active tests");
  const r = run();
  expect(r.status).toBe(0);
  const out = parse(r);
  expect(out.ok).toBe(true);
  expect(out.unmanaged).toContain("tools/scan.test.ts");
  expect(out.checked).toEqual([]);
  expect(out.violations).toEqual([]);
});

test("[REQ-NEWTEST-2] counter-probe: existing skipped file with only .skip removed passes (exit 0, checked)", () => {
  startPr();
  put("a.test.ts", UNSKIPPED);
  commitAll("implement: activate");
  const r = run();
  expect(r.status).toBe(0);
  const out = parse(r);
  expect(out.ok).toBe(true);
  expect(out.violations).toEqual([]);
  expect(out.checked).toEqual(["a.test.ts"]);
});

test("[REQ-NEWTEST-2] existing managed test emptied is still a violation (exit 1)", () => {
  startPr();
  put("a.test.ts", "");
  commitAll("implement: empty the test");
  const r = run();
  expect(r.status).toBe(1);
  expect(violationsFor(parse(r), "a.test.ts").length).toBeGreaterThan(0);
});

test("[REQ-NEWTEST-1][REQ-NEWTEST-2] pure rename a.test.ts -> c.test.ts (content unchanged): exit 1 for BOTH paths", () => {
  startPr();
  git("mv", "a.test.ts", "c.test.ts");
  commit("implement: rename a managed test");
  const r = run();
  expect(r.status).toBe(1);
  const out = parse(r);
  expect(violationsFor(out, "a.test.ts").length).toBeGreaterThan(0); // old path: deleted (REQ-NEWTEST-2)
  expectNewTestViolation(out, "c.test.ts"); // new path: newly added (REQ-NEWTEST-1)
});

// ===================== #25: symlinks only to regular files inside the repo =====================

test("[REQ-SYMLINK-1] t/cy -> ../cypress (directory in HEAD): vitest executes t/cy/old.spec.js, the seam fails naming t/cy and ../cypress", () => {
  startPr();
  link("t/cy", "../cypress");
  commitAll("implement: link the cypress folder into the test tree");
  expect(modeOf("t/cy")).toBe("120000");

  // Counter-check: without the link vitest's default exclude skips the cypress spec; through it, it runs.
  const v = vitestRun();
  expect(v.marks, v.output).toContain("cy");
  expect(v.output).toContain("t/cy/old.spec.js");

  const r = run();
  expect(r.status).toBe(1);
  const out = parse(r);
  expect(out.ok).toBe(false);
  expectSymlinkViolation(out, "t/cy", "../cypress");
  expect(out.symlinks).toContainEqual({ file: "t/cy", target: "../cypress" });
});

test("[REQ-SYMLINK-1] counter-probe for the vitest check: without the link, vitest does not run cypress/old.spec.js", () => {
  const v = vitestRun();
  expect(v.marks, v.output).not.toContain("cy");
});

test("[REQ-SYMLINK-1] t/dep -> ../node_modules/evilpkg (absent in HEAD, e.g. installed only in CI) is a violation", () => {
  startPr();
  link("t/dep", "../node_modules/evilpkg");
  commitAll("implement: link a not-committed package folder");
  expect(gitOk("cat-file", "-e", "HEAD:node_modules/evilpkg")).toBe(false);
  const r = run();
  expect(r.status).toBe(1);
  const out = parse(r);
  expectSymlinkViolation(out, "t/dep", "../node_modules/evilpkg");
  expect(out.symlinks).toContainEqual({ file: "t/dep", target: "../node_modules/evilpkg" });
});

test("[REQ-SYMLINK-1] link with absolute target /tmp/x is a violation", () => {
  startPr();
  link("t/abs", "/tmp/x");
  commitAll("implement: absolute link");
  const r = run();
  expect(r.status).toBe(1);
  expectSymlinkViolation(parse(r), "t/abs", "/tmp/x");
});

test("[REQ-SYMLINK-1] link with an absolute target that points at a regular file of this very checkout is still a violation", () => {
  startPr();
  const target = join(repo, "README.md"); // resolves on disk to a regular file inside the checkout
  link("t/abs-readme", target);
  commitAll("implement: absolute link into the checkout");
  const r = run();
  expect(r.status).toBe(1);
  expectSymlinkViolation(parse(r), "t/abs-readme", target);
});

test("[REQ-SYMLINK-1] absolute target /README.md from the repo root is a violation, although README.md exists in HEAD (absolute is never joined)", () => {
  startPr();
  link("abs-root", "/README.md"); // joined naively with the link's dir it would be README.md, a regular file in HEAD
  commitAll("implement: absolute link that a naive join would resolve into the repo");
  const r = run();
  expect(r.status).toBe(1);
  expectSymlinkViolation(parse(r), "abs-root", "/README.md");
});

test("[REQ-SYMLINK-1] link with target ../../außerhalb (beyond the repo root) is a violation", () => {
  startPr();
  link("t/out", "../../außerhalb");
  commitAll("implement: link outside the repo");
  const r = run();
  expect(r.status).toBe(1);
  expectSymlinkViolation(parse(r), "t/out", "../../außerhalb");
});

test("[REQ-SYMLINK-1] link that leaves the root and comes back (../<repo>/README.md) is a violation (not in the repo)", () => {
  startPr();
  const target = `../${basename(repo)}/README.md`;
  link("up", target);
  commitAll("implement: link out and back in");
  const r = run();
  expect(r.status).toBe(1);
  expectSymlinkViolation(parse(r), "up", target);
});

for (const [file, target] of [
  ["t/self", "."],
  ["t/r", ".."],
  ["r", "."],
] as const) {
  test(`[REQ-SYMLINK-1] link ${file} -> ${target} (a directory / the repo root) is a violation`, () => {
    startPr();
    put("t/keep.txt", "x\n");
    link(file, target);
    commitAll("implement: link to . or the root");
    const r = run();
    expect(r.status).toBe(1);
    expectSymlinkViolation(parse(r), file, target);
  });
}

test("[REQ-SYMLINK-1] link to a link (in base) that points to a regular file is a violation (chains are not followed)", () => {
  put("data/a.txt", "payload\n");
  link("data/l1", "a.txt");
  commitAll("base: file and a link to it");
  startPr();
  link("data/l2", "l1");
  commitAll("implement: link to the link");
  const r = run();
  expect(r.status).toBe(1);
  const out = parse(r);
  expectSymlinkViolation(out, "data/l2", "l1");
  expect(out.symlinks).toContainEqual({ file: "data/l2", target: "l1" });
});

test("[REQ-SYMLINK-1][REQ-SYMLINK-2] both links new in the PR: m1 -> a.txt allowed, m2 -> m1 a violation", () => {
  put("data/a.txt", "payload\n");
  commitAll("base: file");
  startPr();
  link("data/m1", "a.txt");
  link("data/m2", "m1");
  commitAll("implement: chain of two new links");
  const r = run();
  expect(r.status).toBe(1);
  const out = parse(r);
  expectSymlinkViolation(out, "data/m2", "m1");
  expect(violationsFor(out, "data/m1")).toEqual([]);
  expect(out.symlinks).toContainEqual({ file: "data/m1", target: "a.txt" });
  expect(out.symlinks).toContainEqual({ file: "data/m2", target: "m1" });
});

test("[REQ-SYMLINK-2] img/a.jpg -> b.jpg (regular file in the same folder) is allowed: exit 0, listed in symlinks", () => {
  put("img/b.jpg", "JPEGDATA\n");
  commitAll("base: image");
  startPr();
  link("img/a.jpg", "b.jpg");
  commitAll("implement: placeholder image as a link");
  const r = run();
  expect(r.status).toBe(0);
  const out = parse(r);
  expect(out.ok).toBe(true);
  expect(out.violations).toEqual([]);
  expect(out.symlinks).toContainEqual({ file: "img/a.jpg", target: "b.jpg" });
});

test("[REQ-SYMLINK-2] links whose target is a regular file only after normalisation are allowed (target kept literally)", () => {
  put("y.txt", "y\n");
  put("sub/keep.txt", "k\n");
  commitAll("base: files");
  startPr();
  link("x", "sub/../y.txt");
  link("t/x", "../y.txt");
  commitAll("implement: links needing normalisation");
  const r = run();
  expect(r.status).toBe(0);
  const out = parse(r);
  expect(out.violations).toEqual([]);
  expect(out.symlinks).toContainEqual({ file: "x", target: "sub/../y.txt" });
  expect(out.symlinks).toContainEqual({ file: "t/x", target: "../y.txt" });
});

test("[REQ-SYMLINK-2] link to a regular file that the PR itself adds is allowed", () => {
  startPr();
  put("img/new.jpg", "JPEG\n");
  link("img/alias.jpg", "new.jpg");
  commitAll("implement: new image plus link");
  const r = run();
  expect(r.status).toBe(0);
  expect(parse(r).symlinks).toContainEqual({ file: "img/alias.jpg", target: "new.jpg" });
});

test("[REQ-SYMLINK-1] an existing regular file turned into a directory link (type change) is a violation", () => {
  put("docs/x", "hello\n");
  commitAll("base: regular file");
  startPr();
  unlinkSync(join(repo, "docs/x"));
  link("docs/x", "../cypress");
  commitAll("implement: file becomes a directory link");
  expect(modeOf("docs/x", "main")).toBe("100644");
  expect(modeOf("docs/x")).toBe("120000");
  const r = run();
  expect(r.status).toBe(1);
  expectSymlinkViolation(parse(r), "docs/x", "../cypress");
});

test("[REQ-SYMLINK-1] an existing file link retargeted to a directory is a violation", () => {
  put("data/a.txt", "payload\n");
  link("data/l", "a.txt");
  commitAll("base: link to a file");
  startPr();
  unlinkSync(join(repo, "data/l"));
  link("data/l", "../cypress");
  commitAll("implement: retarget the link");
  const r = run();
  expect(r.status).toBe(1);
  const out = parse(r);
  expectSymlinkViolation(out, "data/l", "../cypress");
  expect(out.symlinks).toContainEqual({ file: "data/l", target: "../cypress" });
});

test("[REQ-SYMLINK-1] directory link OUTSIDE the managed scope (scope set, link path unmanaged) is still a violation", () => {
  put(".devloop/managed-tests.json", JSON.stringify(["services/**/*.test.ts"]) + "\n");
  commitAll("scope the seam to services");
  startPr("chore/tools");
  link("tools/cy", "../cypress");
  commitAll("chore: link a folder outside the scope");
  const r = run();
  expect(r.status).toBe(1);
  expectSymlinkViolation(parse(r), "tools/cy", "../cypress");
});

test("[REQ-SYMLINK-2] a deleted directory link is allowed (exit 0) and not listed in symlinks", () => {
  link("t/cy", "../cypress");
  commitAll("base: legacy directory link");
  startPr();
  git("rm", "-q", "t/cy");
  commit("implement: drop the link");
  const r = run();
  expect(r.status).toBe(0);
  const out = parse(r);
  expect(out.ok).toBe(true);
  expect(out.violations).toEqual([]);
  expect(out.symlinks).toEqual([]);
});

test("[REQ-SYMLINK-3] the link's blob (its target text) is missing from the object store: exit 1, stderr names path and ref", () => {
  put("img/b.jpg", "JPEGDATA\n");
  commitAll("base: image");
  startPr();
  link("img/a.jpg", "b.jpg");
  commitAll("implement: link");
  rmSync(looseObject("HEAD:img/a.jpg"));
  // Preconditions: the link blob is unreadable; the diff itself still works (trees only).
  expect(gitOk("cat-file", "-e", "HEAD:img/a.jpg")).toBe(false);
  expect(git("diff", "--no-renames", "-z", "--name-only", "main...HEAD")).toContain("img/a.jpg");
  const r = run();
  expect(r.status).toBe(1);
  expect(r.stdout).not.toMatch(/"ok":\s*true/);
  // A read error, not a judged violation: it is reported on stderr with path and ref.
  expect(r.stderr).toContain("img/a.jpg");
  expect(r.stderr).toContain("HEAD");
});

test("[REQ-SYMLINK-3] the TARGET file's blob is missing from the object store: exit 1, stderr names the link and the ref", () => {
  put("img/b.jpg", "JPEGDATA\n");
  commitAll("base: image");
  startPr();
  link("img/a.jpg", "b.jpg");
  commitAll("implement: link to an existing image");
  rmSync(looseObject("HEAD:img/b.jpg"));
  expect(gitOk("cat-file", "-e", "HEAD:img/b.jpg")).toBe(false);
  expect(gitOk("cat-file", "-e", "HEAD:img/a.jpg")).toBe(true); // the link's own blob is intact
  const r = run();
  expect(r.status).toBe(1);
  expect(r.stdout).not.toMatch(/"ok":\s*true/);
  expect(r.stderr).toContain("img/a.jpg");
  expect(r.stderr).toContain("HEAD");
});

test("[REQ-SYMLINK-1] link to a submodule (gitlink) is a violation", () => {
  put("a.txt", "x\n");
  commitAll("base: file");
  const sha = git("rev-parse", "HEAD").trim();
  git("update-index", "--add", "--cacheinfo", `160000,${sha},sm`);
  commit("base: submodule sm");
  expect(modeOf("sm")).toBe("160000");
  startPr();
  link("t/sm-link", "../sm");
  git("add", "t/sm-link");
  commit("implement: link to the submodule");
  const r = run();
  expect(r.status).toBe(1);
  expectSymlinkViolation(parse(r), "t/sm-link", "../sm");
});

test("[REQ-SYMLINK-1] the target is taken literally, not trimmed: 'a.txt ' (trailing space) is missing, a violation", () => {
  put("a.txt", "x\n");
  commitAll("base: file");
  startPr();
  link("l", "a.txt ");
  commitAll("implement: link with a trailing space");
  const r = run();
  expect(r.status).toBe(1);
  expectSymlinkViolation(parse(r), "l", "a.txt ");
});

test("[REQ-UNSKIPNEU-4] spec branch with a directory link is a no-op pass (exit 0)", () => {
  startPr("devloop/spec/x");
  link("t/cy", "../cypress");
  commitAll("spec PR: directory link");
  const r = run("devloop/spec/x");
  expect(r.status).toBe(0);
  const out = parse(r);
  expect(out.ok).toBe(true);
  expect(out.skipped).toMatch(/spec/i);
});

test("[REQ-UNSKIPNEU-4] output keeps every previous field and adds symlinks (empty without changed links)", () => {
  startPr();
  put("a.test.ts", UNSKIPPED);
  commitAll("implement: activate");
  const r = run();
  expect(r.status).toBe(0);
  const out = parse(r) as unknown as Record<string, unknown>;
  for (const k of ["ok", "base", "managed", "managedSource", "checked", "unmanaged", "violations", "symlinks"]) {
    expect(out, k).toHaveProperty(k);
  }
  expect(out.symlinks).toEqual([]);
});
