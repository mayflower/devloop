---
name: specify
description: Erzeuge eine spec.md (User Story + EARS-Kriterien mit REQ-IDs + deterministisch abgeleitetem Tier). Einzelaufruf-Form der Station; im orchestrierten Lauf spawnt /devloop:loop dies als isolierten Subagenten. Triggers; /devloop:specify, Spec schreiben, EARS-Kriterien erarbeiten.
---

# /devloop:specify (Einzelaufruf)

Dies ist die **Standalone-Form** der specify-Station. Für orchestrierte Läufe mit den harten Stopps nutze **`/devloop:loop`** — dort läuft specify als isolierter Subagent mit frischem Kontext.

Folge der Stations-Definition `agents/devloop-specify.md`: User Story + EARS-Kriterien mit `REQ-<CTX>-<nr>`-IDs, **Tier deterministisch** via
`node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/derive-tier.js` ableiten (nie selbst wählen), `spec.md` schreiben. Keinen Code, keine Tests.

Keine Fragen im Normalfall: Kleinigkeiten stehen in `## Annahmen`, geplante Pfade in `## Berührte Pfade` (daraus leitest du das Tier ab, und Treffer auf `specReview.globs` erscheinen als Hinweis im PR-Body, nicht als Stopp). Produktentscheidungen **ratest du nicht**; der Spec-Kritiker meldet sie als offene Entscheidung.

Danach prüft in der orchestrierten Kette der **Spec-Kritiker** (`spec-critic`, Rückkante an dich im Amend-Modus, höchstens 2 Runden). Lokal hält die Kette nur an, wenn eine Produktentscheidung offen ist; deine Spec trägt die Antwort des Menschen unter „## Entscheidungen des Menschen“ ein. Alles Weitere sichert das Review des einen End-PR (siehe `/devloop:loop`). Im Einzelaufruf gibt es keinen Stopp.
