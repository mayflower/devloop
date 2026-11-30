// PR body of the end-PR (#46, REQ-PR-2): what the human review gets. Fixed headings; an empty part
// reads "keine". The inputs are measured/derived by the executor (req-delta, spec-review-need,
// spec-critic verdicts, the spec's own sections, the chat decisions, the ledger table).
const NONE = "keine";
const list = (xs) => (xs.length === 0 ? NONE : xs.map((x) => `- ${x}`).join("\n"));
const oneLine = (s) => s.replace(/\s+/g, " ").trim();
export function renderPrBody(i) {
    const d = i.reqDelta;
    const delta = d.added.length + d.changed.length + d.removed.length === 0
        ? NONE
        : [
            `- neu: ${d.added.join(", ") || NONE}`,
            `- geändert: ${d.changed.join(", ") || NONE}`,
            `- gestrichen: ${d.removed.join(", ") || NONE}`,
        ].join("\n");
    const open = list(i.specCriticOpen.map((f) => `${f.req} (${f.kategorie}, ${f.schwere}): ${oneLine(f.begruendung)} [${oneLine(f.beleg)}]`));
    return [
        "## REQ-Delta",
        delta,
        "",
        "## Sicherheitspfade",
        list(i.securityHits),
        "",
        "## Offene Befunde des Spec-Kritikers",
        open,
        "",
        "## Annahmen",
        list(i.annahmen),
        "",
        "## Entscheidungen des Menschen",
        list(i.entscheidungen),
        "",
        "## Ledger",
        i.ledgerTable && i.ledgerTable.trim() !== "" ? i.ledgerTable.trim() : NONE,
        "",
    ].join("\n");
}
