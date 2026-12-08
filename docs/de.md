# Orizo Avignon

## Überblick

Diese Integration bringt das **Orizo-Netz** in Gladys: Tram und Busse des Grand Avignon. Sie liefert die **nächsten Abfahrten, in Echtzeit korrigiert, mit ihrer Verspätung**, an den Haltestellen deiner Wahl (drei im Formular, bis zu 10 weitere per Schaltfläche), gefiltert nach Linie und Richtung. Jede Haltestelle wird zu einem Gerät, das du auf einem Dashboard anzeigen und in Szenen nutzen kannst.

Die Daten stammen aus den **offiziellen Open Data von Orizo** (veröffentlicht vom Grand Avignon) unter der Licence Ouverte 2.0 (Etalab): kein Konto und kein Schlüssel anzulegen. Der **Fahrplan** (GTFS) wird einmal am Tag geprüft, nur bei einer neu veröffentlichten Datei erneut heruntergeladen und von der Integration gespeichert. Die **Echtzeit** (GTFS-RT) des ganzen Netzes wird in **einer einzigen Anfrage für alle verfolgten Haltestellen** gelesen, standardmäßig jede Minute (alle 10 Minuten, wenn keine Haltestelle in der nächsten halben Stunde etwas ankündigt, nachts).

Orizo liefert die **geschätzte Zeit seiner Fahrten für etwa die nächste Stunde**: eine geschätzte Uhrzeit mit einer Verspätung für die Haltestellen, die das Fahrzeug schon erreicht hat; die weiteren Haltestellen kommen zu ihrer Fahrplanzeit ohne Verspätung, und die Integration überträgt die letzte bekannte Verspätung auf sie. Eine noch nicht begonnene Fahrt behält ihren **Fahrplan**, markiert mit „(Fahrplan)“. **Ausfallende Fahrten** und **nicht bediente Haltestellen** werden angezeigt, wenn Orizo sie sendet; eine bereits durchgefahrene Tram oder ein bereits durchgefahrener Bus wird nicht mehr angekündigt, auch wenn sie zu früh waren.

Orizo veröffentlicht **keine Verkehrsmeldungen** in seinen Open Data: Die Integration zeigt daher keine an. Die Störungsmeldungen bleiben auf [orizo.fr](https://www.orizo.fr/).

Dies ist eine **Cloud**-Integration: Sie kontaktiert nur `data.gouv.fr` und `api.maas-fr.cityway.fr` (Fahrplan und Echtzeit). Nichts anderes verlässt dein Netzwerk.

## Voraussetzungen

- Gladys Assistant 5.3.0 oder neuer.
- Sonst nichts: Die Open Data von Orizo brauchen kein Konto.

## Konfiguration

| Feld                | Was eintragen                                                                                                                |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Haltestelle 1, 2, 3 | Der Name der Haltestelle, wie er dort steht („Gare Centre“, „Porte de l'Oulle“), oder die Kennung eines Bahnsteigs („1932“). |
| Linie               | Nur diese Linie: „T1“, „C2“, „4“, „CZI“, „BAL“. Leer: alle Linien der Haltestelle.                                           |
| Richtung            | Nur die Ziele mit diesen Wörtern: „St Roch“, „Hôpital \| Buld'Air“. Leer: beide Richtungen.                                  |
| Lesen der Echtzeit  | Alle 30 Sekunden, jede Minute, alle 2 Minuten oder alle 5 Minuten.                                                           |
| Sprache der Texte   | Namen der Geräte, Zusammenfassungen und Ausgaben der Szenen. Haltestellennamen und Ziele bleiben auf Französisch.            |

Eine Haltestelle fasst die Bahnsteige eines Namens im Umkreis von 500 m zusammen: „Gare Centre“ liefert Tram und Busse beider Richtungen. Derselbe Name an mehreren Orten ergibt mehrere Haltestellen („Centre“ gibt es in mehreren Dörfern): Ihre Linien unterscheiden sie. Die Schaltfläche **Haltestelle suchen** liefert die Haltestellen mit einigen Wörtern, mit den Kennungen ihrer Bahnsteige und ihren Linien („Gare Centre [1932, 1933, 9017, 9018] → T1, C2, 4, 9, 11, CZR“). Einige Wörter reichen, wenn nur eine Haltestelle sie enthält. **Verbindung testen** fragt den Fahrplan erneut ab und liest jede Haltestelle sofort.

Eine Linie wird wie am Fahrzeug geschrieben: „T1“ (oder einfach „tram“), „C2“ und „C3“ (die Chron’hop), „4“ bis „30“, „BAL“ (die Baladine), „CZI“ und „CZR“ (die Cityzen-Shuttles), „P1“, „NM“, die Schullinien („A2“, „E1“, „S1“…). Die Linie 4 steht im Fahrplan als „04“: „4“, „04“ und „ligne 4“ finden sie alle. Orizo veröffentlicht keine Linie auf Bestellung in seinen Open Data.

Mehr Haltestellen als die drei des Formulars (Zuhause, Arbeit, Schule…): **Haltestelle hinzufügen** nimmt dieselben drei Felder — Haltestelle, Linie, Richtung — und verfolgt bis zu 10 weitere Haltestellen. **Haltestellen auflisten** zeigt alle verfolgten Haltestellen nummeriert; **Haltestelle entfernen** nimmt diese Nummer (oder den Namen). Die hinzugefügten Haltestellen werden in der Konfiguration von Gladys gespeichert, also auch in seinen Sicherungen.

## Verwendung

### Geräte

Lege im Tab **Entdecken** die gewünschten Geräte an: **Orizo \<Haltestelle\>**, etwa „Orizo Gare Centre (T1 → St Roch)“, mit der nächsten Abfahrt als Text („T1 → St Roch · 3 Min. (+1 Min. Verspätung)“), der Wartezeit der nächsten und der folgenden Abfahrt (Minuten) und der Verspätung der nächsten (Minuten, nur veröffentlicht, wenn sie in Echtzeit verfolgt wird).

Nachts, ohne Abfahrt in den nächsten drei Stunden, liefert das Gerät die erste Abfahrt des Morgens.

### Dashboard-Widget

![Das Widget der Orizo-Abfahrten an Gare Centre (generierte Illustration, kein Screenshot)](https://raw.githubusercontent.com/William-De71/gladys-orizo-avignon/main/docs/assets/widgets.de.png)

**Abfahrten in Avignon**: die nächsten Abfahrten einer Haltestelle, kompakt. Eine Zeile pro Linie und Ziel, mit den nächsten zwei Abfahrten, jede mit ihrer Einheit („2 Min. · 17 Min.“; die Uhrzeit ab einer Stunde Wartezeit: „23:55 · 00:05“). Eine Abfahrt eines anderen Tages nennt ihren Tag („morgen 05:59“) und wird dann allein angezeigt. Innerhalb der Stunde ausfallende Fahrten und nicht bediente Haltestellen werden angezeigt („7 Min. · entfällt 18:58 · 22 Min.“) und färben die Zeile orange, wie eine Verspätung ab 5 Minuten. Ist eine Zeile zu lang, fällt zuerst die übernächste Abfahrt weg, dann die Ausfälle: Die nächste Abfahrt bleibt immer. Die Einstellung **Angezeigte Fahrten** legt die Zahl der Zeilen fest. Wähle eine verfolgte Haltestelle oder gib in den Widget-Einstellungen eine beliebige Haltestelle (und eine Linie) ein. Mit **Mehrere Haltestellen** zeigt ein Widget mehrere Haltestellen-Geräte: Die einer Haltestelle werden unter ihrem Namen zusammengefasst; bei verschiedenen Haltestellen beginnt jede mit einer Zeile mit ihrem Namen.

### Szenen

Auslöser, einmal pro Änderung (die erste Lesung dient nur als Ausgangswert):

- **Orizo: Abfahrt bald**: Eine Abfahrt einer verfolgten Haltestelle fährt in 2, 3, 5, 10, 15 oder 20 Minuten ab, gerechnet nach ihrer Echtzeit-Schätzung.
- **Orizo: Abfahrt entfällt**: Eine Fahrt der nächsten Stunde an einer verfolgten Haltestelle entfällt oder bedient die Haltestelle nicht (Umleitung).

Jeder liefert einen fertigen Satz, `{{triggerEvent.data.summary}}`, und seine Werte (Linie, Ziel, Uhrzeit, Verspätung…). Die Aktion **Orizo: nächste Abfahrten** liefert dieselbe Art von Werten, für eine Nachricht oder eine Bedingung.

Beispiele:

- Wenn die T1 Richtung St Roch in 10 Minuten an Gare Centre abfährt → die Flurlampe grün schalten.
- Wenn eine Abfahrt deiner Haltestelle entfällt → die Zusammenfassung vor dem Losgehen aufs Handy schicken.
- Jeden Werktag um 7:30 → die nächsten Abfahrten deiner Haltestelle lesen und vom Küchenlautsprecher ansagen lassen.

### Transport

Nur Cloud: Die Daten kommen aus dem Internet. Der Fahrplan einmal am Tag, die Echtzeit des ganzen Netzes in einer Anfrage.

## Fehlerbehebung

- **„Unbekannt oder mehrdeutig“**: Nutze **Haltestelle suchen** und kopiere den genauen Namen oder eine Bahnsteigkennung; für eine Linie ihren Namen wie am Fahrzeug („T1“, „C2“, „4“, „CZI“).
- **„(Fahrplan)“ nach einer Abfahrt**: Die Fahrt wird noch nicht in Echtzeit verfolgt (Orizo sendet etwa die nächste Stunde, und eine noch nicht begonnene Fahrt behält ihren Fahrplan); die Uhrzeit ist die des Fahrplans.
- **Keine Abfahrt in der eingegebenen Richtung**: Die Ziele sind die letzten Haltestellen der Fahrten („St Roch“, „St Chamand“, „Hôpital“, „Buld'Air“, „P+R Agroparc“, „Avignon TGV“); leere die Richtung, um alle zu sehen.
- **Keine Verkehrsmeldungen**: Orizo veröffentlicht keine in seinen Open Data; siehe orizo.fr.
- **„Die Open Data von Orizo antworten nicht“**: Die Integration versucht es bei jeder Lesung erneut; bis dahin kommen die Abfahrten aus dem gespeicherten Fahrplan.
- **Ein Problem melden**: Drücke **Diagnose** und kopiere die Zeilen, die mit „Orizo diagnostic“ beginnen, aus dem Tab Protokolle in ein GitHub-Issue oder eine Antwort im Forum, mit den Versionen von Gladys und der Integration.
