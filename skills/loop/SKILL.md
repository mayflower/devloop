---
name: loop
description: Driver der agentischen Dev-Loop-Kette (lokal, EIN PR am Ende). Orchestriert specify→spec-critic→spec-to-tests→implement→critic(→smoke) als ISOLIERTE Subagenten mit frischem Kontext, hält lokal nur bei einer offenen Produktentscheidung, prüft die Test↔Code-Naht lokal (VERIFY_SEAM), öffnet erst am Ende den PR auf devloop/spec/<slug> (OPEN_PR) und hält dort am Review (merge-review für jedes Tier, T3: t3-merge). Triggers; /devloop:loop <feature>, Dev-Loop starten, orchestrierte Spec→Tests→Code→Critic-Kette.
---

# Driver: /devloop:loop

Du **dirigierst** — du arbeitest nicht. Du erzeugst **niemals selbst** Spec, Tests oder Code; Artefakte entstehen ausschließlich in den isolierten Stations-Subagenten. Deine Sicherheit hängt **nicht an dieser Anweisung**, sondern am getesteten Kern + am CI-Anker — aber du hältst dich trotzdem daran.

## Eiserne Regel

> Du triffst **keine** der Ablauf-/Stopp-Entscheidungen selbst. Du rufst `next-action` und **gehorchst** dem Ergebnis.

## 0. Wächter-Vorbedingung (zuerst, immer)

```
node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/check-guardians.js <ziel-repo>
```
Exit 1 ⇒ **verweigere den autonomen Loop**, melde die fehlenden Wächter dem Menschen und eskaliere. Kein Auto-Loop ohne Mutation-Ratchet / Semgrep-Fluchttür / geschützten Satz / `devloop-precondition-check` (§5). Fehlt der Anker, hilft `/devloop:init`.

## 1. Loop

Halte einen `DriverState` (tier, guardians, phase, twinEnabled, smokeTiers, humanApprovals, gateVerdict, specCritic, testsCommit, seam, critic, smoke, loop, loopParams). **Seit #46 läuft die ganze Kette lokal auf dem Feature-Branch `devloop/spec/<slug>`; es gibt keinen Push und keinen PR vor `OPEN_PR`.** Die Phasen: `init → specified → tests-written → [twin-written] → implemented → gated → critiqued → pr-open`. Stationsergebnisse (Worktree-Isolation) kommen per **Merge** auf den Feature-Branch zurück, nie per Dateikopie. **`twinEnabled`** liest du aus `.devloop/config.json` (`twin.enabled`, Default `false`) — ist es gesetzt, schiebt der Kern die optionale, isolierte `spec-to-twin`-Station **vor** `implement` (Schwester von `spec-to-tests`, sieht deren Tests aber **nicht**). **`testsCommit`** setzt du nach der **letzten Test-Station** auf den Commit danach (REQ-LOKAL-2): nach `spec-to-tests`, bei `twinEnabled` erst nach `spec-to-twin` (also nach Phase `twin-written`), damit auch die Twin-Dateien in der Naht-Prüfung als Basis gelten. **`humanApprovals`**: Die **lokalen** Stopps `decision` und `spec-review` beantwortet der Mensch im **Chat**; danach setzt du `humanApprovals["decision"]` bzw. `["spec-review"]` (die einzige Ausnahme von „kein ja im Chat“: lokal, das Review des End-PR sichert die Kette ab). `merge-review` und `t3-merge` setzt du **nur** aus dem **autoritativen GitHub-Review** auf dem End-PR (Anker b): `verify-review` prüft via `gh api`, ob ein **Mensch** (nicht der Agent-Bot, nicht der PR-Autor) den aktuellen HEAD freigegeben hat. **`smokeTiers`** liest du mit `node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/smoke-tiers.js <repo>` (aus `.devloop/config.json` `smoke.tiers`, Default `[]` = aus; Exit 1 bei kaputter Config → **nicht** weiterlaufen, melden) — für diese Tiers schiebt der Kern nach einem akzeptierten Critic-Verdikt die isolierte `smoke`-Station **vor** `VERIFY_SEAM`/`OPEN_PR` (Smoke lokal auf dem Branch-Stand; die Abnahme-Anleitung kommt in den PR-Body).

**Laufzustand speichern (REQ-LOKAL-5), flache Form.** Nach **jedem** Schritt:
```
echo '{"slug":"<slug>",...<DriverState inkl. testsCommit>,"ledger":<Ledger>}' | node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/run-state.js write <repo> <slug>
```
Die Datei liegt unter `$(git rev-parse --git-common-dir)/devloop/<slug>.json` (nicht im Repo, für alle Worktrees sichtbar). `/devloop:resume <slug>` liest sie (`run-state read`). Exit 1 beim Schreiben → melden, nicht weiterlaufen.

`loop` = `{iteration, gateChangedNotCode, freshContextUsed, lastRound}`; `lastRound` = `{judged, progress, oscillation}` aus dem **Ledger** (kein Zähler mehr, `errorCounts` entfällt); `loopParams` = `{maxIter}`. `critic` = `{status: "completed"|"not-run", verdict?, retried}`; Phase `critiqued` setzt du nach jedem Critic-Lauf.

**Spec-Kritik (#46).** Nach `specify` verlangt `next-action` die Station `spec-critic` (Subagent `devloop-spec-critic`, frisch, nur lesend). Du gibst ihm den Spec-Pfad und die Grundlage (Issue samt Kommentaren, im Spec-Kopf genannte Dokumente, `constitution.md`). Seine **rohe** Ausgabe — nicht dein Urteil, nicht sein Selbst-Label — an die CLI:
```
echo '<roh>' | node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/spec-critic-verdict.js --round <n>
```
`round` zählt ab 1 (eine Wiederholung nach `not-run` behält die Runde, `retried: true`; nach der Rückkante an `specify` ist es die nächste Runde). Das Ergebnis übernimmst du als `specCritic` (`completed` → `{status, round, blockers, openDecisions}`; `not-run` → `{status, round, retried}`). `blockers > 0` und `round < 3` → `next-action` verlangt `specify` im **Amend-Modus**: gib ihm die Blocker-Befunde (`widerspruch`, `luecke`, `nicht_verlangt`) als **Defektsignal**, nicht als Lösung, danach wieder `spec-critic`. Höchstens 2 Rückkanten; offene Blocker nach Runde 3 laufen **weiter** und stehen im PR-Body.

**Lokale Stopps (nur hier hält die Kette vor dem PR an).**
- `STOP_FOR_HUMAN decision` (1 bis 5 `offene_entscheidung`): zeig dem Menschen im Chat **nur die Fragen** mit Optionen, Folge für Nutzer und Empfehlung. Seine Antwort gibst du `specify` im Amend-Modus; `specify` trägt sie unter „Entscheidungen des Menschen“ ein. Dann `humanApprovals["decision"] = true` und `specCritic.openDecisions = 0` (ohne neue Kritik-Runde); die Kette läuft ohne weiteren Stopp.
- `STOP_FOR_HUMAN spec-review` (mehr als 5 offene Entscheidungen: das Issue war nicht geklärt; oder **fail-closed**: kein gültiges Spec-Kritik-Verdikt nach einer Wiederholung, nie als „keine Befunde“ gelesen): nenn den Grund. Der Mensch entscheidet im Chat, weiter oder abbrechen; bei „weiter“ `humanApprovals["spec-review"] = true`.

**Messdatei (REQ-MESS-1).** Du legst `spec-kritik.json` im **Verzeichnis der Spec** an (neben `spec.md`, landet im PR; z. B. `specs/f/spec-kritik.json`): `{"slug","stopp","runden":[{"runde","blocker","offeneEntscheidungen","befunde":[…]}],"rueckkanten":[]}` mit **jeder** Kritik-Runde; `stopp` = `"keiner"`, `"decision"` oder `"spec-review"`, je nachdem, ob und welcher lokale Stopp ausgelöst wurde. Rückkanten trägt später `specify` nach.

**Sicherheitspfade (nur Hinweis).** Vor `OPEN_PR` misst du für den PR-Body, nie per Urteil:
```
echo '{"repo":".","baseRef":"origin/<base>","specPath":"<spec>","diffPaths":[<geänderte Pfade>]}' | node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/spec-review-need.js
```
`securityHits` kommen in den PR-Body; sie halten die Kette **nicht** an (das Review am Ende ist für jede Änderung Pflicht). `specReview.globs` kommt aus der Basis-Config, Default `["**/auth/**","**/security/**","**/payment/**"]`.

**Lokale Trennung (VERIFY_SEAM, REQ-LOKAL-3).** Bei `VERIFY_SEAM` rufst du **immer** `seam-check` auf, **nie** `verify-unskip` direkt (das prüft den HEAD von `<repo>`, nicht den Feature-Branch; steht `<repo>` auf `main`, meldete es „ok“ bei einem geänderten Assert):
```
node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/seam-check.js <repo> <slug> <testsCommit>
```
`seam-check` legt einen temporären detached Worktree auf `devloop/spec/<slug>` an, verlangt `testsCommit` als Vorfahren, ruft dort `verify-unskip <tmp> <testsCommit> devloop/<slug>` auf (nicht `devloop/spec/…`, sonst No-op), wertet fail-closed aus und räumt den Worktree immer ab. stdout ist das Seam-JSON, das du unverändert als `seam` in den State übernimmst (Exit 0 nur bei `ok`). Eine Verletzung, ein Lesefehler oder ein nicht auflösbarer `testsCommit` öffnet **keinen** PR: `next-action` behandelt es wie ein rotes Gate (`nextLoopDecision`, gleiche Grenzen), die Verletzung ist das Defektsignal. `seam` im State bei jedem `RE_GEN` löschen. Grenze: Wer die Historie umschreibt, umgeht die lokale Prüfung; nur das Review am Ende sichert das ab.

**PR-Body (REQ-PR-2).** Bei `OPEN_PR` baust du ihn mit `renderPrBody` (`src/core/pr-body.js`) aus: REQ-Delta (`req-delta` gegen die Basis), `securityHits`, den offenen Befunden des Spec-Kritikers, den Annahmen der Spec, den im Chat getroffenen Entscheidungen, der Ledger-Tabelle (`renderLedgerTable`) und, falls `smoke` lief, der Abnahme-Anleitung. Teil ohne Inhalt: „keine“.

**Smoke-Ergebnis ableiten** (nur wenn `next-action` die Station `smoke` verlangt hat). Den **rohen** Bericht der Station — nicht dein Urteil, nicht ihr Selbst-Label — an die CLI:
```
echo '{"rawOutput":"<roh>","retried":<bool>}' | node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/smoke-verdict.js
```
Ergebnis `smoke` übernimmst du in den State (`retried: true` beim zweiten Lauf nach `not-run`), die Phase bleibt `critiqued`. Ob das Smoke-Gate greift, entscheidet `tier`: ab `RUN_GATES` ist das **das server-berechnete Tier aus dem Diff**, nicht das vorläufige aus der Spec. Bericht und **Abnahme-Anleitung** (`abnahme`) kommen mit `OPEN_PR` in den PR-Body (Abschnitt „Smoke-Abnahme“) — damit prüft der Mensch im Review die Intention. Der lokale Stack bleibt dafür laufen; abräumen (`cleanup` aus dem Bericht) erst nach dem Merge oder auf Zuruf. Bei `failed` gehen die roten Fälle samt Beobachtung als Defektsignal in `RE_GEN`; **vorher** räumst du den Stack dieses Laufs ab (`cleanup`), sonst scheitert der nächste Aufbau an belegten Ports/Namen. Grenze: Smoke-Befunde laufen nicht über den Ledger; die Rückkante begrenzt hier nur `maxIter`.

**Ledger zwischen den Runden halten.** Nach jedem Critic-Lauf gibst du dessen **rohe** Ausgabe(n) (bei T2/T3 alle Instanzen) — nicht dein Urteil, nicht ihr Selbst-Label — an die CLI (REQ-CRITIC-1):
```
echo '{"rawOutputs":["<roh>",...],"ledger":<Ledger>,"addressed":["<key>",...]}' | node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/critic-verdict.js
```
`addressed` = die Keys, die `implement` zuletzt als adressiert gemeldet hat. Ergebnis `status: "not-run"` → `critic: {status:"not-run", retried}`. `completed` → `critic: {status, verdict, retried:false}` (das **abgeleitete** `verdict`), `round.ledger` ist dein neuer Ledger, `round` ohne `ledger` (`judged/progress/oscillation`) dein neues `loop.lastRound`. Bei rotem Gate genauso, mit den **strukturierten** Gate-Befunden:
```
echo '{"raws":[<GateRaw>,...],"ran":["test",...],"ledger":<Ledger>,"addressed":["<key>",...]}' | node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/gate-round.js
```
`GateRaw` = `{kind:"test",file,testName}` · `{kind:"mutant",file,fn,mutator}` · `{kind:"semgrep",rule,file,fn}` · `{kind:"trace",req}`. `ran` = **nur** die Gate-Arten, deren CI-Job in dieser Runde tatsächlich gelaufen ist (übersprungene Jobs **nicht** eintragen — sonst gälten ihre Befunde als geschlossen). Exit 2 = Eingabe falsch: nichts fortschreiben, Eingabe korrigieren statt raten. Sonst `round.ledger` = neuer Ledger, `round` ohne `ledger` = neues `loop.lastRound`. Der Ledger lebt nur in dieser Session (siehe Resume).

Wiederhole: Zustand als JSON an `next-action` geben und die Aktion ausführen.
```
echo '<DriverState-JSON>' | node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/next-action.js
```

| Aktion | Was du tust |
|---|---|
| `REFUSE_GUARDIANS` | Stopp, Wächter melden, eskalieren. |
| `SPAWN_STATION` | Den Subagenten `devloop-<station>` via **Task-Tool** spawnen (frischer Kontext!). **`implement` (und jede mutierende Station) mit Worktree-Isolation spawnen** (`isolation: "worktree"`), Branch `devloop/<slug>` — so kollidieren parallele Sessions nie auf demselben Arbeitsbaum (§10.2). Artefakt-Ergebnis übernehmen, Phase fortschreiben. **Nie inline erzeugen.** |
| `VERIFY_SEAM` | Lokale Test↔Code-Prüfung (siehe oben). Ergebnis als `seam` in den State. |
| `OPEN_PR` | Erst am Ende der Kette: Branch **`devloop/spec/<slug>`** pushen und **einen PR** (nicht Draft, Bot-Identität) gegen `main` öffnen — Spec, Tests, Code und Messdatei, Body per `renderPrBody`. Der Branch-Präfix `devloop/spec/` bewirkt in der CI REQ-SPECGATE-1..9 (Review Pflicht, CODEOWNERS-Deckung der Spec-Pfade) und macht `verify-unskip` dort zum No-op. Existiert der PR schon (Rückkante), pushst du nur auf denselben PR. Danach Phase `pr-open`. |
| `RUN_GATES` | Bis `pr-open`: die Gates **lokal** laufen lassen (vitest · Stryker · Semgrep · Traceability), **advisorisch**; Fehler als Defektsignal (`gate-round`). Ab `pr-open` ist die **CI auf dem PR** autoritativ (**Verdikt nur von dort**, §5#1, inkl. `devloop-precondition-check`, Protected-Set-Ratchet und **server-berechnetem Tier aus dem Diff**); Fehler-Logs über den schmalen Rückkanal lesen (`gh pr checks`, `gh run view --log-failed`). |
| `STOP_FOR_HUMAN` | **Turn beenden.** Übergib Kontext an den Menschen und warte. Lokal (`decision`, `spec-review`): siehe „Lokale Stopps“, Antwort im Chat. Nach `OPEN_PR` (`merge-review` für **jedes** Tier, `t3-merge` für T3): vorher den Ledger als Tabelle in den PR (`renderLedgerTable`, REQ-LEDGER-10) per `gh pr comment`. Dieser Stopp gilt erst als passiert, wenn ein **Mensch per GitHub-PR-Review** (CODEOWNERS) den aktuellen Stand freigibt — verifiziert durch `verify-review` auf CI (Anker b). **Nicht** du gibst frei. |
| `RE_GEN` | Defektsignal (Datei:Zeile:Regel / überlebende Mutante / offene Critic-Befunde / Seam-Verletzung / Review-Änderungswünsche) in eine neue `implement`-Runde geben — als **Signal, nicht Lösung**; `implement` meldet je adressiertem Befund Key + `datei:zeile`. Bei `freshContext:true` neue isolierte Instanz. **`critic` und `smoke` im State löschen**, ebenso `seam` — neuer Code braucht neue Belege. Bei „Changes requested“ auf dem PR wählst du das Ziel (REQ-PR-4): betrifft das Review die Spec → `phase: "specified"`, `specCritic` löschen **und `humanApprovals.decision` sowie `humanApprovals["spec-review"]` zurücksetzen** (sonst wären die lokalen Stopps schon „beantwortet“, und `specify` entschiede neue Fragen ohne Menschen), `specify` im Amend-Modus (danach wieder Kritik, Tests, Implementierung, Naht-Prüfung); sonst `implement`. Danach `OPEN_PR` als Push auf denselben PR. Nach `RE_GEN` aus `pr-open` setzt du `phase: "implemented"` (bei Spec-Rückkante `"specified"`) und **löschst `reviewDecision`, `critic`, `smoke` und `seam`**; der nächste Push ist erst `OPEN_PR` nach erneuter Kette inkl. `VERIFY_SEAM` (nie ein direkter Push). |
| `ESCALATE` | Sauberer Stopp + Kontext-Übergabe an den benannten Owner. Gründe u.a. `ESCALATE_OSCILLATION`, `ESCALATE_STAGNATION`, `critic-not-run` (Critic zweimal ohne gültige Ausgabe), `smoke-not-run` (Smoke zweimal ohne gültigen Bericht oder Stack nicht aufgebaut). |
| `DONE` | Fertig: der Mensch hat den PR freigegeben (`merge-review`/`t3-merge`), er wird gemergt. **Kein Auto-Merge**, auch nicht bei T0/T1: der PR trägt eine Spec-Änderung. |

**Nachtragsweg (#27, spätere Spec-Änderung):** Die Klasse bestimmt **nie der Agent**, sondern die CLI:
`node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/spec-amend-class.js <abgenommener-stand> <neuer-stand>` (abgenommener Stand = Spec auf der Basis; REQ-Delta für den PR-Body: `req-delta`). Den abgenommenen Stand erzeugst du als Datei: `git show <basis-ref>:<spec-pfad> > <tmp>/alt.md` (Basis des Impl-PR bzw. des laufenden PR). **Exit 2** der CLI (auch wenn die Spec in der Basis fehlt, also neue Spec) → wie `anforderung` behandeln; nie raten. `klasse: "unveraendert"` → nichts zu tun. `"nachtrag"` (nur Zeilen in „Bekannte Grenzen“/„Folge-Issues“, keine REQ-Definition, keine Überschriftenänderung) → **ohne Stopp**: eigener Commit mit Präfix `docs(spec-nachtrag):` auf dem laufenden Branch, `prBody` unverändert in den PR-Body; weiter in der Kette. `"anforderung"` → zurück durch `specify` → `spec-critic` → Tests → Implementierung → Naht-Prüfung → Push auf den PR (das Review am Ende ist ohnehin Pflicht).

## Zwei Schleifen (§10 „Wo der Loop läuft")

- **Innere Schleife (Sandbox, Tempo, komplett lokal):** `specify→spec-critic→spec-to-tests→implement→critic(→smoke)→VERIFY_SEAM`, voller Gate-Satz **advisorisch** (vitest/stryker/semgrep), Lichter aus. Kauft Geschwindigkeit, **nicht** Vertrauen. Kein Push, kein PR.
- **Capability-Grenze:** Push nur des **Feature-Branches** `devloop/spec/<slug>` (nie main), erst mit `OPEN_PR`; Egress nur gh-API · git-Remote · Registry; keine echten Secrets.
- **Äußere Schleife (CI = Gate of Record):** Auf dem End-PR laufen die Gates **autoritativ**; rot → Logs über den Rückkanal → `RE_GEN`; grün → Review des Menschen, dann Merge.

## Nicht verhandelbar

- Stationen **immer** als isolierte Subagenten (Anti-Kollusion §3.2) — `spec-to-tests` und `implement` dürfen nie dieselbe Instanz sein.
- Lokale Stopps (`decision`, `spec-review`) gelten nur bei offener Produktentscheidung bzw. fehlendem Spec-Kritiker-Verdikt; ob sie greifen, entscheidet `next-action`, nicht du. Das **Review auf dem End-PR** ist für jedes Tier Pflicht, serverseitig durchgesetzt (CODEOWNERS, `verify-review`); T3 behält `t3-merge`. Du läufst dort nicht durch, du übergibst.
- Vor `OPEN_PR` pushst du nichts und öffnest keinen PR.
- Die **Merge-Autorität** hängt an serverseitigen Branch-Rules + server-berechnetem Tier — **nie** an deinem Wohlverhalten.
