# Spec-Kritik statt Spec-Stopp: der Mensch nimmt das Ergebnis ab — Design

> devloop, Issue #46. Der harte Spec-Review-Stopp wird in der Praxis abgenickt, nicht gelesen.
> Er wird ersetzt durch einen automatischen Spec-Kritiker mit Rückkante an `specify`. Der Mensch
> hält nur noch an, wenn eine Produktentscheidung offen ist, wenn ein bestehendes REQ geändert
> oder gestrichen wird oder wenn die Änderung sicherheitsrelevant ist. Das Haupttor ist die
> Abnahme des Ergebnisses.
> Status: **Entwurf** (2026-11-30). Bis zur Umsetzung gilt der alte Stopp, auch für diese Spec.

## Ist-Zustand (main, 7e694f6 — v0.17.0)

Der Spec-Stopp wirkt auf drei Ebenen:

1. **Treiber.**
   - In der Phase `spec-pr-open` gibt es nur `MERGE_SPEC_PR`, wenn
     `humanApprovals["spec-review"]` gesetzt ist, sonst `STOP_FOR_HUMAN spec-review`
     (`src/core/driver.ts:181-190`, „hard for every tier“).
   - `HARD_STOPS = ["spec-review","t3-merge"]` (`src/core/types.ts:7-9`).
   - Die Freigabe kommt nur aus einem GitHub-Review (`skills/loop/SKILL.md:23,55`).
2. **CI.**
   - `verify-review` behandelt jede Spec-Änderung (Branch `devloop/spec/*` oder Spec-Pfad im
     Diff) unabhängig vom Tier wie T2+ (REQ-SPECGATE-1..9, `src/cli/verify-review.ts:83-117,
     192-218`). Ohne Approval meldet es `pending`.
   - Die Merge-Sperre ist der Required CODEOWNER Review der Branch-Protection. Seit v0.10.0
     müssen die Spec-Pfade dafür in den CODEOWNERS stehen (`USAGE.md:57-62`).
3. **Prompts.**
   - `specify` soll Lücken mit dem Menschen klären (`agents/devloop-specify.md:13,33`).
   - Die Weiche für Spec-Nachträge (`spec-amend-class`) lebt nur im Prompt.

Weitere Befunde:

- **Kein Spec-Kritiker:** Es gibt keinen Kritiker für Specs. `devloop-critic` prüft nur die
  Implementierung, seine Rückkante geht an `implement` (`driver.ts:214`, `src/core/loop.ts:32-46`).
- **Sicherheit nicht erkennbar:** Sicherheit und Schema sind nicht getrennt erkennbar. T3 ist eine
  reine Glob-Stufe (`src/core/tier.ts`, Skelett `src/core/init.ts:73-75`: migrations, auth,
  payment, contracts).
- **Kein Abnahme-Tor:** Smoke ist opt-in je Tier (Default aus). Ein Tor, das eine menschliche
  Abnahme anhand der Anleitung verlangt, gibt es nicht. Bei T2 und T3 hält der Treiber am
  Merge-Stopp.

## Messungen, auf die sich die Entscheidung stützt

- **Kritiker über die ganze Spec:** Mit der Schwere-Regel aus
  `docs/2026-11-29-spec-kritiker-liste-protokoll.md` (Anhang A) fand er eingeschleuste
  Fehlauslegungen als `blocker`:
  - 6 von 14 (Prüfliste-Lauf);
  - 7 von 12 (Vergleichslauf (g) in `docs/2026-11-30-spec-kritiker-abschnitte-protokoll.md`).
- **Abschnittsweise Prüfung:** Sie fand nur einen mehr (8 von 12), bei etwa vierfachem Rauschen
  und sehr hohen Kosten. Sie wird nicht eingesetzt.
- **Vergleichsgröße:** Ein abgenickter Stopp findet nahezu nichts.
- **Rückkanten:** Fünf der sechs carrera-planer-Specs wurden nach der Abnahme per Rückkante
  korrigiert. Fehler fängt die Kette also auch später.
- **Was der Mensch am Stopp beitrug:** Der belegte Beitrag waren Produktentscheidungen ohne
  Grundlage (bsk #463). Diese bleiben beim Menschen (REQ-ENTSCHEID-*).

## Entscheidung

- **Normalfall:** Die Kette läuft von `specify` bis zum Merge-Stopp bzw. Auto-Merge, ohne beim
  Menschen anzuhalten.
- **Ein Mensch prüft die Spec nur in drei Fällen:**
  1. Der Spec-Kritiker meldet eine **offene Produktentscheidung**. Dann sieht der Mensch nur die
     Fragen.
  2. Der Spec-PR **ändert oder streicht ein bestehendes REQ**. Diese Abschwächungen dürfen nicht
     ohne Menschen durch; ein Agent könnte sonst seine eigene Vorgabe aufweichen. Neue REQs und
     neue Specs gelten nicht als Fall.
  3. Die Änderung ist **sicherheitsrelevant**, erkannt an konfigurierten Pfaden.
- **Nicht mehr:** Eine reine Schemaänderung ist kein Grund für einen Lese-Stopp (Entscheidung des
  Maintainers, #46).

## Begriffe

- **Spec-Kritiker:** neue Station `spec-critic`, ein frischer, nur lesender Subagent. Er prüft die
  ganze Spec gegen ihre Grundlage.
- **Grundlage:** das Issue (Text und Kommentare) und die Dokumente, die die Spec in ihrem Kopf
  nennt. Dazu die `constitution.md` des Ziel-Repos, falls vorhanden.
- **Offene Entscheidung:** eine Stelle, an der die Grundlage mehrere Lesarten zulässt, die zu
  einem für Nutzer verschiedenen Ergebnis führen, und an der die Spec keine Entscheidung des
  Menschen nennt.
- **Sicherheitspfade:** Globs aus `.devloop/config.json`, Feld `specReview.globs`, gelesen aus
  der Basis.

## Anforderungen (EARS)

### Spec-Kritiker und Rückkante

- **REQ-SPECKRIT-1** *(event-driven)* — Wenn `specify` eine Spec erzeugt oder als `anforderung`
  geändert hat, soll der Treiber vor `spec-to-tests` die Station `spec-critic` starten
  (`SPAWN_STATION spec-critic`).
- **REQ-SPECKRIT-2** *(ubiquitous)* — `spec-critic` soll wortgleich nach Kategorien, Schwere-Regel
  und Zitatpflicht aus `docs/2026-11-29-spec-kritiker-liste-protokoll.md`, Anhang A, prüfen.
  Zusätzlich gibt es die Kategorie `offene_entscheidung`. Jeder Befund dieser Kategorie nennt
  2–4 Optionen, je eine Folge für Nutzer und eine Empfehlung. Die Ausgabe folgt einem Schema; ein
  CLI `spec-critic-verdict` prüft sie.
- **REQ-SPECKRIT-3** *(event-driven)* — Wenn das Verdikt mindestens einen `blocker` der Kategorien
  `widerspruch`, `luecke` oder `nicht_verlangt` enthält, soll der Treiber `specify` im
  Amend-Modus mit diesen Befunden starten und danach erneut `spec-critic`. Das gilt höchstens 2
  Runden lang.
- **REQ-SPECKRIT-4** *(event-driven)* — Wenn nach 2 Runden noch `blocker` offen sind, soll der
  Treiber weiterlaufen und die offenen Befunde in den Spec-PR-Body und in die Abnahmeanleitung
  übernehmen (REQ-ABNAHME-1). Sie halten die Kette nicht an.
- **REQ-SPECKRIT-5** *(unwanted)* — Wenn `spec-critic` kein gültiges Verdikt liefert (Abbruch oder
  Schemafehler nach einer Wiederholung), soll der Treiber am bisherigen Spec-Review-Stopp halten
  (fail-closed).

### Wann der Mensch die Spec sieht

- **REQ-ENTSCHEID-1** *(event-driven)* — Wenn das letzte gültige Verdikt mindestens eine
  `offene_entscheidung` enthält, soll der Treiber nach dem Öffnen des Spec-PR mit
  `STOP_FOR_HUMAN decision` halten.
  - Der Spec-PR-Body listet höchstens 5 Fragen mit Optionen und Empfehlung.
  - Der Mensch antwortet per Review: Approve übernimmt die Empfehlungen, „Changes requested“ mit
    Antworten führt zu `specify` im Amend-Modus.
- **REQ-ENTSCHEID-2** *(unwanted)* — Wenn mehr als 5 offene Entscheidungen bleiben, soll der
  Treiber statt `decision` am vollen `spec-review`-Stopp halten. So viele Unklarheiten bedeuten,
  dass das Issue nicht geklärt war.
- **REQ-ENTSCHEID-3** *(event-driven)* — Wenn der Spec-PR ein bestehendes REQ ändert oder streicht
  (`req-delta`: `changed` oder `removed` nicht leer, gemessen gegen die Basis), soll der Treiber
  am `spec-review`-Stopp halten. Dasselbe gilt, wenn ein Sicherheitspfad betroffen ist
  (REQ-SICHER-1).
- **REQ-ENTSCHEID-4** *(event-driven)* — Wenn keiner der Fälle aus REQ-ENTSCHEID-1 bis -3 vorliegt,
  soll der Treiber den Spec-PR ohne menschliche Freigabe mergen (`MERGE_SPEC_PR`), sobald die
  erforderlichen Checks grün sind.

### Sicherheit

- **REQ-SICHER-1** *(event-driven)* — Wenn ein Pfad, den die Spec unter „Berührte Pfade“ nennt
  oder den der Spec-PR ändert, einen Glob aus `specReview.globs` der Basis trifft, soll die
  Änderung als sicherheitsrelevant gelten.
  - Fehlt das Feld, gilt der Default `["**/auth/**", "**/security/**", "**/payment/**"]`.
  - Ist das Feld ungültig, gilt alles als sicherheitsrelevant (fail-closed).
- **REQ-SICHER-2** *(unwanted)* — Wenn ein Impl-PR Pfade aus `specReview.globs` ändert und die
  zugehörige Spec ohne menschliche Freigabe gemergt wurde, soll `verify-review` für diesen PR
  eine gültige menschliche Approval verlangen, unabhängig vom Tier. Ohne Approval meldet es
  `pending`, bei ungültiger Approval schlägt es fehl. Das fängt Specs ab, die ihre berührten
  Pfade zu knapp angeben.
- **REQ-SICHER-3** *(ubiquitous)* — `specify` soll die geplanten Pfade unter der Überschrift
  „Berührte Pfade“ aufführen. Daraus leitet es weiterhin das Tier ab.

### CI-Anker

- **REQ-SPECGATE-10** *(event-driven)* — Wenn `verify-review` einen Spec-PR (`devloop/spec/*`)
  prüft, soll es eine menschliche Approval nur verlangen, wenn eine dieser Bedingungen gilt:
  - REQ-ENTSCHEID-3 trifft zu (REQ geändert oder gestrichen, oder Sicherheitspfad);
  - der PR-Body trägt die Marke `devloop:decision-open`, die der Treiber bei REQ-ENTSCHEID-1/-2
    setzt.

  Sonst gilt die Spec-Änderung als freigegeben, und es zählt das Tier aus dem Diff.
  REQ-SPECGATE-2/3 (Spec-Pfade durch CODEOWNERS der Basis gedeckt) bleiben unverändert, damit die
  Fälle mit Approval-Pflicht serverseitig durchsetzbar bleiben.
- **REQ-SPECGATE-11** *(unwanted)* — Wenn ein Impl-PR einen Spec-Pfad ändert, soll weiterhin
  REQ-SPECGATE-1..4 gelten (menschliche Approval). Ausgenommen ist eine Änderung, die
  `spec-amend-class` als `nachtrag` einstuft. Die Weiche für Spec-Änderungen auf dem Impl-Branch
  bleibt damit unverändert.

### Abnahme als Haupttor

- **REQ-ABNAHME-1** *(ubiquitous)* — Die Abnahmeanleitung (Station `smoke`) und, wenn `smoke` für
  das Tier aus ist, der PR-Body des Impl-PR sollen einen Abschnitt „Hinweise des Spec-Kritikers“
  enthalten. Dort stehen die nach REQ-SPECKRIT-4 offenen Befunde und die Annahmen der Spec.
- **REQ-ABNAHME-2** *(ubiquitous)* — Der Merge-Stopp für T2 und T3 bleibt unverändert. T0 und T1
  mergen weiter automatisch.

### Messung im Betrieb

- **REQ-MESS-1** *(ubiquitous)* — Jede Runde des Spec-Kritikers wird festgehalten. Der Treiber
  schreibt sie im Spec-PR nach `.devloop/spec-kritik/<slug>.json`: Runde, Befunde, Kategorien,
  Schwere und ob ein Stopp ausgelöst wurde.
- **REQ-MESS-2** *(event-driven)* — Wenn später für dieselbe Spec eine Rückkante an `specify`
  entsteht (Review mit Änderungswünschen am Merge-Stopp oder eine Spec-Änderung nach dem
  Merge), soll `specify` in derselben Datei einen Eintrag ergänzen:
  - welches REQ betroffen ist;
  - ob ein früherer Kritiker-Befund dieses REQ nannte (ja/nein, mit Befundnummer).

  Das Urteil, ob der Fehler „schon in der Spec steckte“, trifft der Mensch bei der Auswertung,
  nicht der Agent.

### Doku und Version

- **REQ-SPECKRIT-DOKU** *(ubiquitous)* — Diese Stellen sollen den neuen Ablauf beschreiben:
  - `skills/loop/SKILL.md`, `skills/specify/SKILL.md`, `skills/resume/SKILL.md`;
  - `agents/devloop-specify.md`, neu `agents/devloop-spec-critic.md`;
  - `USAGE.md`, mit Upgrade-Hinweis: Ziel-Repos behalten ihre CODEOWNERS-Deckung der
    Spec-Pfade und können `specReview.globs` setzen.

  `specify` soll im Normalfall keine Fragen stellen und Kleinigkeiten unter „Annahmen“
  festhalten. Version 0.18.0.

## Geänderte Erwartungen bestehender Tests

- `test/core/driver.test.ts`: „spec-review stop is not skippable“ (`:54`) und „spec-review is
  required for EVERY tier“ (`:64`) werden auf die neuen Bedingungen umgestellt. Die
  Gegenproben bleiben: Bei REQ-Änderung, Sicherheitspfad, ungültigem Verdikt oder mehr als 5
  offenen Entscheidungen ist der Stopp nicht überspringbar.
- `test/core/driver.test.ts:42,49`: Zwischen `specified` und `spec-to-tests` liegt jetzt
  `spec-critic`.
- `test/cli/verify-review-spec.test.ts`: Fälle, die für einen neuen Spec-PR ohne REQ-Änderung
  eine Approval verlangen (u. a. `:73`, `:154-190`), werden nach REQ-SPECGATE-10 umgestellt. Die
  Fälle zu ungedeckten Spec-Pfaden (`:137`) bleiben.
- `test/artifacts.test.ts:88`: Die Prüfung auf den Spec-PR-Fluss im Loop-Skill bekommt zusätzlich
  `spec-critic`.
- Alle übrigen Tests bleiben grün.

## Detektoren (Wirkung) und Mutationsproben

- **Treiber, Zustandsfolgen:**
  - Verdikt ohne `blocker` und ohne `offene_entscheidung` → `MERGE_SPEC_PR` ohne
    `humanApprovals`.
  - `blocker` → `SPAWN_STATION specify`, nach 2 Runden weiter.
  - `offene_entscheidung` → `STOP_FOR_HUMAN decision`.
  - REQ geändert → `STOP_FOR_HUMAN spec-review`.
  - Ungültiges Verdikt → `spec-review`.
- **`verify-review`, echte Git-Repos:**
  - neuer Spec-PR ohne REQ-Änderung, ohne Approval → `ok`, nicht `pending`;
  - Spec-PR mit geändertem REQ → `pending`;
  - Spec-PR mit Marke `devloop:decision-open` → `pending`;
  - Impl-PR auf Sicherheitspfad ohne Approval → `pending`.
- **Mutationen, die rot werden müssen:**
  - Rundenlimit entfernt;
  - `removed` aus der REQ-Prüfung genommen;
  - Default von `specReview.globs` leer;
  - fail-closed bei ungültigem Verdikt entfernt;
  - Marke `devloop:decision-open` ignoriert.

## Kritiker-Abbruchbedingung (vor dem Start festgelegt)

- Höchstens 2 Runden.
- Blockierend ist nur ein falsches Verhalten auf einem realen Nutzungspfad: ein Spec-PR, der in
  einem der Repos bsk, obol, carrera-planer oder devloop
  - ohne Menschen durchkäme, obwohl er ein REQ ändert, streicht oder einen Sicherheitspfad trifft,
  - oder ohne Grund anhielte.

  Gemessen wird an den dort gemergten Spec-PRs.
- Konstruierte Randfälle sind Grenzen.

## Bekannte Grenzen

- **Kritiker findet nicht alles:** Der Spec-Kritiker fand in den Experimenten etwa 60 % der
  eingeschleusten Fehlauslegungen. Den Rest muss die Abnahme des Ergebnisses oder eine spätere
  Rückkante finden.
- **Sicherheitspfade sind eine Pfadregel:** Eine sicherheitsrelevante Änderung außerhalb der
  konfigurierten Globs erkennt die Regel nicht.
- **Neue REQs ohne Menschen:** Neue REQs gehen ohne Menschen durch. Ein Agent kann damit Umfang
  hinzufügen, aber nichts abschwächen. Zusätzlicher Umfang fällt in der Abnahme auf.
- **Ehemalige Gründe für den Stopp:** Diese Änderung hebt REQ-SPECGATE-1 für neue Specs ohne
  REQ-Änderung auf. Der Schutz aus #4 (Spec-PR mergt bei T0/T1 ohne Review) ist damit für diesen
  Fall gewollt aufgehoben.
- **Globale Regel des Maintainers:** Die Regel „harter Spec-Stopp“ in `~/.claude/CLAUDE.md` wird
  nach der Umsetzung angepasst, nicht in dieser Spec.

## Folge-Issues

- Auswertung der Messdaten (REQ-MESS-*), sobald 10 Features damit gelaufen sind.
