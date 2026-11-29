# Experiment: Spec-Kritiker je Abschnitt in beide Richtungen (Variante e) — Protokoll

> devloop, Issue #43. Folge von #11 und `docs/2026-11-29-spec-kritiker-liste-protokoll.md`.
> Das Protokoll ist vorregistriert: Material, Zerlegung, Prompts, Messgrößen und Schwellen stehen
> fest, bevor der erste Kritiker läuft. Danach wird nichts mehr nachgeschärft.
> Status: **Schwellen und Prompts abgenommen** (2026-11-30). Ausstehend: Abnahme der Mutantenliste (Anhang D).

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

## Anhang D: Mutantenliste mit Einordnung

Folgt nach Auswahl und Formulierung, vor dem ersten Kritiker-Lauf.
