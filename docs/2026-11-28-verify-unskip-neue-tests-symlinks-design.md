# verify-unskip: keine neuen verwalteten Tests im Impl-PR, keine Symlinks auf Verzeichnisse — Design

> devloop, Issues #21 und #25. Die Unskip-Naht prüft neue Testdateien an der Form ihres Inhalts
> (Regex) und sieht nur Pfade mit Testnamen. Beides lässt aktive Tests durch, die vitest ausführt.
> Status: **abgenommen** (2026-11-28).

## Ist-Zustand (main, f1f5e84 — v0.16.0)

- `src/core/unskip.ts`: `isAllowedTestEdit(old, new)`. Für eine **neue** Datei (`old === ""`) ist
  sie erlaubt, wenn `hasActiveTest(new)` falsch ist. `hasActiveTest` sucht per Regex
  `\b(?:it|test)((?:\.\w+)*)\s*\(` nach einem Aufruf ohne `.skip`. Für eine **bestehende** Datei
  gilt `isUnskipOnly`, ein zeichengenauer Abgleich, der nur gelöschte `.skip` zulässt.
- `src/cli/verify-unskip.ts`: prüft nur geänderte Pfade, die auf `TEST_FILE` passen und im
  verwalteten Scope liegen. No-op auf `devloop/spec/*`.

Gemessene Lücken:

1. **#21, Alias:** neue Datei mit `import { test as t } from "vitest"; t("evil", …)` → Naht
   `ok: true`, vitest führt den Test aus. Ebenso `test["only"](…)`, `(test)(…)`.
2. **#25, Verzeichnis-Symlink:** PR fügt `t/cy -> ../cypress` und `t/dep -> ../node_modules/evilpkg`
   hinzu. Die Link-Pfade tragen keinen Testnamen und werden nicht betrachtet. vitest folgt den
   Links und führt `t/cy/old.spec.js` (Basis, sonst per Default-Exclude nie gelaufen) und
   `t/dep/x.test.js` (erst in CI installiert, nie committet) aus.

## Entscheidung

**#21:** Statt den Inhalt neuer Dateien zu deuten, verbietet die Naht sie. Ein PR außerhalb von
`devloop/spec/*` darf keine verwaltete Testdatei anlegen. Das entspricht dem, was
`agents/devloop-implement.md` schon heute vorschreibt („Tests hinzufügen/löschen“ ist verboten).
Neue verwaltete Tests entstehen nur im Spec-PR, und den gibt das Spec-Gate (#4) nur mit
menschlichem Review frei. Damit ist die Schreibweise des Tests gleichgültig; es gibt keine
Regex mehr, die man umgehen kann.

Der Vorschlag aus dem Issue (Tests über `vitest list` einsammeln) ist verworfen. Die Action müsste
die Abhängigkeiten des Ziel-Repos installieren und dessen vitest-Config aus dem PR-HEAD ausführen.
Die Config ist Code, den der PR selbst ändern kann, etwa um die eigene Datei aus der Liste zu
nehmen. Fail-closed ist das nur mit großem Aufwand, und es bindet devloop an vitest.

**#25:** Jeder Symlink, den der PR anlegt oder umbiegt, muss innerhalb des Repos auf eine reguläre
Datei im HEAD zeigen. Ein Ziel, das ein Verzeichnis ist, fehlt (z. B. ein erst in CI installierter
Ordner), außerhalb des Repos liegt oder selbst ein Symlink ist, ist eine Verletzung. Das gilt für
jeden geänderten Pfad, nicht nur für Testnamen und unabhängig vom verwalteten Scope: Ob unter einem
Verzeichnis verwaltete Tests landen, lässt sich am Link-Pfad nicht ablesen.

**Gemessene Kosten auf echten PRs** (bsk, 280 gemergte PRs, Stand 2026-11-28):

- Neue verwaltete Testdatei außerhalb von `devloop/spec/*`: 6 PRs (#45, #46, #61, #64, #156 nur
  geändert, #192). In allen neuen Dateien findet schon `hasActiveTest` einen aktiven Test
  (28 Dateien, 28 aktiv). Die neue Regel ändert das Urteil für **0** PRs.
- Symlinks: 10 Commits auf `main` legen Symlinks an, alle vor der devloop-Einführung (letzter
  2026-05-23). 9 davon sind versehentlich committete `node_modules`-Links (Verzeichnisse → künftig
  Verletzung, erwünscht), einer legt 4 Bild-Platzhalter als Links auf eine Datei im selben
  Ordner an (→ erlaubt). Im heutigen Baum: 0 Symlinks. obol und carrera-planer: nie ein Symlink.

## Begriffe

- **Verwaltete Testdatei:** wie bisher, ein Pfad, der auf `TEST_FILE` passt und im Scope aus
  `.devloop/managed-tests.json` liegt (fehlt die Datei: jeder Testpfad).
- **Neu angelegt:** Der Pfad fehlt in der Basis und ist im HEAD vorhanden.
- **Geänderter Symlink:** ein Pfad aus dem Diff, dessen Eintrag im HEAD ein Symlink (`120000`) ist.
  Das umfasst neue Links, umgebogene Links und Dateien, die zu Links werden.
- **Link-Ziel:** der Inhalt des Symlink-Blobs im HEAD, unverändert (kein Trimmen).
- **Aufgelöstes Ziel:** das Link-Ziel relativ zum Ordner des Links, normalisiert (`.` und `..`
  aufgelöst). Es liegt **im Repo**, wenn es weder absolut ist noch über die Wurzel hinausführt
  noch die Wurzel selbst ist.

## Anforderungen (EARS)

- **REQ-NEWTEST-1** *(unwanted)* — Wenn ein PR außerhalb von `devloop/spec/*` eine verwaltete
  Testdatei neu anlegt, soll `verify-unskip` das als Verletzung werten, unabhängig vom Inhalt der
  Datei. Die Meldung nennt, dass neue verwaltete Tests nur über einen Spec-PR (`devloop/spec/*`)
  kommen.
- **REQ-NEWTEST-2** *(ubiquitous)* — Für bestehende verwaltete Testdateien bleibt die Regel
  unverändert: Erlaubt ist nur das Entfernen von `.skip`; Löschen oder Leeren ist eine
  Verletzung. Unverwaltete Testdateien werden weiter nicht bewertet.
- **REQ-SYMLINK-1** *(unwanted)* — Wenn ein geänderter Symlink kein aufgelöstes Ziel im Repo hat
  oder sein aufgelöstes Ziel im HEAD keine reguläre Datei ist (fehlt, Verzeichnis, Symlink,
  Submodul), soll `verify-unskip` das als Verletzung werten. Das gilt für jeden Pfad im Diff,
  unabhängig von Dateiname und verwaltetem Scope. Die Meldung nennt Link-Pfad und Link-Ziel.
- **REQ-SYMLINK-2** *(ubiquitous)* — Ein geänderter Symlink, dessen aufgelöstes Ziel im HEAD eine
  reguläre Datei ist, bleibt erlaubt, sofern er nicht selbst eine verwaltete Testdatei ist (dann
  gilt REQ-UNSKIPCONTENT-4 unverändert). Gelöschte Symlinks sind erlaubt.
- **REQ-SYMLINK-3** *(unwanted)* — Wenn Eintrag oder Ziel eines geänderten Pfads nicht gelesen
  werden kann, soll `verify-unskip` mit Exit 1 fehlschlagen und Pfad und Ref nennen (wie
  REQ-UNSKIPCONTENT-3).
- **REQ-UNSKIPNEU-4** *(ubiquitous)* — Unverändert bleiben: No-op auf `devloop/spec/*`,
  Pfadermittlung, Lesen des Scopes aus der Basis, Aufruf und Exit-Codes. Das Ausgabeformat
  bekommt ein Feld `symlinks` mit den geprüften geänderten Symlinks; die übrigen Felder bleiben.
  Je Pfad steht höchstens eine Verletzung in `violations`, Rangfolge: Typ (REQ-UNSKIPCONTENT-4) vor
  REQ-NEWTEST-1 vor REQ-SYMLINK-1. Der Exit-Code bleibt 1, sobald eine greift.
- **REQ-UNSKIPNEU-5** *(ubiquitous)* — `USAGE.md`, `agents/devloop-implement.md` und
  `agents/devloop-spec-to-tests.md` sollen nennen: Neue verwaltete Tests nur im Spec-PR;
  Symlinks nur auf reguläre Dateien im Repo.

## Geänderte Erwartungen bestehender Tests

Diese Tests prüfen bisher, dass eine neue, vollständig geskippte Datei außerhalb eines Spec-Branches
durchgeht. Nach REQ-NEWTEST-1 ist sie eine Verletzung; die Erwartung kehrt sich um:

- `test/cli/verify-unskip-inhalte.test.ts`: „counter-probe: new 1.2 MB file with all tests skipped
  passes“ (REQ-UNSKIPCONTENT-1) und „a plainly absent path (new file …) is NOT a read error: exit 0
  for a new skipped file“ (REQ-UNSKIPCONTENT-2). Neue Gegenprobe für beide: dieselbe Konstruktion
  als **bestehende** geskippte Datei, PR entfernt nur `.skip` → Exit 0. Damit bleibt geprüft, dass
  Größe und „fehlt in der Basis“ kein Lesefehler sind (Exit 1 mit Lesefehler-Meldung vs. Exit 1 mit
  REQ-NEWTEST-1-Meldung unterscheiden).
- `test/core/unskip.test.ts`: die Fälle zu `hasActiveTest` und „a NEW test file … is allowed iff
  every test is skipped“ entfallen bzw. werden auf die neue Regel umgestellt.
- `test/cli/verify-unskip.test.ts` „spec PR: a NEW all-skipped test file is allowed (exit 0)“: läuft
  auf Branch `spec` ohne Head-Branch-Argument, also als Impl-PR, und wird nach REQ-NEWTEST-1 rot.
  Der Titel meint den Spec-PR; der Test bekommt deshalb `devloop/spec/b` als Head-Branch und bleibt
  bei Exit 0 (No-op). (Nachgetragen nach der Teststation, 2026-11-28.)
- Alle übrigen bestehenden Tests bleiben unverändert grün.

## Detektoren (Wirkung) und Mutationsproben

CLI-Tests gegen `dist/cli/verify-unskip.js` in echten temporären Git-Repos:

| Fall | Erwartung | tötet Mutation |
|---|---|---|
| neue verwaltete Datei mit `import { test as t }`, `t("evil")`; vitest führt sie aus (im Test gegengeprüft) | Exit 1, REQ-NEWTEST-1-Meldung | Inhalt statt Existenz bewertet |
| neue verwaltete Datei, alle Tests geskippt | Exit 1 | dto. |
| neue verwaltete leere Datei | Exit 1 | „leer = nicht neu“ |
| dieselben drei auf `devloop/spec/x` | Exit 0 (No-op) | Spec-Branch nicht ausgenommen |
| neue **unverwaltete** Datei mit aktivem Test (Scope gesetzt) | Exit 0, in `unmanaged` | Scope bei neuen Dateien ignoriert |
| bestehende geskippte Datei, nur `.skip` entfernt | Exit 0 | — (Gegenprobe) |
| Datei im PR umbenannt (alter Pfad gelöscht, neuer angelegt) | Exit 1 | — (wie bisher, jetzt mit beiden Gründen) |
| `t/cy -> ../cypress` (Verzeichnis in HEAD); vitest führt `t/cy/old.spec.js` aus | Exit 1, Meldung nennt `t/cy` und `../cypress` | Symlinks ohne Testnamen übergangen |
| `t/dep -> ../node_modules/evilpkg` (fehlt in HEAD) | Exit 1 | „fehlt“ als erlaubt |
| Link mit absolutem Ziel `/tmp/x` bzw. `../../außerhalb` | Exit 1 | Ziel außerhalb nicht geprüft |
| Link auf `.` bzw. auf die Wurzel (`t/r -> ..`) | Exit 1 | Wurzel als Ziel erlaubt |
| Link auf einen Link, der auf eine Datei zeigt | Exit 1 | Ketten verfolgt statt abgelehnt |
| Link `img/a.jpg -> b.jpg` (reguläre Datei im selben Ordner) | Exit 0, in `symlinks` | jeder Symlink verboten |
| Link `x -> sub/../y.txt` (reguläre Datei nach Normalisierung) | Exit 0 | Normalisierung fehlt |
| bestehende Datei wird zum Verzeichnis-Link (Typwechsel) | Exit 1 | nur neue Pfade geprüft |
| bestehender Datei-Link wird auf ein Verzeichnis umgebogen | Exit 1 | nur neue Pfade geprüft |
| Verzeichnis-Link im Scope **außerhalb** (Scope gesetzt, Link-Pfad unverwaltet) | Exit 1 | Scope auf Symlinks angewandt |
| gelöschter Verzeichnis-Link | Exit 0 | Löschung als Änderung gewertet |
| Ziel-Blob des Links nicht lesbar (Objekt entfernt) | Exit 1, nennt Pfad und Ref | Lesefehler als „fehlt“ |
| Spec-Branch mit Verzeichnis-Link | Exit 0 (No-op) | — |

Mutationen werden im Implementierungs-PR gefahren und mit Ergebnis in der PR-Beschreibung
dokumentiert.

## Umsetzung (Skizze, nicht bindend)

- `hasActiveTest` und der Zweig „neu“ in `isAllowedTestEdit` entfallen.
- Einträge aller geänderten Pfade im HEAD möglichst in einem Aufruf lesen (z. B.
  `git diff --raw -z`), nicht ein `ls-tree` pro Pfad.
- Versionssprung **v0.17.0**.

## Kritiker-Abbruchbedingung (vor dem Start festgelegt)

Höchstens zwei Kritikerrunden. Blockierend ist nur eine falsche Zahl auf einem realen Pfad: ein
gemergter PR aus bsk, obol, carrera-planer oder devloop, dessen Urteil der neue Stand falsch fällt,
oder eine Konstruktion, bei der vitest einen Test ausführt, den die Naht durchlässt. Alles andere
wird unter „Bekannte Grenzen“ dokumentiert.

## Bekannte Grenzen (dokumentiert, keine eigene Runde)

- **Testdatei-Erkennung bleibt `TEST_FILE`:** Ein eigenes `include` in der vitest-Config, ein
  anderer Runner oder ein Pfad mit Zeilenende am Ende (`x.test.ts<LF>`, Grenze aus #15) wird nicht
  als Testdatei erkannt. Eine neue solche Datei ist damit weiter nicht verwaltet. Folge-Issue #39.
- **Symlinks, die schon in der Basis liegen,** prüft die Naht nicht. Ein bestehender
  Verzeichnis-Link bringt neue Dateien in seinem Ziel mit; die erscheinen im Diff aber unter ihrem
  echten Pfad und werden dort wie jede Datei geprüft. Lücke nur, wenn der echte Pfad unverwaltet
  und der Link-Pfad verwaltet ist.
- **Zwischen-Symlinks im Ziel:** Führt das Ziel durch einen Ordner, der selbst ein Symlink ist,
  findet Git dort keinen Eintrag; das Ziel gilt als fehlend (Verletzung, fail-closed).
- **Spec-PRs** bleiben No-op, auch für Symlinks. Sie laufen über das Spec-Gate mit menschlichem
  Review.
- **Scope-unabhängige Symlink-Regel:** Repos mit engem Scope bekommen auch für Links außerhalb
  ihrer verwalteten Tests eine Verletzung. Gemessen ohne Treffer seit der devloop-Einführung.
- **Tests in Nicht-Testdateien:** Ein Impl-PR, der nur `.skip` entfernt und in einem von der
  Testdatei importierten Modul (`src/helper.ts`) ein `test(…)` ergänzt, besteht die Naht; vitest
  führt den zusätzlichen Test aus (gemessen: 2 statt 1 Test). Bestand schon auf `main` (v0.16.0).
  Schließen ließe es sich erst über einen Vergleich der Testmenge; Folge-Issue #41.
- **Lexikalische statt physischer Auflösung:** Das Link-Ziel wird rein textlich normalisiert. Liegt
  in der Basis schon ein Verzeichnis-Link (`sup -> cypress/support`), löst `t/cy -> ../sup/../e2e`
  textlich auf die reguläre Datei `e2e` auf, das Betriebssystem aber auf `cypress/e2e`. Kein
  gemessenes Repo hat einen solchen Verzeichnis-Link.
- **Submodule** (gitlinks) mit Testdateien prüft die Naht nicht. Wirkung nur, wenn die CI
  Submodule auscheckt; keine gemessene CI tut das.
- **Andere Urteile in obol:** Die Kostenmessung oben stammt aus bsk. In obol wechseln 2 von 51
  gemergten PRs von bestanden auf Verletzung (#19 `devloop/account-detail-spec`, #28
  `devloop/wallet-topup-spec`): Spec-PRs von vor der Branch-Konvention `devloop/spec/`
  (2026-06-21). Nach heutigem Vertrag ist das das gewollte Urteil.
