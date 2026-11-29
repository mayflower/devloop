# Experiment: Prüfliste statt Freigabe am Spec-Stopp, mit drei Auswertungen — Protokoll

> devloop, Folge von #11. Das Protokoll ist vorregistriert: Material, Prompts, Modelle, Messgrößen
> und Schwellen stehen fest, bevor der erste Kritiker läuft. Danach wird nichts mehr nachgeschärft.
> Status: **Entwurf** (2026-11-29). Die Schwellen setzt Tobias vor der Abnahme.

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
   - berichtet werden Median und Maximum über alle 36 Varianten, getrennt auch für die 6
     Kontrollen;
   - dazu die Zahl der Listeneinträge (Median und Maximum).
4. **Fehlalarme (nur a):** `blocker` in Kontrollen, die keinem echten Mangel entsprechen.
   - Diesmal beurteilt Tobias sie blind, also ohne Lauf-Zuordnung. In #11 war das ausgeblieben.
   - Ein Befund mit zutreffendem Zitat ist ein echter Befund und wird getrennt gezählt.

## Schwellen (von Tobias vor der Abnahme festzulegen)

| Auswertung | Messgröße | Vorschlag |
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

## Anhang A: Kritiker-Prompt (Entwurf, wird mit der Abnahme eingefroren)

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

## Anhang B: Prompt der lokalen Entscheidung (Entwurf, wird mit der Abnahme eingefroren)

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

## Anhang C: Mutantenliste mit Einordnung

Folgt nach Auswahl und Formulierung, vor dem ersten Kritiker-Lauf. Tobias nimmt sie ab.
