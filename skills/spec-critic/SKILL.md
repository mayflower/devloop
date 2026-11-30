---
name: spec-critic
description: Spec-Kritiker (#46) mit frischem Kontext, nur lesend. Prüft die ganze Spec gegen ihre Grundlage (Issue samt Kommentaren, im Spec-Kopf genannte Dokumente, constitution.md) und liefert ein strukturiertes Verdikt inkl. offener Produktentscheidungen. Einzelaufruf-Form; im orchestrierten Lauf spawnt /devloop:loop dies als isolierten Subagenten. Triggers; /devloop:spec-critic, Spec prüfen, Spec-Kritik.
---

# /devloop:spec-critic (Einzelaufruf)

Standalone-Form. Im orchestrierten Lauf nutze **`/devloop:loop`** (dort mit Rückkante an `specify` und bedingtem Spec-Stopp).

Folge `agents/devloop-spec-critic.md`: Kategorien `widerspruch`, `luecke`, `nicht_verlangt`, `offene_auslegung`, `offene_entscheidung`, Schwere `blocker`/`hinweis`, wörtliches Zitat Pflicht. Nur lesen. Ausgabe: genau ein JSON-Objekt `{"findings":[...]}` (reiner Text oder ein einziger ```json-Zaun, keine Prosa). Das Verdikt leitet `node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/spec-critic-verdict.js --round <n>` aus der **rohen** Ausgabe ab; ein Selbst-Label zählt nicht.
