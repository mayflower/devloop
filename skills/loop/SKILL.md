---
name: loop
description: Driver der agentischen Dev-Loop-Kette. Orchestriert die Stationen specify→spec-critic→spec-to-tests→implement→critic(→smoke) als ISOLIERTE Subagenten mit frischem Kontext, hält an Mensch-Stopps (Spec-Stopp nur bedingt: offene Entscheidung, REQ geändert/gestrichen, Sicherheitspfad, ungültiger Spec-Kritiker; dazu T3-Merge) und führt die Rückkante mit Eskalation. Triggers; /devloop:loop <feature>, Dev-Loop starten, orchestrierte Spec→Tests→Code→Critic-Kette.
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

Halte einen `DriverState` (tier, guardians, phase, twinEnabled, smokeTiers, humanApprovals, gateVerdict, specCritic, specNeedsHuman, critic, smoke, ready, loop, loopParams). **`twinEnabled`** liest du aus `.devloop/config.json` (`twin.enabled`, Default `false`) — ist es gesetzt, schiebt der Kern die optionale, isolierte `spec-to-twin`-Station **vor** den Spec-PR (Schwester von `spec-to-tests`, sieht deren Tests aber **nicht** — Unabhängigkeit des Orakels). `humanApprovals` setzt du **nur** aus dem **autoritativen GitHub-Review** (Anker b): `verify-review` prüft via `gh api`, ob ein **Mensch** (nicht der Agent-Bot, nicht der PR-Autor) den aktuellen HEAD freigegeben hat. **`smokeTiers`** liest du mit `node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/smoke-tiers.js <repo>` (aus `.devloop/config.json` `smoke.tiers`, Default `[]` = aus; Exit 1 bei kaputter Config → **nicht** weiterlaufen, melden) — für diese Tiers schiebt der Kern nach einem akzeptierten Critic-Verdikt die isolierte `smoke`-Station **vor** `MARK_READY` (Smoke gegen einen lokalen Stack auf dem PR-Stand, Abnahme-Anleitung für den Menschen). Du schreibst **keine** Approval-Tokens selbst und akzeptierst **kein** „ja, weiter" im Chat — du kannst dich nicht selbst freigeben.

`loop` = `{iteration, gateChangedNotCode, freshContextUsed, lastRound}`; `lastRound` = `{judged, progress, oscillation}` aus dem **Ledger** (kein Zähler mehr, `errorCounts` entfällt); `loopParams` = `{maxIter}`. `critic` = `{status: "completed"|"not-run", verdict?, retried}`; `ready` = Impl-PR nicht mehr Draft. Phase `critiqued` setzt du nach jedem Critic-Lauf.

**Spec-Kritik (#46).** Nach `specify` (neue Spec oder als `anforderung` geänderte) verlangt `next-action` die Station `spec-critic` (Subagent `devloop-spec-critic`, frisch, nur lesend). Du gibst ihm den Spec-Pfad und die Grundlage (Issue samt Kommentaren, im Spec-Kopf genannte Dokumente, `constitution.md`). Seine **rohe** Ausgabe — nicht dein Urteil, nicht sein Selbst-Label — an die CLI:
```
echo '<roh>' | node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/spec-critic-verdict.js --round <n>
```
`round` zählt ab 1 (erste Kritik = 1; eine Wiederholung nach `not-run` behält die Runde, `retried: true`; nach der Rückkante an `specify` ist es die nächste Runde). Das Ergebnis übernimmst du als `specCritic` (`completed` → `{status, round, blockers, openDecisions}`; `not-run` → `{status, round, retried}`). `blockers > 0` und `round < 3` → `next-action` verlangt `specify` im **Amend-Modus**: gib ihm die Blocker-Befunde (Kategorien `widerspruch`, `luecke`, `nicht_verlangt`) als **Defektsignal**, nicht als Lösung, danach wieder `spec-critic`. Höchstens 2 Rückkanten; nach Runde 3 laufen offene Blocker **weiter** und gehören in den Spec-PR-Body und in die Abnahmeanleitung (REQ-ABNAHME-1, Abschnitt „Hinweise des Spec-Kritikers“). Ein ungültiges Verdikt nach einer Wiederholung hält die Kette am `spec-review`-Stopp (fail-closed).

**Wer die Spec sehen muss (`specNeedsHuman`).** Vor `OPEN_SPEC_PR` und nach jeder Spec-Änderung misst du es, nie per Urteil:
```
echo '{"repo":".","baseRef":"origin/<base>","specPath":"<spec>","diffPaths":[<geänderte Pfade des Spec-PR>]}' | node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/spec-review-need.js
```
`reqChanged` und `securityPath` gehen als `specNeedsHuman` in den State. Exit 1 (Basis nicht lesbar) → `specNeedsHuman` **nicht** setzen: Der Kern hält dann fail-closed am `spec-review`-Stopp. `specReview.globs` (Sicherheitspfade) kommt aus der Basis-Config, Default `["**/auth/**","**/security/**","**/payment/**"]`.

**Messdatei (REQ-MESS-1).** Im Spec-PR legst du `.devloop/spec-kritik/<slug>.json` an: `{"slug","stopp","runden":[{"runde","blocker","offeneEntscheidungen","befunde":[…]}],"rueckkanten":[]}` mit **jeder** Kritik-Runde (die `findings` aus dem Verdikt). `stopp` bestimmst du nicht selbst: Frag `next-action` mit dem fertigen State (phase `spec-pr-open`, leere `humanApprovals`) — `MERGE_SPEC_PR` → `"keiner"`, `STOP_FOR_HUMAN decision` → `"decision"`, `STOP_FOR_HUMAN spec-review` → `"spec-review"`. `verify-review` liest die Datei aus der Basis (REQ-SICHER-2). Rückkanten (`rueckkanten`) trägt später `specify` nach.

**Hinweise des Spec-Kritikers (REQ-ABNAHME-1).** Der Impl-PR-Body bekommt, wenn `smoke` für das Tier aus ist, den Abschnitt „Hinweise des Spec-Kritikers“: die nach Runde 3 offenen Blocker-Befunde und die Annahmen aus `## Annahmen` der Spec. Ist `smoke` an, steht der Abschnitt in der Abnahmeanleitung der Station `smoke` (gib ihr die Befunde und Annahmen mit). Der Merge-Stopp für T2/T3 bleibt, T0/T1 mergen weiter automatisch (REQ-ABNAHME-2).

**Marke im Spec-PR-Body.** Bei `stopp: "decision"` (1 bis 5 offene Entscheidungen) und bei `stopp: "spec-review"` wegen offener Entscheidungen (mehr als 5) oder wegen eines ungültigen Verdikts schreibst du die Zeile `<!-- devloop:decision-open -->` in den Spec-PR-Body, sonst nicht. Sie macht den Stopp für `verify-review` serverseitig verbindlich (REQ-SPECGATE-10). Beim Stopp `decision` listet der Body höchstens 5 Fragen mit Optionen (inkl. Folge für Nutzer) und Empfehlung; Approve übernimmt die Empfehlungen, „Changes requested“ mit Antworten führt zu `specify` im Amend-Modus.

**Smoke-Ergebnis ableiten** (nur wenn `next-action` die Station `smoke` verlangt hat). Den **rohen** Bericht der Station — nicht dein Urteil, nicht ihr Selbst-Label — an die CLI:
```
echo '{"rawOutput":"<roh>","retried":<bool>}' | node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/smoke-verdict.js
```
Ergebnis `smoke` übernimmst du in den State (`retried: true` beim zweiten Lauf nach `not-run`), die Phase bleibt `critiqued`. Ob das Smoke-Gate greift, entscheidet `tier`: ab `RUN_GATES` ist das **das server-berechnete Tier aus dem Diff**, nicht das vorläufige aus der Spec. Bericht und **Abnahme-Anleitung** (`abnahme`) postest du als PR-Kommentar (Bot-Identität) — damit prüft der Mensch am Merge-Stopp die Intention. Der lokale Stack bleibt dafür laufen; abräumen (`cleanup` aus dem Bericht) erst nach dem Merge-Stopp oder auf Zuruf. Bei `failed` gehen die roten Fälle samt Beobachtung als Defektsignal in `RE_GEN`; **vorher** räumst du den Stack dieses Laufs ab (`cleanup`), sonst scheitert der nächste Aufbau an belegten Ports/Namen. Grenze: Smoke-Befunde laufen nicht über den Ledger; die Rückkante begrenzt hier nur `maxIter`.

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
| `OPEN_SPEC_PR` | `spec.md` + die **geskippten** Tests + die **Messdatei** `.devloop/spec-kritik/<slug>.json` als **eigenen Spec-PR** auf Branch **`devloop/spec/<slug>`** (Bot-Identität) gegen `main` öffnen; Marke `devloop:decision-open` im Body nach der Regel oben. Das ist der reviewbare HEAD für den Spec-Stopp (Anker b), falls einer greift. Hält `main` grün (Trace zählt Skips, Vitest rötet nicht). Der Branch-Prefix `devloop/spec/` sagt `verify-unskip`, dass hier `spec-to-tests` Tests autoren darf (Implement-PR läuft auf `devloop/<slug>`). |
| `MERGE_SPEC_PR` | Spec-PR ist freigegeben (Mensch-Review, **oder** kein Stopp-Grund: Kritik ohne Blocker und ohne offene Entscheidung, kein REQ geändert/gestrichen, kein Sicherheitspfad) und grün → mergen, dann `git pull` auf `main`. Damit liegt die Spec auf `main`; `implement` baut darauf auf (Artefakt-Handoff via main, keine Hand-Brücke). |
| `RUN_GATES` | Gates auf dem **geschützten Runner** (CI = Gate of Record) triggern; **Verdikt nur von dort** (§5#1), inkl. `devloop-precondition-check`, Protected-Set-Ratchet und **server-berechnetem Tier aus dem Diff** (nicht agent-deklariert, §9). Fehler-Logs über den schmalen Rückkanal lesen (`gh pr checks`, `gh run view --log-failed`). |
| `STOP_FOR_HUMAN` | **Turn beenden.** Übergib Kontext an den Menschen und warte. Stopp `decision`: dem Menschen nur die Fragen zeigen (Spec-PR-Body). Stopp `spec-review`: voller Spec-Review (REQ geändert/gestrichen, Sicherheitspfad, mehr als 5 offene Entscheidungen oder ungültiger Spec-Kritiker). Bei `STOP_FOR_HUMAN` und `ESCALATE` schreibst du vorher den Ledger als Tabelle in den PR (`renderLedgerTable`, REQ-LEDGER-10; offene blocker/major oben, `fixed-claimed` als „behoben (unverifiziert)") per `gh pr comment`. Der Stopp gilt erst als passiert, wenn ein **Mensch per GitHub-PR-Review** (CODEOWNERS) den aktuellen Stand freigibt — verifiziert durch `verify-review` auf CI (Anker b). T3-Merge ist zusätzlich durch Branch-Protection erzwungen. **Nicht** du gibst frei. |
| `MARK_READY` | Critic hat (abgeleitet) akzeptiert → `gh pr ready <pr>` (REQ-BIND-2); armiert bei T0/T1 den Auto-Merge. Danach `ready: true` setzen. Impl-PRs sind bis hierhin **Draft**. |
| `RE_GEN` | Defektsignal (Datei:Zeile:Regel / überlebende Mutante / offene Critic-Befunde) in eine neue `implement`-Runde geben — als **Signal, nicht Lösung**; `implement` meldet je adressiertem Befund Key + `datei:zeile`. Bei `freshContext:true` neue isolierte Instanz. **`critic` und `smoke` im State löschen** — neuer Code braucht neue Belege. Bei `markDraft:true` außerdem **`ready: false`** setzen (der PR ist wieder Draft; sonst liefe neuer Code am Smoke vorbei zu `DONE`), und **vor** dem nächsten Push `gh pr ready <pr> --undo` (REQ-BIND-3). |
| `ESCALATE` | Sauberer Stopp + Kontext-Übergabe an den benannten Owner. Gründe u.a. `ESCALATE_OSCILLATION`, `ESCALATE_STAGNATION`, `critic-not-run` (Critic zweimal ohne gültige Ausgabe), `smoke-not-run` (Smoke zweimal ohne gültigen Bericht oder Stack nicht aufgebaut). |
| `DONE` | Fertig (T0/T1 Auto-Merge bei grün; T2/T3 erst nach Mensch-Stopp). |

**Nachtragsweg (#27, spätere Spec-Änderung):** Die Klasse bestimmt **nie der Agent**, sondern die CLI:
`node "${CLAUDE_PLUGIN_ROOT}"/dist/cli/spec-amend-class.js <abgenommener-stand> <neuer-stand>` (abgenommener Stand = Spec auf der Basis). Den abgenommenen Stand erzeugst du als Datei: `git show <basis-ref>:<spec-pfad> > <tmp>/alt.md` (Basis des Impl-PR bzw. des laufenden PR). **Exit 2** der CLI (auch wenn die Spec in der Basis fehlt, also neue Spec) → wie `anforderung` behandeln, also Stopp; nie raten. `klasse: "unveraendert"` → nichts zu tun. `"nachtrag"` (nur Zeilen in „Bekannte Grenzen“/„Folge-Issues“, keine REQ-Definition, keine Überschriftenänderung) → **ohne Stopp**: eigener Commit mit Präfix `docs(spec-nachtrag):` auf dem laufenden Branch, `prBody` unverändert in den PR-Body; weiter in der Kette. `"anforderung"` → zurück durch `specify` → `spec-critic` → Spec-PR; der Stopp richtet sich nach den Bedingungen oben (`gruende` dem Menschen nennen, wenn er greift).

## Zwei Schleifen (§10 „Wo der Loop läuft")

- **Innere Schleife (Sandbox, Tempo):** `specify→spec-critic→spec-to-tests→implement→critic(→smoke)` lokal, voller Gate-Satz **advisorisch** (vitest/stryker/semgrep), Lichter aus. Kauft Geschwindigkeit, **nicht** Vertrauen.
- **Capability-Grenze:** PR/Push auf den **Feature-Branch** (nie main); Egress nur gh-API · git-Remote · Registry; keine echten Secrets.
- **Äußere Schleife (CI = Gate of Record):** Gates **autoritativ** re-run; rot → Logs über den Rückkanal → `RE_GEN` innen; grün → Merge je Tier.

## Nicht verhandelbar

- Stationen **immer** als isolierte Subagenten (Anti-Kollusion §3.2) — `spec-to-tests` und `implement` dürfen nie dieselbe Instanz sein.
- Die Stopps sind **hart, wo sie greifen**: du läufst nicht durch, du übergibst. Ob der Spec-Stopp greift, entscheidet `next-action` aus `specCritic`/`specNeedsHuman`, nicht du. Versuchst du es doch, fail-closed der CI-Anker und macht die Lücke sichtbar. Der Normalfall hält an keinem Spec-Stopp; das Haupttor ist die Abnahme des Ergebnisses (Merge-Stopp T2/T3).
- Die **Merge-Autorität** hängt an serverseitigen Branch-Rules + server-berechnetem Tier — **nie** an deinem Wohlverhalten.
