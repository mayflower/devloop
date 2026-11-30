# Lokale Kette mit Spec-Kritik, ein PR am Ende: der Mensch nimmt das Ergebnis ab — Design

> devloop, Issue #46.
>
> Ausgangslage: Der harte Spec-Review-Stopp wird in der Praxis abgenickt, nicht gelesen.
>
> Neuer Ablauf:
> - Die ganze Kette läuft lokal: Spec, Spec-Kritik mit Rückkante, Tests, Implementierung,
>   Gates, Kritik.
> - Es gibt keinen Spec-PR mehr.
> - Am Ende steht **ein** PR mit Spec, Tests und Code. Das Review des Menschen auf diesem PR
>   sichert die Kette ab.
> - Lokal hält die Kette nur bei einer echten offenen Produktentscheidung.
>
> Status: **abgenommen, Fassung 2** (2026-11-30). Sie ersetzt die am 2026-11-30 abgenommene
> Fassung 1 (Spec-PR mit bedingter Freigabe). Gründe:
> - Unter „Require review from Code Owners“ hätte GitHub für jeden Spec-PR trotzdem ein Review
>   verlangt.
> - Tobias will CI-Minuten sparen und die Kette lokal halten.
>
> Bis zur Umsetzung gilt der alte Stopp.

## Ist-Zustand (main, 7e694f6 — v0.17.0)

- **Spec-PR vor jeder Implementierung.**
  - Der Treiber öffnet nach `spec-to-tests` einen Spec-PR (`OPEN_SPEC_PR`, Branch
    `devloop/spec/<slug>`).
  - Er hält am harten `spec-review`-Stopp und mergt nach GitHub-Freigabe
    (`src/core/driver.ts:165-190`, `types.ts:7-9`).
  - Erst danach baut `implement` auf `main` auf.
- **Freigabe nur über GitHub.** Sie kommt allein aus einem GitHub-Review; „ja, weiter“ im Chat
  zählt nicht (`skills/loop/SKILL.md:23,55`).
- **CI erzwingt das Review.**
  - Jede Spec-Änderung braucht ein menschliches Review (REQ-SPECGATE-1..9).
  - Die Spec-Pfade müssen in den CODEOWNERS der Basis stehen.
- **Trennung von Tests und Code** (`verify-unskip`, #21/#25):
  - In der CI vergleicht die Prüfung den Impl-PR gegen die Tests auf `main`.
  - Neue verwaltete Testdateien sind nur auf `devloop/spec/*` erlaubt.
- **Implementierung im Draft-PR.**
  - `implement` öffnet einen Draft-PR.
  - `RUN_GATES` lässt die Gates in der CI laufen, bei jedem Push.
  - Bei T0/T1 mergt der PR nach `MARK_READY` automatisch.
- **Resume über GitHub.** `resume` rekonstruiert den Lauf aus dem PR-Zustand auf GitHub
  (`src/core/resume.ts`).
- **Kein Spec-Kritiker.** `devloop-critic` prüft nur die Implementierung.

## Messungen, auf die sich die Entscheidung stützt

- **Kritiker über die ganze Spec.** Mit der Schwere-Regel aus
  `docs/2026-11-29-spec-kritiker-liste-protokoll.md` (Anhang A) fand er eingebaute
  Fehlauslegungen als `blocker`:
  - im Prüfliste-Lauf 6 von 14,
  - im Vergleichslauf (g) von `docs/2026-11-30-spec-kritiker-abschnitte-protokoll.md` 7 von 12.
- **Abgenickter Stopp.** Ein Stopp, der nur abgenickt wird, findet nahezu nichts.
- **Rückkanten.** Fünf der sechs carrera-planer-Specs wurden nach der Abnahme per Rückkante
  korrigiert. Fehler fängt die Kette also auch später.
- **Was der Mensch am Stopp beitrug.** Belegt sind Produktentscheidungen ohne Grundlage
  (bsk #463). Sie bleiben beim Menschen (REQ-LOKAL-4).

## Entscheidung

1. **Lokal bis zum Schluss.**
   - Diese Schritte laufen lokal auf dem Feature-Branch: `specify`, `spec-critic` (mit
     Rückkante an `specify`), `spec-to-tests`, optional `spec-to-twin`, `implement`, die Gates
     (advisorisch) und `critic`.
   - Es gibt keinen Push und keinen PR davor.
2. **Ein PR am Ende.**
   - Branch `devloop/spec/<slug>`. Damit greifen die heutigen CI-Regeln für Spec-Änderungen
     unverändert: Review durch die CODEOWNERS ist Pflicht, `verify-unskip` ist No-op.
   - Das Review des Menschen ist die Abnahme, für jedes Tier. Auch bei T0/T1 gibt es keinen
     Auto-Merge ohne Review, weil der PR eine Spec-Änderung enthält.
3. **Trennung von Tests und Code lokal.**
   - Der Treiber merkt sich den Commit, in dem `spec-to-tests` die Tests geschrieben hat.
   - Vor dem PR prüft er mit `verify-unskip` gegen diesen Commit.
   - Schutz gegen ein bewusstes Umschreiben der Historie bietet nur das Review am Ende (bewusst
     akzeptiert, Tobias 2026-11-30).
4. **Lokaler Stopp nur bei offener Produktentscheidung.**
   - Der Mensch antwortet im Chat.
   - `specify` trägt die Antwort in die Spec ein.
   - Das Review am Ende zeigt sie mit.
5. **Was der PR dem Review mitgibt.**
   - REQ-Delta gegen die Basis,
   - Treffer auf Sicherheitspfade,
   - offene Befunde des Spec-Kritikers,
   - Annahmen der Spec,
   - Ledger des Implementierungs-Kritikers,
   - gegebenenfalls die Smoke-Abnahme.

## Anforderungen (EARS)

### Spec-Kritik

- **REQ-SPECKRIT-1** *(event-driven)* — Wenn `specify` eine Spec erzeugt oder geändert hat, soll
  der Treiber vor `spec-to-tests` die Station `spec-critic` starten.
- **REQ-SPECKRIT-2** *(ubiquitous)* — `spec-critic` soll prüfen nach Kategorien, Schwere-Regel und
  Zitatpflicht aus Anhang A von `docs/2026-11-29-spec-kritiker-liste-protokoll.md` (wortgleich).
  - Zusätzlich gibt es die Kategorie `offene_entscheidung` mit 2–4 Optionen (je mit Folge) und
    einer Empfehlung.
  - Die CLI `spec-critic-verdict` prüft die Ausgabe gegen ein Schema.
- **REQ-SPECKRIT-3** *(event-driven)* — Wenn das Verdikt mindestens einen `blocker` der Kategorien
  `widerspruch`, `luecke` oder `nicht_verlangt` enthält, soll der Treiber `specify` im
  Amend-Modus mit diesen Befunden starten und danach erneut `spec-critic`. Das geschieht
  höchstens 2-mal.
- **REQ-SPECKRIT-4** *(event-driven)* — Wenn nach der dritten Kritik-Runde noch `blocker` offen
  sind, soll der Treiber weiterlaufen. Die offenen Befunde gehen in den PR-Body (REQ-PR-2).
- **REQ-SPECKRIT-5** *(unwanted)* — Wenn `spec-critic` auch nach einer Wiederholung kein gültiges
  Verdikt liefert, soll der Treiber lokal anhalten (`STOP_FOR_HUMAN spec-review`) und den Grund
  nennen. Der Mensch entscheidet im Chat: weiter oder abbrechen.

### Lokaler Ablauf

- **REQ-LOKAL-1** *(ubiquitous)* — Der Treiber soll keine Aktion mehr erzeugen, die vor dem Ende
  der Kette pusht oder einen PR öffnet.
  - Wegfallen: `OPEN_SPEC_PR`, `MERGE_SPEC_PR` und der Draft-PR von `implement`.
  - `RUN_GATES` lässt die Gates lokal laufen (advisorisch). Autoritativ bleibt die CI auf dem
    PR (REQ-PR-1).
- **REQ-LOKAL-2** *(event-driven)* — Wenn die letzte Station, die Tests schreibt, fertig ist, soll
  der Executor den Commit mit den Tests als `testsCommit` im Zustand festhalten. Das ist
  `spec-to-tests`, bei eingeschaltetem Twin `spec-to-twin`. (Geändert nach Kritikerrunde 2,
  abgenommen 2026-11-30: Sonst meldet die Naht die Twin-Tests als neue Testdateien, und Repos mit
  Twin, z. B. obol, kämen nie bis zum PR.)
- **REQ-LOKAL-3** *(unwanted)* — Wenn `verify-unskip <repo> <testsCommit> devloop/<slug>` vor dem
  PR eine Verletzung oder einen Lesefehler meldet, soll der Treiber keinen PR öffnen. Die
  Verletzung geht als Defektsignal in eine neue `implement`-Runde (`RE_GEN`).
- **REQ-LOKAL-4** *(event-driven)* — Wenn das letzte gültige Verdikt des Spec-Kritikers 1–5
  `offene_entscheidung` enthält, soll der Treiber lokal mit `STOP_FOR_HUMAN decision` halten.
  - Fragen, Optionen und Empfehlung stehen im Chat.
  - Die Antwort im Chat gibt `specify` (Amend-Modus) weiter. `specify` trägt sie unter
    „Entscheidungen des Menschen“ ein.
  - Danach läuft die Kette ohne neuen Stopp weiter. Bei mehr als 5 offenen Entscheidungen
    gibt es statt dessen den Stopp `spec-review` mit dem Hinweis, dass das Issue nicht geklärt
    war.
- **REQ-LOKAL-5** *(ubiquitous)* — Den Laufzustand (DriverState, `testsCommit`, Ledger, Runden des
  Spec-Kritikers) soll der Executor nach jedem Schritt unter
  `$(git rev-parse --git-common-dir)/devloop/<slug>.json` speichern. Das liegt nicht im Repo,
  ist aber für alle Worktrees sichtbar.
  - `resume <slug>` setzt einen lokalen Lauf aus dieser Datei fort.
  - Läufe mit offenem PR rekonstruiert `resume <pr>` weiter aus GitHub.

### Der PR am Ende

- **REQ-PR-1** *(event-driven)* — Wenn der Implementierungs-Kritiker akzeptiert hat und, falls für
  das Tier eingeschaltet, Smoke bestanden ist, soll der Treiber `OPEN_PR` ausgeben.
  - Der Executor pusht `devloop/spec/<slug>` und öffnet einen PR (nicht Draft) mit Spec, Tests,
    Code und Messdatei.
  - Rote CI-Gates gehen als Defektsignal in `RE_GEN`, wie bisher.
- **REQ-PR-2** *(ubiquitous)* — Der PR-Body soll enthalten:
  - REQ-Delta gegen die Basis (`req-delta`),
  - Treffer auf Sicherheitspfade (`spec-review-need`, informativ),
  - offene Befunde des Spec-Kritikers,
  - die Annahmen der Spec,
  - die im Chat getroffenen Entscheidungen,
  - die Ledger-Tabelle.
  - Fehlt einer der Teile, steht dort „keine“.
- **REQ-PR-3** *(ubiquitous)* — Nach `OPEN_PR` soll der Treiber für **jedes** Tier am Stopp
  `merge-review` halten. Er mergt erst, wenn ein Mensch per GitHub-Review freigibt
  (`verify-review`, unverändert). T3 behält `t3-merge`.
- **REQ-PR-4** *(event-driven)* — Wenn der Mensch im PR-Review Änderungen anfordert, soll der
  Treiber die Rückkante wählen: an `specify`, wenn das Review die Spec betrifft, sonst an
  `implement`. Danach geht es erneut durch Kritik und Gates, und er pusht auf denselben PR.

### Sicherheitspfade (nur Hinweis)

- **REQ-SICHER-1** *(ubiquitous)* — `spec-review-need` soll Treffer auf `specReview.globs` (aus
  `.devloop/config.json` der Basis) melden.
  - Default: `["**/auth/**","**/security/**","**/payment/**"]`.
  - Ist das Feld ungültig, gilt alles als Treffer.
  - Das Ergebnis steht im PR-Body (REQ-PR-2) und hält die Kette nicht an. Das Review am Ende
    ist für jede Änderung Pflicht.
- **REQ-SICHER-2** *(ubiquitous)* — `specify` soll die geplanten Pfade unter „## Berührte Pfade“
  aufführen.

### CI

- **REQ-CI-1** *(ubiquitous)* — `verify-review`, `verify-unskip` und die Action bleiben
  unverändert.
  - Der End-PR läuft auf `devloop/spec/*`. Damit gilt REQ-SPECGATE-1..9: Review Pflicht,
    CODEOWNERS-Deckung der Spec-Pfade Pflicht.
  - `verify-unskip` ist dort No-op.
  - Ein späterer PR ohne Spec-Änderung (`devloop/<slug>`) wird von `verify-unskip` weiter voll
    geprüft.

### Messung im Betrieb

- **REQ-MESS-1** *(ubiquitous)* — Jede Kritik-Runde des Spec-Kritikers soll im PR in
  `spec-kritik.json` im Verzeichnis der Spec stehen: Runde, Befunde, Zähler, und ob ein lokaler
  Stopp ausgelöst wurde. (Geändert nach Kritikerrunde 2, abgenommen 2026-11-30: Unter `.devloop/`
  wäre jeder End-PR eine Config-Änderung und scheiterte ohne CODEOWNERS-Deckung für `.devloop/`.)
- **REQ-MESS-2** *(event-driven)* — Wenn eine Rückkante nach REQ-PR-4 an `specify` geht oder
  später eine Spec-Änderung für denselben Slug kommt, soll `specify` dort ergänzen:
  - das betroffene REQ,
  - ob ein früherer Befund des Spec-Kritikers es nannte, mit Befundnummer.

### Doku und Version

- **REQ-DOKU-1** *(ubiquitous)* — Diese Dateien sollen den neuen Ablauf beschreiben:
  `skills/loop`, `skills/specify`, `skills/resume`, `skills/spec-critic` (neu),
  `agents/devloop-specify.md`, `agents/devloop-spec-critic.md` (neu), `agents/devloop-implement.md`
  (kein PR mehr), `agents/devloop-smoke.md` und `USAGE.md`.
  - `specify` stellt im Normalfall keine Fragen und hält Kleinigkeiten unter „## Annahmen“
    fest.
  - `USAGE.md` beschreibt:
    - die Änderung für Ziel-Repos (keine neue Pflicht; Spec-Pfade bleiben in CODEOWNERS);
    - dass T0/T1 nicht mehr automatisch mergen;
    - `specReview.globs`.
  - Version 0.18.0.

## Geänderte Erwartungen bestehender Tests

- `test/core/driver.test.ts`:
  - Phasen und Aktionen rund um `OPEN_SPEC_PR`/`MERGE_SPEC_PR`/`spec-pr-open`
    (`:42`, `:49`, `:54`, `:59`, `:64`, `:138`, `:156`, `:160`) werden auf den lokalen Ablauf
    umgestellt.
  - T0/T1 → `DONE` nach Auto-Merge (`:108` ff.) wird zu `merge-review`.
- `test/core/resume.test.ts:77,83,89` (Spec-PR-Phasen) werden auf den End-PR umgestellt. Dazu kommt
  der lokale Resume über die Zustandsdatei.
- `test/artifacts.test.ts:88`: Der Loop-Skill beschreibt `OPEN_PR` auf `devloop/spec/<slug>`
  statt `OPEN_SPEC_PR`/`MERGE_SPEC_PR`.
- `test/core/smoke-driver.test.ts`: `MARK_READY` entfällt; Smoke läuft vor `OPEN_PR`.
- **CI-Tests bleiben unverändert grün:** `verify-review*`, `verify-unskip*`,
  `precondition-action`.

## Detektoren (Wirkung) und Mutationsproben

- **Treiber:**
  - Keine Folge von `nextAction` erreicht vor `OPEN_PR` eine Push- oder PR-Aktion
    (Eigenschaftstest über alle Phasen).
  - `spec-critic` nach `specify`.
  - Rückkante höchstens 2-mal.
  - `decision` bei 1–5, `spec-review` bei > 5 und bei ungültigem Verdikt.
  - `merge-review` für T0–T2 nach `OPEN_PR`.
- **Lokale Trennung:** Gegen ein echtes Git-Repo mit `testsCommit` gilt:
  - Ein geänderter Assert ergibt keinen `OPEN_PR`, sondern `RE_GEN`.
  - Nur `.skip` entfernt ergibt `OPEN_PR`.
- **Mutationen, die rot werden müssen:**
  - Rundenlimit entfernt;
  - `merge-review` für T0/T1 entfernt (Auto-Merge zurück);
  - `verify-unskip`-Prüfung vor `OPEN_PR` übersprungen;
  - `OPEN_PR` vor dem akzeptierten Kritiker;
  - fail-closed bei ungültigem Verdikt entfernt.

## Kritiker-Abbruchbedingung (vor dem Start festgelegt)

- Höchstens 2 Runden.
- Blockierend ist nur ein falsches Verhalten auf einem realen Nutzungspfad:
  - eine Kette, die ohne menschliches Review mergen würde;
  - eine Kette, die vor dem Ende pusht oder einen PR öffnet;
  - ein Testbruch, der die lokale Trennung passiert.
- Konstruierte Randfälle sind Grenzen.

## Bekannte Grenzen

- **Lokale Trennung ist schwächer als die heutige CI-Prüfung.** Ein Agent, der die Historie
  umschreibt, kann sie umgehen. Das Review am Ende ist die einzige serverseitige Absicherung
  (bewusst akzeptiert).
- **Spec-Kritiker findet nicht alles.** Er fand in den Experimenten etwa 60 % der eingebauten
  Fehlauslegungen. Den Rest muss das Review am Ende oder eine spätere Rückkante finden.
- **T0/T1 mergen nicht mehr automatisch.** Jede devloop-Änderung trägt eine Spec und braucht
  deshalb ein Review.
- **Kein Zwischenstand auf GitHub.** Ein abgebrochener Lauf existiert nur lokal (Zustandsdatei,
  Branch). Geht die Maschine verloren, ist er weg.
- **Globale Regel des Maintainers.** Die Regel „harter Spec-Stopp“ in `~/.claude/CLAUDE.md` wird
  nach der Umsetzung angepasst, nicht in dieser Spec.

## Folge-Issues

- Messdaten auswerten (REQ-MESS-*), sobald 10 Features damit gelaufen sind.
