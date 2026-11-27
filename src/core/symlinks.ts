// Symlink rule of the unskip seam (#25): every symlink a PR creates or re-points must resolve to a
// REGULAR FILE inside the repo (in HEAD). vitest follows directory links into trees that are never
// committed (node_modules) or never run by default (cypress), so the link path alone decides nothing.
import { execFileSync } from "node:child_process";
import { posix } from "node:path";

export interface DiffEntry {
  path: string;
  /** Mode in HEAD ("000000" = deleted). */
  newMode: string;
  newOid: string;
}

export class SymlinkReadError extends Error {}

const run = (repo: string, args: string[], input?: string, maxBuffer = 256 * 1024 * 1024): Buffer => {
  try {
    return execFileSync("git", ["-C", repo, "--literal-pathspecs", ...args], {
      stdio: ["pipe", "pipe", "pipe"],
      input,
      maxBuffer,
    });
  } catch (e) {
    const err = e as { stderr?: unknown; message?: string };
    throw new SymlinkReadError(String(err.stderr ?? "").trim() || err.message || String(e));
  }
};

/** `git diff --raw -z --no-renames --no-abbrev`: ":om nm oo no S\0path\0" records. */
export function parseRawDiff(raw: string): DiffEntry[] {
  const parts = raw.split("\0");
  const out: DiffEntry[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const m = /^:(\d+) (\d+) ([0-9a-f]+) ([0-9a-f]+) (\w)$/.exec(parts[i]);
    if (!m) {
      if (parts[i] === "") break;
      throw new SymlinkReadError(`unparsable diff record ${JSON.stringify(parts[i])}`);
    }
    out.push({ path: parts[i + 1], newMode: m[2], newOid: m[4] });
  }
  return out;
}

export const rawDiff = (repo: string, base: string): DiffEntry[] =>
  parseRawDiff(
    run(repo, ["diff", "--raw", "-z", "--no-renames", "--no-abbrev", `${base}...HEAD`]).toString("utf8"),
  );

/** Link target -> repo-relative resolved path, or null if absolute / escaping / root / empty. */
export function resolveLinkTarget(linkPath: string, target: string): string | null {
  if (target === "" || target.startsWith("/") || target.endsWith("/") || target.includes("\0")) return null;
  const resolved = posix.normalize(posix.join(posix.dirname(linkPath), target));
  if (resolved === "." || resolved === ".." || resolved.startsWith("../") || resolved.startsWith("/")) {
    return null;
  }
  return resolved;
}

/** Contents of the given blobs (one `cat-file --batch` call). */
export function readBlobs(repo: string, oids: string[]): Map<string, string> {
  const res = new Map<string, string>();
  if (oids.length === 0) return res;
  const buf = run(repo, ["cat-file", "--batch"], oids.join("\n") + "\n", 1024 * 1024 * 1024);
  let pos = 0;
  for (const oid of oids) {
    const nl = buf.indexOf(10, pos);
    const header = nl < 0 ? "" : buf.subarray(pos, nl).toString("utf8");
    const m = /^([0-9a-f]+) (\w+) (\d+)$/.exec(header);
    if (!m || m[2] !== "blob") throw new SymlinkReadError(`cannot read blob ${oid} (${header || "no output"})`);
    const size = Number(m[3]);
    res.set(oid, buf.subarray(nl + 1, nl + 1 + size).toString("utf8"));
    pos = nl + 1 + size + 1;
  }
  return res;
}

/** HEAD entries (mode) of the given exact paths; absent paths are not in the map. One call per chunk. */
export function headModes(repo: string, paths: string[]): Map<string, { mode: string; oid: string }> {
  const res = new Map<string, { mode: string; oid: string }>();
  for (let i = 0; i < paths.length; i += 500) {
    const chunk = paths.slice(i, i + 500);
    const raw = run(repo, ["ls-tree", "-z", "HEAD", "--", ...chunk]).toString("utf8");
    for (const rec of raw.split("\0").filter((r) => r !== "")) {
      const m = /^(\d+) (\w+) ([0-9a-f]+)\t([\s\S]*)$/.exec(rec);
      if (!m) throw new SymlinkReadError("unparsable ls-tree record");
      res.set(m[4], { mode: m[1], oid: m[3] });
    }
  }
  return res;
}

export interface SymlinkResult {
  symlinks: { file: string; target: string }[];
  violations: { file: string; reason: string }[];
}

export function checkSymlinks(repo: string, entries: DiffEntry[]): SymlinkResult {
  const links = entries.filter((e) => e.newMode === "120000");
  const blobs = readBlobs(repo, [...new Set(links.map((l) => l.newOid))]);
  const infos = links.map((l) => {
    const target = blobs.get(l.newOid) as string;
    return { file: l.path, target, resolved: resolveLinkTarget(l.path, target) };
  });
  const modes = headModes(repo, [...new Set(infos.flatMap((i) => (i.resolved === null ? [] : [i.resolved])))]);
  // A regular-file target whose blob cannot be read is a read error, never "fine".
  const targetOids = [...new Set([...modes.values()].filter((e) => e.mode === "100644" || e.mode === "100755").map((e) => e.oid))];
  if (targetOids.length > 0) {
    const out = run(repo, ["cat-file", "--batch-check"], targetOids.join("\n") + "\n").toString("utf8");
    const lines = out.split("\n").filter((l) => l !== "");
    if (lines.length !== targetOids.length || lines.some((l) => !/^[0-9a-f]+ blob \d+$/.test(l))) {
      throw new SymlinkReadError(`a symlink target blob cannot be read (${lines.find((l) => !/^[0-9a-f]+ blob \d+$/.test(l)) ?? "short output"})`);
    }
  }
  const violations: { file: string; reason: string }[] = [];
  for (const i of infos) {
    const t = JSON.stringify(i.target);
    let why: string | null = null;
    if (i.resolved === null) {
      why = `outside the repo, absolute, the repo root or empty`;
    } else {
      const e = modes.get(i.resolved);
      if (!e) why = `missing in HEAD (${i.resolved})`;
      else if (e.mode !== "100644" && e.mode !== "100755") {
        why = `not a regular file in HEAD (${i.resolved}: ${e.mode === "040000" ? "directory" : e.mode === "120000" ? "symlink" : e.mode === "160000" ? "submodule" : e.mode})`;
      }
    }
    if (why !== null) {
      violations.push({
        file: i.file,
        reason: `symlink ${i.file} -> ${t}: target ${why}; a symlink must resolve to a regular file inside the repo`,
      });
    }
  }
  return { symlinks: infos.map((i) => ({ file: i.file, target: i.target })), violations };
}
