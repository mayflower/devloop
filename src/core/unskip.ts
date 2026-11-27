// The unskip seam (Obol pilot §4): spec-to-tests writes the COMPLETE test, skipped; implement
// may ONLY remove `.skip`. This is where the test<->code separation (§11 #3) stands or falls,
// so it is machine-audited here (not prompt-trusted).
//
// isUnskipOnly(old, new) is true iff `new` can be produced from `old` by DELETING zero or more
// `.skip` tokens — nothing else. Editing an assertion/title, adding/removing a test, or ADDING
// a `.skip` anywhere (sneaking a test off — even while unskipping another) is forbidden.

// Spec-PRs (devloop/spec/<slug>) are where spec-to-tests legitimately authors/amends/re-skips
// tests; the unskip seam constrains only the Impl-PR. The driver controls the branch prefix.
export const isSpecBranch = (branch: string): boolean => branch.startsWith("devloop/spec/");

const SKIP = ".skip";
const isWordChar = (c: string | undefined): boolean => c !== undefined && /\w/.test(c);
// A `.skip` token only counts at a word boundary (so `.skipped` is not treated as `.skip`).
const skipAt = (s: string, i: number): boolean =>
  s.startsWith(SKIP, i) && !isWordChar(s[i + SKIP.length]);

// Unified rule for the precondition-check on the implement PR: an EXISTING test file may change
// only by removing `.skip`. NEW managed test files are not judged by content at all — the CLI
// rejects them outright (they come only through a spec PR, #21).
export function isAllowedTestEdit(oldContent: string, newContent: string): boolean {
  return isUnskipOnly(oldContent, newContent);
}

export function isUnskipOnly(oldContent: string, newContent: string): boolean {
  let i = 0; // pointer into old
  let j = 0; // pointer into new
  while (i < oldContent.length && j < newContent.length) {
    if (oldContent[i] === newContent[j]) {
      i++;
      j++;
    } else if (skipAt(oldContent, i)) {
      i += SKIP.length; // a `.skip` present in old but not new -> removed (allowed)
    } else {
      return false; // a difference that is not a removed `.skip`
    }
  }
  // Drain any trailing removed `.skip` tokens in old.
  while (skipAt(oldContent, i)) i += SKIP.length;
  // Allowed only if both fully consumed: nothing in new is unmatched (no added content/skips),
  // nothing left in old except removed skips.
  return i === oldContent.length && j === newContent.length;
}
