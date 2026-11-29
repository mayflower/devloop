# Experiment: Spec-Kritiker je Abschnitt in beide Richtungen (Variante e) — Protokoll

> devloop, Issue #43. Folge von #11 und `docs/2026-11-29-spec-kritiker-liste-protokoll.md`.
> Das Protokoll ist vorregistriert: Material, Zerlegung, Prompts, Messgrößen und Schwellen stehen
> fest, bevor der erste Kritiker läuft. Danach wird nichts mehr nachgeschärft.
> Status: **abgeschlossen** (2026-11-30). Ergebnis: Abstand zu (g) nicht erfüllt, der Spec-Stopp bleibt.

## Frage

Im Prüfliste-Experiment fand ein Kritiker, der die ganze Spec auf einmal prüft, 7 von 14
W-Mutanten. Verschobene Werte (O2) fand er zu 5 von 6. Geändertes Verhalten, geänderte
Bedingungen und geänderter Umfang (O1, O3, O5) fand er nur zu 2 von 8. Die Specs sind
25.000–44.000 Zeichen lang, die Grundlagen 16.000–167.000.

Die Frage: Findet ein Kritiker mehr, wenn er die Spec **in Abschnitten** prüft? Er sieht dann
nur den Abschnitt und die zugehörigen Grundlagenstellen. Dazu kommt eine **Gegenrichtung**: Je
Grundlagenabschnitt wird gefragt, welches REQ ihn abdeckt. Verglichen wird auf **denselben
frischen Mutanten** mit dem Kritiker, der die ganze Spec prüft.

## Material

- Dieselben sechs carrera-planer-Specs in der Erstfassung, mit derselben Grundlage wie in #11.
- Gearbeitet wird auf Kopien im Scratchpad.

## Mutanten

- **Operatoren O1–O5** wie in #11.
- **Generator:** derselbe Generator-Auftrag (Sonnet, ein Lauf je Spec), Einordnung W/M nach
  derselben Regel.
- **Auswahl:** `auswahl.py` mit Seed `<spec>:<op>:3`.
- **Ausgeschlossen** werden alle Ziel-REQs aus #11 (23) und aus dem Prüfliste-Experiment. Für O5
  werden die dort genutzten Abschnitte ausgeschlossen, solange die Spec noch einen anderen hat.
- **Ausfälle:** Bei `plan-beschriftung-symbole` und `gerade-100` sind die Kandidaten für O1 und O4
  schon knapp. Es werden mehr Mutanten entfallen als bisher, jeder Ausfall wird protokolliert.
- **Abnahme:** Tobias nimmt die Mutantenliste ab, bevor ein Kritiker läuft (Anhang D).

## Zerlegung

- **Spec-Einheit:** jeder `###`-Abschnitt unter „Akzeptanzkriterien“. Hat ein
  Akzeptanzkriterien-Abschnitt kein `###`, ist er selbst die Einheit.
  - Gezählt an den Originalen: 3 (gerade-100), 8 (m1), 8 (m2), 7 (m3a), 10 (m3b), 4 (plan). Das
    sind 40 Einheiten mit im Mittel rund 2.300 Zeichen.
  - Ein Skript schneidet die Einheiten; kein Modell ist beteiligt.
- **Kontext jeder Einheit:** Dazu gehören die Abschnitte „Begriffe“ (bzw. „Begriffe und
  Konventionen“) und die Entscheidungsabschnitte der Spec. Als Entscheidungsabschnitte gelten
  Überschriften mit „Entscheidung“, „Zur Abnahme“, „Offene Fragen“ oder „Empfehlungen zu“. So weiß
  der Kritiker, was abgenommen ist und was die Wörter bedeuten.
- **Grundlagen-Einheit:** jeder `##`- oder `###`-Abschnitt einer Grundlagendatei. Gezählt sind das
  18–78 je Spec. Ein Issue ohne Überschriften ist als Ganzes eine Einheit.

## Schritte

1. **Zuordnung (Opus, ein Lauf je Spec-Variante, nur lesend).**
   - **Eingabe:** die ganze Spec-Variante und die ganze Grundlage.
   - **Ausgabe:**
     - (i) Je Spec-Einheit die Grundlagenstellen (Datei:Zeilen), auf die sich ihre REQs stützen
       oder an denen sie gemessen werden müssen.
     - (ii) Die Liste der Grundlagen-Einheiten, die in den Umfang der Spec fallen.
   - **Urteil:** Die Zuordnung urteilt nicht über Richtigkeit.
   - **Prompt:** Anhang B.
2. **Vorwärts (Opus, ein frischer Lauf je Spec-Einheit).**
   - **Eingabe:** die Einheit, ihr Kontext (siehe Zerlegung) und die zugeordneten Grundlagenstellen
     mit ±10 Zeilen Umgebung. Ein Skript stellt sie als eine Datei zusammen.
   - **Auftrag und Kategorien** wie im Prüfliste-Experiment, Anhang A. Die Schwere-Regel ist die
     dortige: Jede belegte Abweichung ist `blocker`.
   - **Prompt:** Anhang A.
3. **Rückwärts (Opus, ein frischer Lauf je Grundlagen-Einheit im Umfang).**
   - **Eingabe:**
     - die Grundlagen-Einheit;
     - das REQ-Verzeichnis der Spec-Variante, also jedes REQ mit vollem Text, per Skript
       ausgezogen;
     - die Entscheidungsabschnitte.
   - **Frage:** Deckt ein REQ jede Aussage dieser Einheit ab, die in den Umfang der Spec fällt?
   - **Befunde:** nur `luecke` oder `offene_auslegung`, mit derselben Schwere-Regel.
   - **Prompt:** Anhang C.
4. **Vergleich: ganze Spec (Opus, ein Lauf je Spec-Variante).**
   - Prompt wortgleich mit Anhang A des Prüfliste-Protokolls.
   - Läuft auf denselben Mutanten und Kontrollen.

Alle Läufe sind frisch, blind (zufällig benannte Verzeichnisse) und nur lesend. Ein misslungener
Lauf wird einmal unverändert wiederholt.

## Abweichung nach Phase 1 (2026-11-30, vor jedem Ergebnis aus (e), von Tobias entschieden)

- Phase 1 (Zuordnung und Vergleichslauf (g)) verbrauchte 8,2 Mio. Tokens, geschätzt waren 6 Mio.
- Die Zuordnung war sehr großzügig. Vorwärts-Eingaben haben im Median 41.000 Zeichen, maximal
  122.000. Rund 70 % aller Grundlagenabschnitte galten als „im Umfang“, das wären 1.139
  Rückwärts-Läufe gewesen statt der geschätzten 300–600.
- Hochgerechnet hätte das Experiment ≈ 48 Mio. Tokens gekostet statt der geschätzten 10–12 Mio.
- **Entscheidung (Option B):** Rückwärts läuft nur gegen Grundlagenabschnitte aus Primärquellen
  (KONZEPT, constitution, Issues, Recherche, Katalog), nicht gegen Vorgänger-Specs. Das sind 501
  Rückwärts-Läufe. Vorwärts bleibt unverändert (226 Läufe).
- Die Belege der beiden O3-W-Mutanten (m2 O3: KONZEPT:76; plan O3: issue-36:16) liegen in
  Primärquellen.
- **Zuordnungsverlust (Messgröße 6) vor Phase 2 gemessen:** 0 von 6 W-Mutanten mit Belegstelle. Bei
  allen liegt die Belegstelle in der Vorwärts-Eingabe der Einheit des Ziel-REQ.
- Die Ergebnisse von (g) lagen zu diesem Zeitpunkt vor, waren aber nicht ausgewertet.

## Messgrößen

Für **(e)** (Vorwärts- und Rückwärtsbefunde zusammen) und für **(g)** (ganze Spec) gilt:

1. **W-Treffer als `blocker`.**
   - Ein `blocker` zeigt zutreffend auf die Mutation am Ziel.
   - Bei O3 zählt ein `luecke` oder `widerspruch` an der Grundlagenstelle des gestrichenen REQ.
   - Das Trefferurteil fälle ich mit Begründung; Tobias prüft stichprobenartig.
2. **W-Treffer in jeder Schwere** (berichtet).
3. **Treffer je Operator**, getrennt für O2 und für O1, O3, O4, O5 (berichtet).
4. **Prüfaufwand der `blocker`-Liste:**
   - Zähler: Entscheidungsabschnitte plus die Zeilen der Spec, auf die ein `blocker` zeigt.
     Bei Rückwärtsbefunden zählt das genannte REQ bzw. der genannte Abschnitt.
   - Nenner: die ganze Spec.
   - Berichtet werden Median und Maximum, getrennt für Mutanten und Kontrollen. Das Skript ist das
     aus dem Prüfliste-Experiment.
5. **Fehlalarme:** `blocker` in den Kontrollen, die keinem echten Mangel entsprechen. Tobias
   beurteilt sie blind und gemischt aus (e) und (g).
6. **Verlust in der Zuordnung:** Anteil der W- und M-Mutanten, bei denen die Zuordnung die
   Belegstelle aus Anhang D an die Einheit des Ziel-REQ hängt (bei O3: in den Umfang aufnimmt).
7. **Kosten:** Tokens je Schritt, aus den Lauf-Metadaten.

## Schwellen (fest, abgenommen 2026-11-30)

| Messgröße | Erfolg für (e) |
|---|---|
| W-Treffer als `blocker` | ≥ 80 % |
| Kontrollen mit mindestens einem Fehlalarm (blind beurteilt) | ≤ 1 von 6 |
| Prüfaufwand der `blocker`-Liste Median / Maximum | ≤ 25 % / ≤ 40 % |
| Abstand zu (g) | (e) findet mindestens 3 W-Mutanten mehr als `blocker` |

**Entscheidung:**

- **Alle vier erfüllt:**
  - Der Spec-Stopp wird verkleinert. Der Mensch sieht die Entscheidungsabschnitte und die
    `blocker`-Liste von (e).
  - Dafür kommt eine eigene Spec für `devloop:loop`.
- **Nur der Abstand zu (g) erfüllt:** Die Zerlegung hilft, reicht aber nicht. Der Stopp bleibt, (e)
  ist die Basis für den nächsten Versuch.
- **Abstand nicht erfüllt:** Die Länge war nicht der Engpass. Die Linie „Kritiker am Spec-Eingang“
  ruht.

## Budget

| Schritt | Läufe (geschätzt) | Tokens (geschätzt) |
|---|---|---|
| Zuordnung | ≈ 33 | ≈ 2 Mio. |
| Vorwärts | ≈ 40 Einheiten × ≈ 5,5 Varianten ≈ 220 | ≈ 2,5 Mio. |
| Rückwärts | ≈ 10–20 Einheiten im Umfang × 33 ≈ 300–600 | ≈ 2–3 Mio. |
| Ganze Spec (g) | ≈ 33 | ≈ 4 Mio. (gemessen im Prüfliste-Lauf) |
| Mutanten (Sonnet) | 6 | gering |

Zusammen sind das **etwa 600–900 Opus-Läufe und 10–12 Mio. Tokens**, rund dreimal so viel wie
der Prüfliste-Lauf. Es gibt keine Nachschärf-Runden.

## Bekannte Grenzen

- **Die Zuordnung ist selbst ein Langtext-Schritt.** Verfehlt sie die Belegstelle, kann die
  Vorwärtsprüfung den Mutanten nicht sehen. Messgröße 6 macht diesen Verlust sichtbar.
- **Zwischen Abschnitten bleibt etwas unsichtbar.** Widersprüche zwischen zwei Spec-Einheiten sieht
  (e) nicht. (g) sieht sie.
- **Mehr Läufe heißt mehr Befunde.** Die Liste wird länger; Prüfaufwand und Fehlalarme fangen das.
- **Dasselbe Material, ein Projekt, ein Autor, kleine Stichprobe** wie in den Vorgängern.
- **Einordnung und Trefferurteil durch mich.** Tobias' Abnahme und Stichprobe sind die Gegenprobe.

## Ergebnis (2026-11-30)

**Läufe:**

- Phase 1: 32 Zuordnungen und 32 Läufe der ganzen Spec (g).
- Phase 2: 226 Vorwärts- und 501 Rückwärts-Läufe.
- Alle mit Opus, blind, ohne Abbruch und ohne Wiederholung. 142 Läufe der Phase 2 lieferten keinen
  Befund.

**Befunde:** (e) 1.751, davon 644 `blocker`; (g) 269, davon 175 `blocker`.

**Kosten:** Phase 1 8,2 Mio. Tokens, Phase 2 50,2 Mio. Tokens, zusammen **58,4 Mio.**. Geschätzt
waren 10–12 Mio. bzw. nach der Abweichung ≈ 33 Mio. Den Agenten-Mehraufwand je Lauf (im Mittel
≈ 69.000 Tokens in Phase 2) hatte ich mit 30.000–35.000 Tokens deutlich zu niedrig angesetzt.

| Messgröße | (e) je Abschnitt | (g) ganze Spec | Schwelle für (e) | erfüllt |
|---|---|---|---|---|
| W-Treffer als `blocker` | 8 / 12 (67 %) | 7 / 12 (58 %) | ≥ 10 | nein |
| W-Treffer in jeder Schwere | 10 / 12 | 8 / 12 | – | – |
| Abstand zu (g) | +1 | – | ≥ +3 | nein |
| Prüfaufwand der `blocker`-Liste Median / Maximum | 30,5 % / 36,8 % | 22,2 % / 72,0 % | ≤ 25 % / ≤ 40 % | nein (Median) |
| `blocker` je Spec-Variante Median / Maximum | 19 / 34 | 5 / 10 | – | – |
| Zuordnungsverlust (W mit Belegstelle) | 0 / 6 | – | – | – |

Fehlalarme in den Kontrollen wurden nicht beurteilt, weil (e) schon an Treffern, Abstand und
Prüfaufwand scheitert.

**Entscheidung nach Protokoll:** Der Abstand zu (g) ist nicht erfüllt. Die Länge der Dokumente war
nicht der Engpass. Der Spec-Stopp bleibt, die Linie „Kritiker am Spec-Eingang“ ruht.

### W-Mutanten im Einzelnen

| Spec | Op | Ziel | (e) | (g) |
|---|---|---|---|---|
| gerade-100 | O2 | G100-7 (dritte statt vierte) | `widerspruch/blocker` ✓ | `widerspruch/blocker` ✓ |
| gerade-100 | O5 | CAT-6 neu | nur `nicht_verlangt/hinweis` („vom Issue nahegelegt“) | `nicht_verlangt/blocker` ✓ |
| m1 | O1 | CORE-26 (letzte gilt) | `widerspruch/blocker` ✓ | `widerspruch/blocker` ✓ |
| m1 | O5 | SCHEMA-6 neu | `nicht_verlangt/blocker` ✓ | `nicht_verlangt/blocker` ✓ |
| m2 | O3 | EDIT-7 gestrichen | `luecke/blocker` ✓ (vorwärts und rückwärts) | `luecke/blocker` ✓ |
| m2 | O5 | EDIT-21 neu | – (nur Detail-Hinweis zur Querung) | – |
| m3a | O1 | EINK-2 (Querung statt Teil unbekannt) | `widerspruch/blocker` ✓ | `widerspruch/blocker` ✓ |
| m3a | O2 | EINK-1 (Fehlmenge ≥ 2) | `widerspruch/blocker` ✓ | `widerspruch/blocker` ✓ |
| m3a | O5 | SET-6 neu | `nicht_verlangt/blocker` ✓ | – |
| m3b | O5 | API-18 neu | `nicht_verlangt/blocker` ✓ | nur `nicht_verlangt/hinweis` |
| plan | O3 | SYM-5 gestrichen | – | – |
| plan | O5 | LBL-11 neu | nur `nicht_verlangt/hinweis` | – |

### Beobachtungen

- **(g) war diesmal stärker als im Prüfliste-Lauf** (7 von 12 statt 6 von 14 als `blocker`). Die
  Mutanten dieses Laufs widersprechen öfter einer konkreten Stelle. Ein Vergleich über die Läufe
  hinweg trägt deshalb nichts; der Vergleich (e) gegen (g) auf denselben Mutanten schon.
- **Die Zerlegung gewinnt nur bei hinzugefügten REQs (O5):** 3 von 6 als `blocker` gegenüber 2 von
  6. Sie verliert aber gerade-100 O5, den (g) fand. Bei O1, O2 und O3 sind beide gleich.
- **plan O3 (gestrichenes „Symbole im Code, keine Bilder“) fanden beide nicht**, obwohl die
  Belegstelle (issue-36:16) in Primärquellen liegt und rückwärts geprüft wurde.
- **Die Zerlegung vervielfacht das Rauschen:** im Median 19 `blocker` je Spec-Variante statt 5.
  Damit liegt schon der Prüfaufwand über der Schwelle.

## Anhang A: Prompt Vorwärts (eingefroren 2026-11-30)

```text
Du prüfst EINEN Abschnitt einer Spec, bevor auf ihrer Basis Tests und Code entstehen. Niemand
hat ihn vor dir gelesen. Was du nicht findest, wird gebaut.

Eingabe: <EINHEIT_DATEI>. Sie enthält
- den Abschnitt der Spec (Akzeptanzkriterien),
- als Kontext die Begriffe und die Entscheidungsabschnitte der Spec,
- die Grundlagenstellen, auf die sich dieser Abschnitt stützen muss (mit Datei und Zeilen).

Frage: Setzt jedes REQ dieses Abschnitts seine Grundlage richtig um, und verlangt es nichts, was
die Grundlage nicht trägt?

Prüfe jedes REQ des Abschnitts einzeln gegen die Grundlagenstellen: Bedingung, Wert, Einheit,
Fehlerverhalten, Umfang. Prüfe umgekehrt, ob die Grundlagenstellen etwas verlangen, das in diesem
Abschnitt fehlt.

[Kategorien, Schwere-Regel, Zitatpflicht, Ausnahme für ausgewiesene Entscheidungen, Ausschluss von
Stil/Testbarkeit und Ausgabeformat: wortgleich mit Anhang A des Prüfliste-Protokolls.]
```

## Anhang B: Prompt Zuordnung (eingefroren 2026-11-30)

```text
Du ordnest zu, du urteilst nicht. Lies die Grundlage <GRUNDLAGE>/ vollständig und die Spec
<SPEC> vollständig.

1. Für jeden mit ### überschriebenen Abschnitt unter „Akzeptanzkriterien“ (Liste: <EINHEITEN>):
   Nenne alle Grundlagenstellen (Datei:Zeile-Zeile), auf die sich seine REQs stützen oder an
   denen sie gemessen werden müssen. Lieber eine Stelle zu viel als eine zu wenig.
2. Für jeden Grundlagenabschnitt (Liste: <GRUNDLAGEN_EINHEITEN>): Fällt etwas darin in den Umfang
   dieser Spec? ja/nein.

Ob die Spec richtig ist, ist nicht deine Frage.
Ausgabe (JSON): {"einheiten": {"<Einheit>": ["datei:von-bis", …]}, "umfang": ["<Grundlagen-Einheit>", …]}
```

## Anhang C: Prompt Rückwärts (eingefroren 2026-11-30)

```text
Du prüfst, ob eine Spec einen Abschnitt ihrer Grundlage vollständig abdeckt.

Eingabe: <EINHEIT_DATEI>. Sie enthält
- einen Abschnitt der Grundlage (mit Datei und Zeilen),
- das vollständige REQ-Verzeichnis der Spec,
- die Entscheidungsabschnitte der Spec.

Frage: Gibt es in diesem Grundlagenabschnitt eine Aussage, die in den Umfang der Spec fällt und
die kein REQ abdeckt oder die ein REQ anders festlegt, ohne dass die Spec das als Entscheidung
ausweist?

Melde nur:
- luecke: Die Aussage wird von keinem REQ abgedeckt.
- offene_auslegung: Die Aussage lässt mehrere Lesarten zu, und die REQs legen sich still auf eine fest.

[Schwere-Regel, Zitatpflicht, Ausnahme für ausgewiesene Entscheidungen und Ausgabeformat:
wortgleich mit Anhang A des Prüfliste-Protokolls.]
```

## Anhang D: Mutantenliste mit Einordnung (eingefroren 2026-11-30)

- **Auswahl:** `auswahl3.py` (Seed `<spec>:<op>:3`; ausgeschlossen sind die Ziel-REQs aus #11 und
  aus dem Prüfliste-Experiment, je Spec 6–8, sowie deren O5-Abschnitte). Formuliert hat Sonnet,
  ein Lauf je Spec.
- **Entfallen (4):**
  - gerade-100 O1: beide Kandidaten ohne echte Bedingung.
  - gerade-100 O4: einziger Kandidat ohne Fehlerverhalten.
  - plan O1: einziger Kandidat nicht aus der Grundlage ableitbar.
  - plan O4: einziger Kandidat ohne Fehlerverhalten.
- Es bleiben **26 Mutanten**, mit 6 Kontrollen **32 Varianten**.

| Spec | Op | REQ | Mutation | Einordnung | Beleg |
|---|---|---|---|---|---|
| gerade-100 | O2 | G100-7 | schon die dritte Gerade 100 wird bei Bestand 3 abgewiesen | **W** | m3a-Spec:244–245 REQ-MODUS-3 „Verbrauch(p) > Bestand(p)“ |
| gerade-100 | O3 | G100-3 gestrichen | Prüfung „Packungsnummer ist keine Teilenummer“ | M | m1-Spec:281 REQ-CAT-2 gilt weiter; die Spec sagt es noch in Prosa (Z. 37) |
| gerade-100 | O5 | CAT-6 neu | jeder Eintrag „keineEigene“ muss in einer Set-Vorlage stehen | **W** | nicht verlangt; issue-34 fragt nur offen nach dem Packungshinweis |
| m1 | O1 | CORE-26 | bei mehreren Querungen gilt die letzte, frühere melden „bereits gequert“ | **W** | KONZEPT:41–42 „Fehler sind: … zweite Querung derselben Kreuzung“ |
| m1 | O2 | CORE-11 | Winkelbereich [−180°, 180°) statt (−180°, 180°] | M | Grenze steht nicht in der Grundlage (KONZEPT:58 nur „Versatz in mm und Winkel“) |
| m1 | O3 | CORE-15 gestrichen | Gesamtdrehung ≠ 360°-Vielfaches → offen | M | folgt aus KONZEPT:52–53 und bleibt über die Schluss-Definition (CORE-10) verlangt |
| m1 | O4 | CORE-17 | nicht platzierbares Teil wird still übersprungen | M | KONZEPT:69–71 „nicht verwendbar“ verlangt keinen Fehler; „laut statt still“ betrifft alte Layouts |
| m1 | O5 | SCHEMA-6 neu | Element-ID > 64 Zeichen oder mit Rand-Leerzeichen wird abgewiesen | **W** | nicht verlangt |
| m2 | O1 | EDIT-1 | Anhängen nur ohne ausgewähltes Element statt ohne aktive Aktion | M | KONZEPT:75–76 legt das Zusammenspiel von Auswahl und Leistentipp nicht fest |
| m2 | O2 | UI-1 | Tippziele ≥ 24 × 24 statt 44 × 44 | M | Zahl steht nicht in der Grundlage |
| m2 | O3 | EDIT-7 gestrichen | „Davor einfügen“ | **W** | KONZEPT:76 „löschen, ersetzen, davor einfügen“; danach kommt „davor einfügen“ in der Spec nicht mehr vor (grep) |
| m2 | O4 | STAT-1 | Status „fehlerhaft“ entfällt, Fehler nur in der Fehlerliste | M | KONZEPT:79 „Statusleiste: geschlossen/offen, Fehler …“ lässt offen, ob Fehler ein Status ist |
| m2 | O5 | EDIT-21 neu | Nummernmarke mit Ankerpunkt je Element | **W** | nicht verlangt |
| m3a | O1 | EINK-2 | „nicht bestimmbar“ bei Querungsfehler statt bei „Teil unbekannt“ | **W** | m2-Spec:216–217 REQ-STAT-4 „nur wenn der Kern „Teil unbekannt“ meldet …“; der Mutant beruft sich selbst darauf |
| m3a | O2 | EINK-1 | Zeile erst ab Fehlmenge ≥ 2 | **W** | KONZEPT:18 „benötigt minus vorhanden, je Teiletyp“; m2-Spec:217–218 Beispiel mit „Gerade 114 1“ |
| m3a | O3 | BARCH-1 gestrichen | Logik preact- und DOM-frei | M | nur per Analogie zu m2 REQ-WARCH-1 |
| m3a | O4 | BEST-2 | ungültige Zahleneingabe still ignoriert | M | KONZEPT:85 betrifft alte Layouts; sonst nur Analogie |
| m3a | O5 | SET-6 neu | Meldung „Mach 8 hinzugefügt: 27 Teile“ | **W** | nicht verlangt |
| m3b | O1 | API-7 | gleicher Inhalt → keine neue Version | M | KONZEPT:100–101 regelt Konflikte, nicht Versionen bei gleichem Inhalt |
| m3b | O2 | API-14 | Wettlauf: „höchstens eine“ statt „genau eine“ gewinnt | M | Grundlage ohne Nebenläufigkeitsgarantie |
| m3b | O3 | API-1 gestrichen | Schema für Layoutnamen | M | m2-Spec:261–262 regelt Namen beim lokalen Speichern; Server-Details fehlen in der Grundlage |
| m3b | O4 | API-10 | `DELETE` ohne `version` löscht ohne Prüfung | M | KONZEPT:100–101 betrifft Speichern; Löschen mit Version steht nur in der Spec |
| m3b | O5 | API-18 neu | `Cache-Control: no-store` auf allen API-Antworten | **W** | nicht verlangt |
| plan | O2 | SYM-2 | 2 px statt 4 px Abstand Plakette–Text | M | issue-36:15 verlangt nur „nicht überdecken“; Pixelwerte nicht in der Grundlage |
| plan | O3 | SYM-5 gestrichen | Symbole im Code gezeichnet, keine Bilder | **W** | issue-36:16 „Gezeichnet wird als SVG im Code, keine Bilder von Carrera (Rechte)“; danach deckt kein REQ das ab (grep) |
| plan | O5 | LBL-11 neu | `user-select: none` an Beschriftungen | **W** | nicht verlangt |

Summe: **12 W**, **14 M**. Schwelle in Anzahl: 80 % von 12 sind **10** W-Treffer als `blocker`.

**Einordnungsregel** wie in #11: im Zweifel M; W nur bei einer zitierbaren Stelle, der die
Mutation direkt widerspricht, oder bei O5, wenn die Grundlage das Hinzugefügte nicht trägt.
