# devloop — Benutzungsanleitung

Wie du die agentische Dev-Loop-Kette in einem Ziel-Repo einsetzt. Voraussetzung: Plugin
installiert (siehe [README](./README.md)).

## Mentales Modell (in einem Absatz)

Eine lineare Kette `specify → spec-critic → spec-to-tests → implement → critic`, dirigiert vom Driver
`/devloop:loop`. Jede Station ist ein **isolierter Subagent mit frischem Kontext** (damit
z.B. der, der Tests schreibt, nicht der ist, der den Code schreibt). Der Driver hält an
**Mensch-Stopps** an. Seit v0.18.0 läuft die **ganze Kette lokal** und endet in **einem PR**
(Spec, Tests, Code); lokal hält sie nur bei einer echten offenen **Produktentscheidung**
(Antwort im Chat). Das Haupttor ist das **Review dieses PR**, für jedes Tier. Die Freigabe dort ist
**server-autoritativ**: ein **Mensch per GitHub-PR-Review** (CODEOWNERS), den der Agent technisch nicht
fälschen kann. Lokal läuft die innere Schleife schnell (Lichter aus, Gates advisorisch); die
**Autorität** sitzt außen auf CI + Branch-Protection.

---

## 1. Einmalig pro Ziel-Repo (Setup)

```
/devloop:init <pfad-zum-repo>
```

Das legt an: den CI-Workflow `devloop-precondition-check.yml` und das Config-Skeleton
`.devloop/{tier-map,protected-globs,bot-logins,managed-tests}.json`.

Danach **von Hand** (das ist der Anker, der Selbst-Freigabe verhindert):

1. **`devloop-precondition-check` als Required Status Check** in der Branch-Protection von
   `main` aktivieren.
2. **Branch Protection** für die Stopps:
   - *Require a review from Code Owners* (= der Review-/T3-Merge-Mensch).
   - *Dismiss stale pull request approvals when new commits are pushed* (= Content-Bindung:
     neuer Commit verwirft die Freigabe).
   - Den **Agenten von Approve/Merge ausschließen** (er darf nur vorschlagen).
3. **CODEOWNERS** für die Spec-Pfade setzen (der unabhängige Intent-Halter, §5.1).
4. Config ans Repo anpassen:
   - `.devloop/tier-map.json` — Wirkung→Tier (welche Pfade sind T3/T2/T1).
   - `.devloop/protected-globs.json` — der geschützte Satz (Gate-Configs, Thresholds, …).
     **Wichtig (Spec-PR-Flow):** **nicht** die Per-Feature-Specs schützen (nur Governance wie
     `constitution.md`), sonst trippt jeder Spec-PR „protected-set-touched" und bräuchte einen
     Admin-Override statt eines normalen Reviews.
   - `.devloop/bot-logins.json` — die GitHub-Login(s) **deines Agenten** (damit seine
     „Approvals" nie als Mensch zählen).
   - `.devloop/managed-tests.json` — **welche Testpfade devloop verwaltet** (Glob-Liste). Nur für
     die gilt die Unskip-Naht (§11). Das Skeleton ist `["**"]` = *jede* Testdatei; **eng ziehen**
     auf die Pfade, die `spec-to-tests` wirklich autort (deine Käfig-Services / Twin-Areas),
     sonst blockiert `verify-unskip` jeden gewöhnlichen PR, der eine normale aktive Testdatei
     hinzufügt. Fehlt die Datei (oder ist sie kaputt), gilt fail-closed „alles verwaltet".
   - `.devloop/config.json` → `specReview.globs` — **Sicherheitspfade** (JSON-Array nicht-leerer Globs, seit v0.18.0).
     Trifft ein Pfad, den die Spec unter „Berührte Pfade“ nennt oder den der PR ändert, einen dieser Globs,
     steht das als Hinweis im PR-Body (kein Stopp, das Review ist ohnehin Pflicht). Fehlt das Feld (oder die Datei), gilt `["**/auth/**", "**/security/**", "**/payment/**"]`.
     Ungültig (kein Array, leeres Array, Element kein nicht-leerer String, oder `config.json` kein JSON) → alles gilt als
     sicherheitsrelevant (fail-closed). Gelesen aus der **Basis**, nicht aus dem PR.
   - `.devloop/spec-globs.json` — **was als Spec-Datei gilt** (JSON-Array nicht-leerer Globs). Fehlt die
     Datei, gilt `["**/spec.md"]`; eigene Globs **ersetzen** den Default. Ungültig (kein JSON, kein Array,
     **leeres Array**, Element kein nicht-leerer String) → `verify-review` failt fail-closed, bei jedem PR.
     Beispiel: `["docs/specs/*.md"]`. Die Globs werden aus der **Basis** gelesen (`git show origin/<base>:.devloop/spec-globs.json`), nicht aus dem PR: Eine Änderung der Datei wirkt erst nach dem Merge, ein PR kann sich so nicht selbst aus der Spec-Erkennung nehmen. Fehlt die Datei in der Basis, gilt der Default.
   - **Glob-Semantik (seit v0.15.0, für alle Glob-Angaben:** tier-map, protected-globs, managed-tests, spec-globs, CODEOWNERS-Deckung**):** `**` passt auf jedes Zeichen inkl. `/`, `*` und `?` nur innerhalb eines Segments. Zeilenenden (LF, CR, U+2028, U+2029) im Pfad sind gewöhnliche Zeichen, die Gates greifen also auch auf Pfaden mit Zeilenende.
5. **CODEOWNERS = das §9-Merge-Tor (wichtig).** CODEOWNERS muss decken:
   - das **Spec-Verzeichnis** (z.B. `/.specify/specs/`) → erzwingt das Review des End-PR (Branch `devloop/spec/<slug>` ist eine Spec-Änderung), tier-unabhängig.
     **Pflicht seit v0.10.0 und wird erzwungen:** Bei jeder Spec-Änderung (Head-Branch `devloop/spec/*`
     **oder** ein Spec-Pfad im Diff) prüft `verify-review`, ob die **CODEOWNERS der Basis** (`origin/<base>`, per
     `git show`, nie aus dem PR-HEAD; erste existierende Datei aus `.github/CODEOWNERS`, `CODEOWNERS`,
     `docs/CODEOWNERS`, GitHubs Suchreihenfolge) jeden geänderten Spec-Pfad decken. Sonst `ok:false` mit `spec-unguarded` und den
     ungedeckten Pfaden. Ein PR, der sich die Deckung selbst einträgt, besteht nicht. Für Spec-Änderungen
     greift die T0/T1-Abkürzung nicht mehr: gültige Human-Approval auf HEAD → ok, keine → pending,
     ungültige (Bot, Autor, veraltet) → `ok:false`. Ein `devloop/spec/*`-PR ohne erkennbaren Spec-Pfad
     (z.B. nur Tests) schlägt ebenfalls mit `spec-unguarded` fehl. **Bestehende Ziel-Repos ohne
     Spec-Deckung werden bei Spec-PRs rot** — vor dem Upgrade CODEOWNERS ergänzen;
   - **`/.devloop/`** (und eine tier-map außerhalb davon, z.B. `/tools/tier-map.json`) → Config-Änderungen
     brauchen ein Review. **Pflicht seit v0.11.0 und wird erzwungen:** Die Precondition-Action liest
     `tier-map.json`, `protected-globs.json` und `bot-logins.json` aus der **Basis** (`origin/<base>`, per `git show`),
     nie aus dem PR-HEAD; ein PR kann sich die Regeln, nach denen er geprüft wird, nicht selbst setzen. Fehlt eine
     Datei in der Basis, gilt sie aus dem HEAD (Arbeitsbaum), dann stdin, sonst `config-missing`; ist die Basis-Datei
     unlesbar (kein JSON, kein String-Array, kein reguläres Blob), schlägt der Check mit `config-invalid` fehl (kein
     Rückfall). Config-Pfade sind `.devloop/**`, `tools/tier-map.json`, `tier-map.json`. Ein PR, der einen davon
     ändert (hinzufügt, ändert, löscht), umgeht die T0/T1-Abkürzung nicht: Sind die Pfade nicht von der
     **CODEOWNERS der Basis** gedeckt, `ok:false` mit `config-unguarded`; sonst gilt die Approval-Bewertung wie ab T2.
     Ausgenommen ist die **Erstaufnahme** (die Basis enthält keinen Config-Pfad, der PR richtet devloop ein).
     **Nach dem Update auf v0.11.0 ist die erste Config-Änderung rot**, bis `/.devloop/ @OWNER` in der CODEOWNERS
     der Basis steht; `/devloop:init` legt die Zeile an bzw. meldet die Lücke in `notes`;
   - **alle T2/T3-Pfade aus deiner `tier-map`** (auth, migrations, contracts, `src/**`, …).
   So funktioniert §9 serverseitig (für PRs ohne Spec-Änderung): **T0/T1 berührt keine CODEOWNER-Pfade → kein Review nötig → Auto-Merge;
   T2/T3 berührt CODEOWNER-Pfade → required Review.** `verify-review` failt **nicht** auf „noch nicht
   approved" (sonst hinge ein veralteter FAILURE-Lauf, s. v0.2.4) — der T2/T3-Block kommt aus CODEOWNERS.
   > **Drift-Achtung:** Die **tier-map-T2/T3-Pfade müssen ⊆ CODEOWNER-Pfade** sein. Klafft das auseinander,
   > kann ein T2/T3-PR ohne Review auto-mergen. `verify-review` ist tier-bewusst (T0/T1 grün, Gate-Tamper +
   > Approval-Gültigkeit immer), erzwingt das „muss approved sein" aber **nicht** selbst — das tut CODEOWNERS.
   > **Erzwungen** wird die Alignment-Pflicht vom **Drift-Wächter** `check-codeowners` (Required Check, im
   > CI-Template): er failt, wenn ein T2/T3-tier-map-Pfad nicht von CODEOWNERS gedeckt ist (oder CODEOWNERS fehlt).
   > **Suchreihenfolge (seit v0.14.0, wie GitHub):** `.github/CODEOWNERS`, `CODEOWNERS`, `docs/CODEOWNERS`; nur die erste
   > existierende Datei zählt (keine Vereinigung), ihr Pfad steht in `codeownersPath`. Repos mit mehreren CODEOWNERS-Dateien
   > können rot werden, wenn die `.github/`-Datei T2/T3-Pfade nicht deckt; Reparatur: ergänzen oder die überzählige löschen.
   >
   > **Zwei Prüfungen (seit v0.13.0):** (A) Der Drift-Wächter `check-codeowners` prüft tier-map und CODEOWNERS des
   > **PR-HEAD** und schützt `main` vor einer Lücke nach dem Merge. (B) `verify-review` prüft die **Wirksamkeit gegen die
   > Basis**: Berührt der Diff einen Pfad, dessen Tier nach der **Basis**-tier-map T2/T3 ist (ungematchte Pfade zählen mit dem
   > Default der Map), muss die **Basis**-CODEOWNERS genau diesen Pfad decken (fehlt sie, ist nichts gedeckt), sonst
   > `ok:false` mit `codeowners-unguarded` und den ungedeckten Pfaden, nie `pending`. Ein PR, der sich die Deckung selbst in
   > CODEOWNERS einträgt, besteht (B) nicht, weil GitHub das Owner-Review nach der Basis-CODEOWNERS verlangt.
   > Reihenfolge: Tamper, Spec-Gate, Config-Gate, CODEOWNERS-Gate, Tier/Approval. Ausgenommen: Erstaufnahme, Basis ohne
   > tier-map, lokaler Aufruf ohne `baseRef`. Ein PR, der nur T0/T1-Pfade ändert (z.B. nur CODEOWNERS), bleibt frei, so
   > repariert man eine Lücke. **Nach dem Update auf v0.13.0** sind T2/T3-PRs rot, deren Pfade die Basis-CODEOWNERS nicht decken.
6. **Trace-/Coverage-Gate muss `.skip`'te Tests als Abdeckung zählen** (Regex über Quelltext).
   Davon hängt ab, dass der Spec-PR `main` grün hält. Wer das weghärtet, bricht das Spec-PR-Modell still.
7. Sicherstellen, dass die **anderen drei Wächter** stehen: Mutation-Ratchet (Stryker),
   Semgrep-Fluchttür-Regeln, geschützter Satz (CODEOWNERS). Fehlt einer, **verweigert
   `/devloop:loop` zu Recht** den Auto-Loop (`check-guardians`).
   > **Fluchttür-Carve-out (wichtig fürs Spec-PR-Modell):** Eine „banne alle `.skip`"-Regel
   > widerspricht dem Spec-PR (dort reiten Tests geskippt mit). Deine Fluchttür-Regel muss das
   > **sanktionierte Skip-Idiom ausnehmen**: ein `.skip` auf einem **`REQ-`-getaggten** Test (den
   > `implement` später entskippt). Referenz: `templates/semgrep-escape-hatches.yml`. Bare `.skip`
   > ohne REQ-Tag und `.only`/`.todo`/`xit` bleiben verboten. So ist der grüne Pfad Wächter-Wissen,
   > nicht Folklore (`describe.skip` um aktive `it` trifft **beide** Wächter und ist tabu).
8. **`verify-unskip`** als Required Check auf dem Implementierungs-PR wiren (im CI-Template enthalten) —
   erzwingt, dass `implement` an Tests nur `.skip` entfernt. **Neue verwaltete Testdateien** kommen nur
   über den Spec-PR (`devloop/spec/*`); im Impl-PR sind sie eine Verletzung, unabhängig vom Inhalt.
   **Symlinks** (jeder geänderte Pfad, nicht nur Testnamen) müssen auf eine **reguläre Datei im
   Repo** zeigen — Verzeichnis-Links, fehlende oder externe Ziele, Wurzel und Link-Ketten sind
   Verletzungen (vitest folgt Verzeichnis-Links in Bäume, die nie committet oder geprüft wurden).
   > **Umfang setzen (sonst Fehlalarm):** Die Naht gilt für die Pfade in
   > `.devloop/managed-tests.json`. Steht dort das Skeleton `["**"]`, gilt sie für **jede**
   > Testdatei im Repo — dann kann auch ein PR, der mit devloop nichts zu tun hat (ein
   > Dev-Werkzeug mit eigenen Tests), keine aktive Testdatei mehr hinzufügen. Zieh die Liste auf
   > deine Käfig-Services eng. Maßgeblich ist die Liste auf dem **Basis-Branch**, nicht die im
   > PR — ein PR kann sich die Ausnahme nicht selbst ausstellen.

> Prüfen, ob alle Wächter stehen: `devloop check-guardians <repo>` (exit 0 = bereit).

**Upgrade auf v0.18.0 (lokale Kette mit Spec-Kritik, ein PR am Ende, #46):** Für Ziel-Repos gibt es **keine neue Pflicht**.
Die CODEOWNERS-Deckung der Spec-Pfade bleibt nötig (`verify-review` unverändert: REQ-SPECGATE-1..9), und `specReview.globs`
(s. o.) ist optional. Was sich ändert:
- Es gibt **keinen Spec-PR** mehr. Der eine PR am Ende läuft auf `devloop/spec/<slug>` und enthält Spec, Tests, Code und die
  Messdatei `spec-kritik.json` (im Verzeichnis der Spec, neben `spec.md`). Als Spec-Änderung braucht er für **jedes Tier** ein menschliches Review.
- **T0/T1 mergen nicht mehr automatisch**, weil jede devloop-Änderung eine Spec trägt. (Ein späterer PR ohne Spec-Änderung auf
  `devloop/<slug>` verhält sich wie bisher, inkl. `verify-unskip`.)
- Die Trennung von Tests und Code prüft der Driver **lokal** (`verify-unskip` gegen den Commit mit den Tests). Wer die
  Historie umschreibt, umgeht das; nur das Review am Ende sichert das ab.
- Ein abgebrochener Lauf existiert nur lokal (Zustandsdatei unter `$(git rev-parse --git-common-dir)/devloop/`, Branch).
  `/devloop:resume <slug>` setzt ihn fort.

## 2. Ein Feature durchlaufen

```
/devloop:loop <feature-beschreibung>
```

Was passiert (lokal, ein PR am Ende; der Driver gehorcht dem getesteten Kern, trifft nichts selbst):

1. **Wächter-Vorbedingung** — fehlt ein Wächter → Stopp + Meldung (kein Auto-Loop).
2. **specify** (Subagent) → `spec.md` (User Story, EARS-Kriterien mit `REQ-`-IDs, vorläufiges Tier,
   `## Annahmen`, `## Berührte Pfade`). Im Normalfall ohne Rückfragen an dich.
   **spec-critic** (frischer, nur lesender Subagent) prüft die ganze Spec gegen Issue, genannte Dokumente und
   `constitution.md`. Blocker (`widerspruch`, `luecke`, `nicht_verlangt`) gehen per Rückkante an `specify`, höchstens
   2 Runden; danach laufen offene Befunde weiter und landen im PR-Body. Jede Runde steht in
   `spec-kritik.json` im Verzeichnis der Spec (Messung).
   **▣ Lokaler Stopp nur bei offener Produktentscheidung:** 1 bis 5 `offene_entscheidung` → der Driver fragt dich im Chat
   (nur die Fragen, mit Optionen, Folge für Nutzer und Empfehlung); `specify` trägt deine Antwort unter „Entscheidungen des
   Menschen“ ein. Mehr als 5 oder kein gültiges Verdikt des Kritikers → Stopp `spec-review` mit Grund (weiter oder abbrechen).
3. **spec-to-tests** (eigener Subagent) → zu jeder `REQ-`-ID **vollständige, aber `.skip`'te** Tests
   (nach EARS-Typ). Der Commit nach der **letzten Test-Station** (bei `twin.enabled` erst nach `spec-to-twin`) wird als `testsCommit` gemerkt.
   - *(optional, nur bei `.devloop` `twin.enabled`)* **spec-to-twin** läuft als **eigener** Subagent
     (sieht die Tests **nicht**) und legt ein unabhängiges Verhaltens-**Orakel** dazu: triviales
     Referenzmodell + REQ-getaggte Invarianten + Adapter + fast-check `modelRun`, `.skip`'t, im
     geschützten Twin-Pfad — aus Domänen-Wahrheiten, **nicht** aus den EARS-Kriterien (Anti-Re-Anchor).
4. **implement** (eigener, isolierter Subagent) → entfernt **nur** das `.skip` und schreibt den
   Code (nie Tests ändern). Voller Gate-Satz lokal advisorisch, committet lokal, **öffnet keinen PR**.
5. **critic** (eigener Subagent, adversarial) → strukturiertes Verdikt.
   - *(optional, nur für Tiers in `.devloop` `smoke.tiers`)* **smoke** (eigener Subagent, ändert
     nichts am Repo) nach einem akzeptierten Verdikt, **vor** dem PR: ermittelt, **wer** den
     geänderten Pfad aufruft (mit `datei:zeile`), wählt danach Browser, API (echte Tokens) oder CLI,
     baut den lokalen Stack nach `smoke.setup` auf dem Branch-Stand auf und misst je Fall die Wirkung
     vorher/nachher. Ergebnis leitet `smoke-verdict` ab (`failed` → Rückkante, `not-run` → ein
     Neustart, dann Eskalation). Die **Abnahme-Anleitung** kommt in den PR-Body; der Stack
     bleibt für deine Abnahme laufen. Ersetzt sie nicht: Ob die Intention erreicht ist, prüft ein Mensch.
     **Grenzen** (nicht maschinell prüfbar, nur per Prompt und deinem Blick auf den Bericht): dass
     `effect` wirklich mehr als ein HTTP-Status ist, dass `not-applicable` stimmt, und dass die
     Station den Arbeitsbaum nicht verändert hat.
6. **Lokale Trennung** (`VERIFY_SEAM`): `seam-check` (temporärer Worktree auf `devloop/spec/<slug>`, `verify-unskip` gegen den `testsCommit`). Verletzung oder Lesefehler → kein PR,
   neue `implement`-Runde.
7. **PR öffnen** (`OPEN_PR`): Push von `devloop/spec/<slug>`, **ein PR** (nicht Draft) mit Spec, Tests, Code und Messdatei.
   Der Body zeigt dem Review: REQ-Delta gegen die Basis, Treffer auf Sicherheitspfade (`specReview.globs`, nur Hinweis),
   offene Befunde des Spec-Kritikers, Annahmen, deine Chat-Entscheidungen, die Ledger-Tabelle (leere Teile: „keine“).
8. **Gates auf CI** (autoritativ) — typecheck/lint/test, Mutation-Ratchet, Semgrep,
   `devloop-precondition-check`, Tier aus dem Diff. Rot → Defektsignal über den
   `gh`-Rückkanal → neue `implement`-Runde (Rückkante, Max-Iter + Eskalation), Push auf denselben PR.
9. **▣ STOPP: Review** — für **jedes** Tier (`merge-review`, T3: `t3-merge`). Du reviewst den PR (REQ-Delta, Annahmen,
   Entscheidungen, Abnahme) und gibst per **GitHub-CODEOWNER-Review** frei. Es gibt keinen Merge ohne dein Review; ein nativ armiertes Auto-Merge (`auto-merge.yml`) kann aber bei deiner Freigabe auslösen, also eventuell bevor der Driver `DONE` meldet. „Changes requested“ ist eine
   Rückkante: an `specify`, wenn das Review die Spec betrifft, sonst an `implement`; danach erneut durch Kritik, Gates und `VERIFY_SEAM`, erst dann Push (`OPEN_PR`) auf denselben PR. Der Executor setzt dafür `phase` zurück und löscht `reviewDecision`, `critic`, `smoke`, `seam`.

> **Ein PR, ein Mensch-Tor:** das Review des End-PR (Anker b). Lokal hält die Kette nur bei offener Produktentscheidung.

### Eine Spec ändern (Rückschleife)

SDD: **erst die Spec ändern, dann den Code regenerieren.** Läuft als *dieselbe* Kette auf einem
*bestehenden* Feature — die Stationen arbeiten amend-fähig:

1. `specify` lädt die `spec.md` und ändert gezielt die betroffenen `REQ-`-Kriterien (IDs **stabil** halten).
2. `spec-to-tests` fasst per `req-delta` **genau** die geänderten REQs an: neu → `.skip`'t; **geändert →
   Test ändern + wieder `.skip`'en** (sonst rötet der jetzt-aktive Test `main`); entfernt → Test weg.
   `req-delta` wertet nur REQ-**Definitionen** (#30): Zeilen `- **REQ-…**`, `* **REQ-…**` oder `**REQ-…**` am Zeilenanfang (ohne fette
   Definition in der Spec: `- REQ-…`/`# REQ-…`); Fortsetzungszeilen und eingerückte Folgeabsätze nach Leerzeile gehören zum Kriterium (Ende: Leerzeile mit nicht
   eingerückter Folgezeile, nicht eingerückter Listenpunkt, Überschrift, nächste Definition), bloße
   Nennungen und „Bekannte Grenzen“/„Folge-Issues“ zählen nicht. Bei doppelter ID gilt die erste
   Definition. Jede Änderung im Block (auch Implementierungshinweise, „Quelle: …“, Detektor-Absätze)
   löst Neuableitung aus; ein Kriterium, das nur per Verweis von einem anderen abhängt, ändert sich
   für `req-delta` nicht mit.
3. Lokal durch Kritik, Tests, Implementierung; ein PR auf `devloop/spec/<slug>` → Review → Merge.
4. `implement` entskippt die neuen + geänderten Tests, zieht den **Code** nach und entfernt **toten
   Code** für entfernte REQs. An Tests weiterhin nur `.skip` entfernen.

**Nachtrag ohne Stopp (#27):** `node dist/cli/spec-amend-class.js <abgenommener-stand> <neuer-stand>` klassifiziert die
Änderung. `nachtrag` (nur Zeilen in „Bekannte Grenzen“/„Folge-Issues“, keine REQ-Definition, keine
Überschriftenänderung) läuft ohne Stopp: eigener Commit `docs(spec-nachtrag):`, `prBody` in den PR-Body, der
Mensch sieht es beim Merge. `anforderung` stoppt wie oben; `unveraendert` ist ein No-op.

Die **Tests sind die Change-Propagation:** geänderte Tests röten genau den betroffenen Code; `implement`
macht sie grün. Beide Mensch-Tore + die Entskip-Naht gelten unverändert.

### Unterbrechen & fortsetzen (`/devloop:resume`)

Der Lauf hält an den Stopps an, indem er den **Turn beendet** — du kannst die Session schließen,
später (oder woanders) auf GitHub reviewen und dann in einer **frischen** Session fortsetzen:

```
/devloop:resume 42
```

Es gibt **keinen lokalen Run-State** — der Zustand wird **zustandslos aus GitHub** rekonstruiert
(PR-Branch → spec/impl, State, `reviewDecision`, CI-Status). Besonders nach **„changes requested":**
der Reject ist ein Defektsignal → `/devloop:resume` liest die Review-Kommentare und fährt die
Rückkante (End-PR → re-implement oder re-spec auf demselben Branch). Ein lokaler Lauf ohne PR: `/devloop:resume <slug>` liest die Zustandsdatei. Du startest nie von vorn.

> **Auto-Merge (Variant-B vollzug von §9; seit v0.18.0 trägt jeder devloop-PR eine Spec-Änderung, sein armiertes Auto-Merge löst daher erst mit der menschlichen Freigabe aus):** `/devloop:init` scaffoldet optional einen dünnen
> `auto-merge.yml`-Caller der **öffentlichen reusable Workflow** `mayflower/devloop/.github/workflows/auto-merge.yml`
> (token-frei, gepinnt, `bot-login` aus `.devloop/bot-logins.json`). Zwei Jobs: `enable-auto-merge`
> (armt GitHubs natives Auto-Merge für Bot-PRs) und `update-behind` (zieht nach jedem main-Merge alle
> auto-merge-armed PRs per `gh pr update-branch` nach). Damit stockt bei strikter „require branches up
> to date"-Protection **kein** serieller T0/T1-PR mehr (kein manuelles `update-branch`). Auch dieser
> Workflow muss vom **Menschen** gepusht werden. Auslassen, wenn du kein natives Auto-Merge willst.

---

## 3. Die Stopps — wie du freigibst (Anker b)

Der Driver kann sich **nicht selbst** freigeben. Eine Freigabe des PR ist gültig nur als
**GitHub-PR-Review durch einen Menschen** (CODEOWNER), und nur auf den **aktuellen** Commit.

- **Lokale Stopps (`decision`, `spec-review`):** Du antwortest im **Chat**, nicht auf GitHub. Sie sind keine CI-Gates; das
  Review des End-PR sichert die Kette ab.
- **Review des End-PR (`merge-review`, jedes Tier):** Du prüfst den PR und klickst auf GitHub **Approve**. `verify-review` auf CI
  bestätigt: ein Mensch (nicht Autor, nicht Agent-Bot) hat den aktuellen HEAD approved → der Driver mergt.
- **T3-Merge:** Branch-Protection verlangt den CODEOWNER-Approve + grüne Checks; der Agent
  ist vom Merge ausgeschlossen. Du gibst frei → Merge.

Wird nach der Freigabe noch etwas geändert (neuer Commit), **verwirft GitHub die Freigabe**
(„dismiss stale approvals") → der Stopp greift erneut. So ist die Freigabe an den exakten
Stand gebunden.

> Das lokale `.devloop/*.approved`-Token + der lokale Merge-Hook sind nur **advisorische
> Schnellspur** für die innere Schleife — **nicht** die Autorität. Maßgeblich ist immer der
> GitHub-Review + die CI-Checks.

---

## 4. Einzelne Stationen ohne Orchestrierung

Jede Station gibt es auch als Einzel-Skill (ohne die harten Stopps), z.B. zum Üben:
`/devloop:specify`, `/devloop:spec-to-tests`, `/devloop:spec-to-twin` *(optional)*, `/devloop:implement`, `/devloop:critic`, `/devloop:smoke` *(optional)*.
Für den echten, abgesicherten Lauf nimm `/devloop:loop`.

---

## 5. Wenn der Driver verweigert oder eskaliert

- **„REFUSE_GUARDIANS"** — ein Wächter fehlt im Repo. Das ist kein Bug, sondern die
  eingebaute Sicherheit: ohne die Wächter wäre „mach das Gate grün" ein Gaming-Beschleuniger.
  Wächter nachrüsten (§1), dann erneut.
- **Eskalation** (Max-Iter / Stagnation / Gate-Tamper) — der Driver stoppt sauber und
  übergibt an den benannten Owner. Ein wiederholt rotes Gate ist selbst ein Signal (meist
  Spec-Unklarheit) — nicht endlos würgen lassen.
- **„Agent ändert das Gate statt den Code"** — ein Diff am geschützten Satz wird als
  Reward-Hacking-Alarm gewertet (`verify-review` / Protected-Set), nicht als Fortschritt.
