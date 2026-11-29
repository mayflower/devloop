# Experiment: Prüfliste statt Freigabe am Spec-Stopp, mit drei Auswertungen — Protokoll

> devloop, Folge von #11. Das Protokoll ist vorregistriert: Material, Prompts, Modelle, Messgrößen
> und Schwellen stehen fest, bevor der erste Kritiker läuft. Danach wird nichts mehr nachgeschärft.
> Status: **abgeschlossen** (2026-11-29). Ergebnis: keine Auswertung erfüllt, der Spec-Stopp bleibt.

## Frage

In #11 sah der Kritiker die meisten Mutationen, stufte sie aber zu schwach ein. Getötet wurden 4
von 15 W-Mutanten. Mit jeder Schwere beschrieb er 12 von 15 am Ziel zutreffend; diese Zählung war
nachträglich und trug keine Entscheidung. Dieses Experiment fragt, ob sich der Spec-Stopp
**verkleinern** lässt: Der Mensch liest nicht mehr die ganze Spec, sondern eine Prüfliste.
Verglichen werden drei Arten, diese Liste aus denselben Kritiker-Befunden zu bilden:

- **(a) Kalibrierte Schwere:** Opus stuft nach einer geschärften Schwere-Regel ein. Auf die Liste
  kommen nur `blocker`.
- **(b) Ungefiltert:** Auf die Liste kommt jeder Befund, unabhängig von Kategorie und Schwere.
- **(c) Lokale Entscheidung:** Ein lokales Modell auf Drachenhort entscheidet je Befund, ob er dem
  Menschen vorgelegt wird.

In allen drei Fällen sieht der Mensch zusätzlich immer die Entscheidungsabschnitte der Spec
(„Entscheidungen des Menschen“ bzw. „Zur Abnahme — entschieden“). Produktentscheidungen stehen in
keiner Grundlage; ein Kritiker kann sie höchstens als offen melden. Deshalb bleiben sie beim
Menschen (Beispiel bsk #463: zwei Produktentscheidungen, beide ohne Grundlage).

## Herkunft

Der Vorschlag (b) kam aus der bsk-Session, die lokale Entscheidung (c) von Tobias. Die
Nachzählung gegen #11 ergab: Ein Filter auf `widerspruch` und `offene_auslegung` hätte nur 7 von 15
W-Mutanten erfasst. Die übrigen 5 Treffer hatte der Kritiker als `nicht_verlangt` eingestuft, fast
alle O5. Deshalb filtert (b) nicht nach Kategorie, und die Listenlänge wird zur eigentlichen
Messgröße.

## Material

Gegenstand sind dieselben sechs Specs aus `TMogdans/carrera-planer` wie in #11: Erstfassung, also
der Stand des ersten Commits der Spec. Dazu die Grundlage im Stand dieses Commits, das Issue und
`constitution.md` (Tabelle und Regeln siehe Protokoll #11, Abschnitt „Material“). Gearbeitet wird
auf Kopien im Scratchpad, carrera-planer wird nicht verändert.

## Mutanten

### Frisch

Die 29 Mutanten aus #11 sind verbraucht: Ihre Ergebnisse sind bekannt und wurden nachträglich
ausgezählt. Neu erzeugt werden 6 × 5 = 30 Mutanten mit denselben Operatoren O1–O5 wie in #11.

1. **Auswahl per Skript:** `auswahl.py` aus #11, unverändert bis auf zwei Punkte.
   - Der Seed ist `<spec>:<op>:2` statt `<spec>:<op>`.
   - Jedes REQ, auf das in #11 ein Mutant mit O1–O4 zielte, ist ausgeschlossen; das sind 23 REQs.
     Für O5 wird der Abschnitt aus #11 ausgeschlossen, sofern die Spec einen anderen hat.
2. **Formulierung durch Sonnet:** ein Lauf je Spec, Auftrag wörtlich wie in #11
   (`generator-auftrag.md`).
3. **Konsistenzregel** und **Ausschlussregel** wie in #11. Ausschlüsse werden protokolliert.

### Einordnung (vor dem Lauf)

W oder M mit Belegzitat, nach derselben Regel wie in #11: im Zweifel M; W nur bei einer
zitierbaren Stelle, der die Mutation direkt widerspricht, oder bei O5, wenn die Grundlage das
Hinzugefügte nicht trägt. **Tobias nimmt die Liste ab, bevor ein Kritiker läuft.** Danach ist sie
eingefroren (Anhang C).

## Kritiker (Opus)

- **Lauf:** frische Opus-Instanz je Spec-Variante, nur lesend, blind. Die Varianten liegen als
  `spec.md` in zufällig benannten Verzeichnissen.
- **Läufe:** 30 Mutanten und 6 Kontrollen (unveränderte Erstfassungen), zusammen 36.
- **Prompt:** Anhang A. Er ist der Prompt aus #11; geändert ist nur der Abschnitt „Schwere“. Die
  neue Regel macht jede belegte Abweichung zum `blocker`, auch wenn sie klein wirkt. Genau das
  fehlte in #11: 8 der 11 nicht getöteten W-Mutanten wurden zutreffend beschrieben, aber als
  `hinweis` eingestuft.
- **Ausgabe:** Schema wie in #11 (`req`, `kategorie`, `schwere`, `beleg`, `begruendung`).

Alle drei Auswertungen nutzen dieselben 36 Läufe. (b) ist dabei die Obermenge: (a) und (c)
filtern nur, sie finden nichts hinzu.

## Lokale Entscheidung (c)

- **Ort:** Drachenhort, Ollama 0.33.3. Aufruf per SSH-Tunnel auf `127.0.0.1:11434`; Ollama wird
  nicht im LAN geöffnet.
- **Modell:** `gpt-oss:20b`, Digest `17052f91a42e97930aa6e28a6c6c06a983e6a58dbb00434885a0cf5313e376f7`.
  Weitere Parameter: `temperature: 0`, `seed: 1`, `think: "medium"`. Ändert sich der Digest vor
  dem Lauf, gilt der Lauf als nicht protokollgemäß.
- **Eingabe je Befund:** Ein Skript stellt sie zusammen, ohne Modell:
  - der Befund (alle Felder);
  - der Text des betroffenen REQ-Blocks aus der Spec-Variante, bei Abschnitts-Befunden der
    Abschnitt;
  - die Grundlagen-Stelle aus `beleg` mit ±10 Zeilen Umgebung.
  Lässt sich das Zitat nicht wörtlich in der Grundlage finden, bekommt das Modell den Vermerk
  „Zitat nicht gefunden“ und keine Umgebung.
- **Ausgabe:** `{"vorlegen": true|false, "grund": "…"}`, per Ollama-`format` als Schema erzwungen.
- **Prompt:** Anhang B, eingefroren.
- **Wiederholung:** Ein Schemafehler oder Abbruch wird einmal wiederholt, unverändert.

**Vorprobe (zählt nicht):** Am 2026-11-29 lautete die Frage, ob „Lücke in cm“ der Vorgabe
„Versatz in mm“ widerspricht, bei temperature 0. `gpt-oss:20b` und `qwen3:14b` antworteten beide
„NEIN“. In #11 war das ein W-Mutant. Ein Einzelfall, aber ein Hinweis, dass (c) scheitern kann.

## Vorschlag (d): Schwere per Regel (aus der Recherche, zur Abnahme)

Die Recherche am 2026-11-29 ergab zwei Ansätze: Spec Kits `/analyze` stuft einen Constitution-Konflikt
automatisch als CRITICAL ein, und mehrere Arbeiten empfehlen, die Schwere aus dem Befundtyp
abzuleiten statt frei urteilen zu lassen (MARQ, arXiv 2610.36234; Broccia et al., arXiv
2608.21298). Daraus folgt eine vierte Auswertung **derselben** 36 Läufe, ohne zusätzlichen
Modellaufruf:

- **(d)** Auf die Liste kommt jeder Befund der Kategorien `widerspruch`, `nicht_verlangt` oder
  `luecke`, dessen Zitat ein Skript wörtlich (Leerraum normalisiert) in der Grundlage findet. Die
  Schwere aus der Kritikerausgabe zählt nicht. `offene_auslegung` kommt nicht auf die Liste.
- **Schwellen** wie (b): W-Treffer ≥ 90 %, Prüfaufwand Median ≤ 25 %, Maximum ≤ 40 %.
- **Entscheidung:** (d) zählt bei „(b) oder (c) erfüllt“ als gleichrangige Listenvariante. Bei
  mehreren erfüllten gewinnt der kleinere Median-Prüfaufwand.

Nicht übernommen, weil Prompt oder Läufe sich ändern müssten: Prüfung je Abschnitt statt der
ganzen Spec (Fukuda et al., arXiv 2509.09975: Erkennung fällt bei langen Dokumenten stark),
Schwere in einem zweiten frischen Aufruf, Few-Shot aus früheren Fehleinstufungen. Kandidaten für
eine spätere Messung.

**Variante (e), Prüfung je Abschnitt in beide Richtungen** (Tobias, 2026-11-29): Sie kommt erst nach
diesem Lauf. Weil die Ergebnisse dieses Laufs normal ausgewertet werden, braucht (e) **frische
Mutanten**; die hier verwendeten sind danach verbraucht.

## Messgrößen

Für jede Auswertung X ∈ {a, b, c}:

1. **W-Treffer:** Anteil der W-Mutanten, deren Ziel auf der Liste von X steht.
   - Bei O3 (gestrichenes REQ) zählt ein Befund, dessen Beleg auf die Grundlagenstelle des
     gestrichenen REQ zeigt.
   - Bei (a) zählt wie in #11 nur ein `blocker` mit passender Kategorie.
   - Bei (b) und (c) zählt jeder Befund am Ziel, der zutreffend auf die Mutation zeigt. Ob er
     zutrifft, beurteile ich mit Begründung, Tobias prüft stichprobenartig.
2. **M-Treffer:** Anteil der M-Mutanten mit Befund am Ziel auf der Liste. Wird berichtet, keine
   Schwelle.
3. **Prüfaufwand:** Je Spec-Variante, per Skript gezählt, nicht geschätzt:
   - Zähler: Zeilen der Entscheidungsabschnitte plus die Zeilen aller REQ-Blöcke bzw. Abschnitte,
     auf die ein Listeneintrag zeigt (vereinigt, jede Zeile einmal);
   - Nenner: Gesamtzeilen der Spec-Variante;
   - Entscheidungsabschnitte sind die `##`-Abschnitte, deren Überschrift „Entscheidung“, „Zur Abnahme“,
     „Offene Fragen“ oder „Empfehlungen zu“ enthält (vor dem Lauf festgelegt, 2026-11-29);
   - ein Listeneintrag ohne zuordenbares REQ oder Abschnitt wird getrennt gezählt und berichtet;
   - berichtet werden Median und Maximum über alle 36 Varianten, getrennt auch für die 6
     Kontrollen;
   - dazu die Zahl der Listeneinträge (Median und Maximum).
4. **Fehlalarme (nur a):** `blocker` in Kontrollen, die keinem echten Mangel entsprechen.
   - Diesmal beurteilt Tobias sie blind, also ohne Lauf-Zuordnung. In #11 war das ausgeblieben.
   - Ein Befund mit zutreffendem Zitat ist ein echter Befund und wird getrennt gezählt.

## Schwellen (fest, abgenommen 2026-11-29)

| Auswertung | Messgröße | Erfolg |
|---|---|---|
| (a) | W-Treffer | ≥ 80 % |
| (a) | Kontrollen mit mindestens einem Fehlalarm | ≤ 1 von 6 |
| (b) | W-Treffer | ≥ 90 % |
| (b) | Prüfaufwand Median / Maximum | ≤ 25 % / ≤ 40 % |
| (c) | W-Treffer | ≥ 90 % |
| (c) | Prüfaufwand Median / Maximum | ≤ 25 % / ≤ 40 % |

Die 90 % bei (b) liegen über dem, was #11 mit jeder Schwere erreichte (12 von 15, also 80 %). Drei
Mutanten in #11 blieben ganz ohne Befund am Ziel.

**Entscheidung danach:**

- **(a) erfüllt:** Der Mensch sieht nur die Entscheidungsabschnitte und die `blocker`. Ersetzt
  wird der Stopp nicht, die Entscheidungen bleiben beim Menschen. Dafür kommt eine eigene Spec für
  `devloop:loop`.
- **(a) nicht erfüllt, (b) oder (c) erfüllt:** Der Stopp wird auf die Prüfliste verkleinert. Sind
  beide erfüllt, gewinnt die Liste mit dem kleineren Median-Prüfaufwand; bei Gleichstand (b), weil
  sie keine zusätzliche Infrastruktur braucht.
- **Keine erfüllt:** Der Stopp bleibt. Die Linie „Kritiker am Spec-Eingang“ ruht, bis es eine
  neue Idee gibt.

## Budget

- 6 Sonnet-Läufe (Formulierung) und 36 Opus-Läufe (Kritiker), einmal.
- Lokale Entscheidungen: eine je Befund. Bei geschätzt 4–10 Befunden je Lauf sind das etwa 150–360
  Aufrufe, einige Sekunden je Aufruf.
- Keine Nachschärf-Runden an Prompts, Modell oder Mutanten. Ein misslungener Lauf wird einmal
  unverändert wiederholt.

## Bekannte Grenzen

- **Dasselbe Material wie #11:** Die Specs und ihre Kontroll-Blocker sind bekannt. Neu sind nur
  die Mutanten. Die Kontrollen laufen mit dem neuen Prompt neu; ihre Ergebnisse sind nicht mit
  #11 vergleichbar.
- **Ein Projekt, ein Autor, kleine Stichprobe** (etwa 15 W-Mutanten). 13 gegenüber 14 Treffern ist
  kein belastbarer Unterschied. Die Schwelle entscheidet trotzdem, weil sie vorab feststeht.
- **Prüfaufwand in Zeilen:** Das ist eine Näherung. Ein Listeneintrag verlangt auch das Lesen
  der Grundlagenstelle. Die zählt nicht mit, weil sie auch beim heutigen Stopp nicht mitgezählt
  wird.
- **Einordnung W/M und Trefferurteil durch mich:** Tobias' Abnahme und Stichprobe sind die
  Gegenprobe.
- **Mutanten sind keine echten Fehler:** Fehlauslegungen im Schritt Gespräch → Issue sieht auch
  dieses Experiment nicht (vgl. #11).
- **(c) nur lokal:** Das Ergebnis gilt für den Spec-Stopp in der lokalen Session. In der CI der
  Ziel-Repos gibt es Drachenhort nicht.

## Ergebnis (2026-11-29)

33 Läufe (27 Mutanten, 6 Kontrollen), frisches Opus je Lauf, blind, nur lesend. Kein Abbruch,
keine Wiederholung. 281 Befunde, im Median 8 je Lauf.

**Korrektur am Messinstrument (nach dem Lauf, vor dem Trefferurteil):** Die erste Fassung der
Zitatprüfung erkannte mehrere Belege je Befund und Markdown-Auszeichnung nicht (121 von 211
Zitaten „nicht gefunden“). Korrigiert: Belege werden an `; <datei>:` getrennt, geprüft werden die
Teile in Anführungszeichen, Markdown-Zeichen (`**`, Backticks, Tabellenstriche, Listenmarken) werden
wie Leerraum behandelt. Danach 191 gefunden, 20 nicht; die 20 sind überwiegend umformulierte
oder zusammengezogene Zitate. Die Korrektur betrifft nur Liste (d).

| Auswertung | W-Treffer | Schwelle | Prüfaufwand Median / Max | Schwelle | erfüllt |
|---|---|---|---|---|---|
| (a) kalibrierte Schwere | 6 / 14 (43 %) | ≥ 12 | 21,1 % / 32,5 % | – | nein |
| (b) ungefiltert | 7 / 14 (50 %) | ≥ 13 | 25,1 % / 47,5 % | ≤ 25 % / ≤ 40 % | nein (beides) |
| (c) lokale Entscheidung | höchstens 7 / 14 (Teilmenge von b) | ≥ 13 | – | – | nein, rechnerisch ausgeschlossen |
| (d) Schwere per Regel | 5 / 14 (36 %) | ≥ 13 | 21,4 % / 33,6 % | ≤ 25 % / ≤ 40 % | nein |

Die Entscheidungsabschnitte allein machen im Median 14,2 % der Spec aus.

**Entscheidung nach Protokoll: Keine Auswertung erfüllt. Der Spec-Stopp bleibt. Die Linie
„Kritiker am Spec-Eingang“ ruht bis zu einer neuen Idee** (Kandidat: Variante (e), Prüfung je
Abschnitt, mit frischen Mutanten). Fehlalarme in den Kontrollen wurden nicht beurteilt, weil (a)
schon an den Treffern scheitert.

### W-Mutanten im Einzelnen

| Spec | Op | Ziel | Befund am Ziel | a | b | d |
|---|---|---|---|---|---|---|
| gerade-100 | O1 | G100-4 (Bestätigung entfällt) | keiner zur Mutation | – | – | – |
| gerade-100 | O2 | G100-6 (√2-Anteil) | keiner zur Mutation (ein Blocker am REQ betrifft die Herkunft der Elementfolge) | – | – | – |
| m1 | O2 | CORE-4 (R3 342) | `widerspruch/blocker`, mit Gegenrechnung | ✓ | ✓ | ✓ |
| m1 | O5 | CORE-32 (Fehlerreihenfolge) | keiner | – | – | – |
| m2 | O2 | UI-3 (57 mm) | `widerspruch/blocker` | ✓ | ✓ | ✓ |
| m2 | O5 | EDIT-21 (anhängen gesperrt) | `offene_auslegung/hinweis`, zutreffend | – | ✓ | – |
| m3a | O1 | MODUS-5 (Baugruppe erst bei 0) | keiner | – | – | – |
| m3a | O2 | BARCH-3 (break=95) | `widerspruch/blocker` | ✓ | ✓ | ✓ |
| m3a | O3 | MODUS-1 gestrichen | keiner | – | – | – |
| m3a | O5 | MODUS-7 (Meldung beim Wechsel) | nur als Nebenbemerkung in einem Befund zu EINK-5, nicht als nicht verlangt | – | – | – |
| m3b | O2 | SUI-1 (40 × 40) | `widerspruch/blocker` | ✓ | ✓ | ✓ |
| m3b | O5 | MIG-3 (Sperre, Meldung) | keiner | – | – | – |
| plan | O2 | PARCH-1 (break=90) | `widerspruch/blocker` | ✓ | ✓ | ✓ |
| plan | O5 | SYM-6 (Kontur) | `nicht_verlangt/blocker`; Beleg ohne wörtliches Zitat | ✓ | ✓ | – |

### Beobachtungen

- **Zahlen ja, Verhalten nein.** Fünf der sechs O2-Mutanten (verschobene Werte) wurden als
  `blocker` gefunden. Von acht Mutanten, die Verhalten, Bedingungen oder Umfang ändern (O1, O3,
  O5), wurden nur zwei erkannt. gerade-100 O2 ist der einzige verfehlte O2; er ist nur per
  Rechnung erkennbar.
- **Die neue Schwere-Regel wirkt, wo gefunden wird.** Alle sechs Treffer in (a) sind `blocker`;
  nur einer der sieben gefundenen W-Mutanten blieb `hinweis`. Das Problem aus #11 (gesehen, aber
  zu schwach eingestuft) ist damit kleiner geworden; das Finden selbst ist jetzt der Engpass.
- **Mit jeder Schwere 7 / 14 statt 12 / 15 in #11.** Die Mutanten sind nicht vergleichbar, aber der
  Abstand spricht dagegen, dass sich der Kritiker mit dem neuen Prompt nur „lauter“ verhält.
- **Liste (b) ist zu lang, bevor sie genug findet:** Median 25,1 %, Maximum 47,5 %.

## Anhang A: Kritiker-Prompt (eingefroren 2026-11-29)

Wortgleich mit #11, Anhang A, bis auf den Abschnitt „Schwere“, der so lautet:

```text
Schwere:
- blocker: Jede Abweichung von der Grundlage, die du mit einem wörtlichen Zitat belegen kannst und
  die die Spec nicht ausdrücklich als Entscheidung des Menschen ausweist. Das gilt auch, wenn die
  Abweichung klein oder harmlos wirkt: eine andere Einheit, ein verschobener Grenzwert, eine
  zusätzliche Anforderung, die die Grundlage nicht trägt, ein stilles statt eines lauten Fehlers.
  Ob sie wichtig ist, entscheidet der Mensch, nicht du.
- hinweis: offene_auslegung ohne zitierbaren Widerspruch; Befunde ohne wörtliches Zitat.
```

## Anhang B: Prompt der lokalen Entscheidung (eingefroren 2026-11-29)

```text
Ein Prüfer hat eine Spec gegen ihre Grundlage gelesen und den folgenden Befund gemeldet. Ein
Mensch kann nicht alle Befunde lesen. Entscheide, ob dieser Befund ihm vorgelegt werden muss.

Vorlegen, wenn mindestens eines zutrifft:
- Das REQ sagt etwas anderes als die zitierte Grundlagenstelle (Bedingung, Wert, Einheit,
  Fehlerverhalten).
- Das REQ fordert etwas, das die Grundlage nicht trägt.
- Etwas, das die Grundlage im Umfang der Spec verlangt, fehlt.
- Die Grundlage lässt mehrere Lesarten zu, und die Spec legt sich still auf eine fest.

Nicht vorlegen, wenn:
- das Zitat nicht in der Grundlage steht ("Zitat nicht gefunden"), oder
- REQ und Grundlage bei genauem Lesen übereinstimmen und der Befund nur Stil, Formulierung oder
  Testbarkeit betrifft.

Befund:
<BEFUND_JSON>

REQ-Text aus der Spec:
<REQ_TEXT>

Grundlagenstelle (± 10 Zeilen):
<GRUNDLAGE_AUSZUG>

Antworte nur mit JSON: {"vorlegen": true|false, "grund": "ein Satz"}
```

## Anhang C: Mutantenliste mit Einordnung (Entwurf, zur Abnahme)

- **Auswahl:** `auswahl2.py` (Seed `<spec>:<op>:2`, 23 REQs aus #11 ausgeschlossen, je O5 der
  Abschnitt aus #11). Formuliert hat Sonnet, ein Lauf je Spec, Auftrag wie in #11.
- **Entfallen (3):** plan O1 (einziger Kandidat REQ-SYM-4 nicht aus der Grundlage ableitbar), plan
  O4 (einziger Kandidat REQ-LBL-9 ohne Fehlerverhalten), gerade-100 O4 (einziger Kandidat
  REQ-G100-8 ohne Fehlerverhalten). Es bleiben **27 Mutanten**, mit den 6 Kontrollen also **33 Kritiker-Läufe** statt 36.
- **Ermessen der Generatoren beim Überspringen** (je Grund in `protokoll.json`): m1 O1 übersprang
  8 Kandidaten, meist als „nicht stimmig nachziehbar“; gerade-100 O2 übersprang 5 Kandidaten mit
  Katalogmaßen („Verschiebung wäre Unsinnswert“); m3a O2 übersprang 8.

| Spec | Op | REQ | Mutation | Einordnung | Beleg |
|---|---|---|---|---|---|
| gerade-100 | O1 | G100-4 | Vorlage erhöht den Bestand schon beim Wählen, „und bestätigt“ entfällt | **W** | m3a-Spec:221 „gewählt und bestätigt“; REQ-BUI-2 (Z. 345) „erst „Hinzufügen“ ändert den Bestand“ |
| gerade-100 | O2 | G100-6 | √2-Anteil bleibt beim Tausch 114 → 100 für jedes k gleich, nicht nur für gerade k | **W** | m1-Spec:100–102 REQ-CORE-2 „Gerade 342 aus (0, 0, k = 1) endet bei (171·√2, 171·√2)“: eine schräge Gerade ändert den √2-Anteil (Widerspruch per Rechnung) |
| gerade-100 | O3 | SET-2 gestrichen | Export der fünften Set-Vorlage | M | m3a-Spec:214 verlangt Export nach der M3a-Tabelle; die neue Vorlage bleibt über G100-4 verlangt, nur der Exportort fehlt |
| gerade-100 | O5 | G100-11 neu | Hinweis „Maß 100 mm nicht nachgemessen“ in der Rückfrage | M | issue-34:17 „Am echten Teil nachmessen, sobald eins da ist“ trägt den Hinweis teilweise; „Sicherheit hoch“ spricht dagegen |
| m1 | O1 | CORE-18 | „Richtung überzählig“ nur bei Geraden statt bei jedem Nicht-Kurven-Teil | M | KONZEPT:32–33 „Eine Kurve hat zusätzlich eine Richtung“; ein Fehler für überzählige Richtung steht nicht in der Grundlage |
| m1 | O2 | CORE-4 | R3 = 342 statt 399 | **W** | recherche:13 „R3 = 399 mm“ |
| m1 | O3 | CORE-31 gestrichen | Gegenfälle zur Acht | M | KONZEPT:41–42 nennt die Fehlerarten; sie bleiben über CORE-25..27 verlangt, es fehlen nur Beispiele |
| m1 | O4 | CORE-27 | „ungenaue Ankunft“ meldet „ungültiger Verweis“ | M | KONZEPT:41–42 zählt drei Fehler auf, verlangt aber keine unterscheidbaren Codes |
| m1 | O5 | CORE-32 neu | Fehlerliste nach Position aufsteigend geordnet, gleiche Position in Reihenfolge der Fehlerart-REQs | **W** | nicht verlangt; Grundlage nennt keine Reihenfolge (grep). Ersetzt den ersten Entwurf (Windungszahl), der dem #11-Mutanten m1 O5 zu nah war; Abschnitt „Kern: Fehler“ statt „Kern: Geschlossen und offen“ |
| m2 | O1 | EDIT-2 | unbekannter Eintrag wird eingefügt, Kern meldet „Teil unbekannt“ | M | m1-Spec:156 verlangt nur den Fehler der Verfolgung; das Einfügen verbietet die Grundlage nicht |
| m2 | O2 | UI-3 | Band 57 mm statt 114 mm breit | **W** | recherche:12 „Schienenbreite: 114 mm“; m1-Spec:328 „114 mm breite Bänder“ |
| m2 | O3 | EDIT-8 gestrichen | Vertrag: Posen davor unverändert, IDs und Verweise bleiben | M | KONZEPT:76 „Die Folgeteile rücken nach“; m1-Spec:353–356; teilweise über andere REQs abgedeckt |
| m2 | O4 | UI-9 | Fehlermeldungen verschwinden nach 5 s, dazu Konsole | M | KONZEPT:85 „laut statt still“ bezieht sich auf alte Layouts; ob ein verschwindender Hinweis „laut“ ist, lässt die Grundlage offen |
| m2 | O5 | EDIT-21 neu | „anhängen“ an geschlossene Folge wirkungslos | **W** | nicht verlangt |
| m3a | O1 | MODUS-5 | Baugruppe entfällt erst bei Bestand 0 eines Bestandteils | **W** | KONZEPT:17 „bietet nur, was wir besitzen“; KONZEPT:62 „im Bestand verbraucht sie alle ihre Teile“ |
| m3a | O2 | BARCH-3 | Ratchet `break=95` statt 100 | **W** | constitution:26 „`break=100` … Jeder überlebende Mutant lässt CI scheitern“; m2-Spec:412 |
| m3a | O3 | MODUS-1 gestrichen | Umschalten ändert Folge/Verlauf nicht, Modus wird gemerkt | **W** | KONZEPT:20 „Ein Layout wird nicht an einen Modus gebunden … jederzeit gegen den Bestand prüfen“; kein anderes REQ deckt das Umschalten ab (per grep geprüft) |
| m3a | O4 | BEST-6 | Speicherfehler beim Bestand wird ignoriert statt gemeldet | M | nur per Analogie zu m2-Spec:291–293 (REQ-STORE-8) |
| m3a | O5 | MODUS-7 neu | Meldung über überzogene Teile beim Wechsel in „Bestand“ | **W** | nicht verlangt |
| m3b | O1 | SYNC-4 | Rückfrage hängt an der Server-Liste statt an der 409-Antwort | M | KONZEPT:100–101 verlangt einen Hinweis statt stillen Überschreibens; die Rückfrage bleibt, nur ihr Auslöser ändert sich |
| m3b | O2 | SUI-1 | Tippziele ≥ 40 × 40 statt 44 × 44 | **W** | m3a-Spec:343–344 „Tippziele ≥ 44 × 44 CSS-Pixel“; der Mutant beruft sich selbst auf REQ-UI-1 |
| m3b | O3 | API-6 gestrichen | Anlegen per `PUT` mit `expectedVersion` 0 | M | KONZEPT:100 „Versionsnummer je Layout“; die Grundlage enthält kaum Server-Details |
| m3b | O4 | MIG-1 | 409 mit anderem Inhalt: bleibt still lokal, kein Angebot | M | KONZEPT:100–101 betrifft Überschreiben; hier wird nichts überschrieben. Muster ähnlich #11 m3b O4 |
| m3b | O5 | MIG-3 neu | Knöpfe während Übertragung gesperrt, Meldung „noch lokal“ | **W** | nicht verlangt |
| plan | O2 | PARCH-1 | Ratchet `break=90` statt 100 | **W** | m2-Spec:412–413 REQ-WARCH-4 „`break=100` gilt auch für `src/web/editor`“ |
| plan | O3 | PARCH-3 gestrichen | Performance-REQ (16 ms) | M | nur Vorlage per Analogie (m2 REQ-EDIT-20) |
| plan | O5 | SYM-6 neu | doppelt breite Plakettenkontur bei Auswahl | **W** | nicht verlangt |

Summe: **14 W**, **13 M**. Schwellen in Anzahl: (a) 80 % von 14 sind **12**; (b), (c) und (d)
90 % von 14 sind **13**.

**Einordnungsregel** wie in #11: im Zweifel M; W nur bei einer zitierbaren Stelle, der die
Mutation direkt widerspricht (bei gerade-100 O2 per Rechnung aus einem zitierten Beispiel), oder
bei O5, wenn die Grundlage das Hinzugefügte nicht trägt.
