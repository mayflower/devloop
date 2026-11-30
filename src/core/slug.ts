// One slug rule for everything keyed by the run slug (run-state file name, branch devloop/spec/<slug>):
// no "/" and no "..", so a slug is always a single path segment.
export const SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
export const isValidSlug = (slug: string): boolean => SLUG_RE.test(slug) && !slug.includes("..");
