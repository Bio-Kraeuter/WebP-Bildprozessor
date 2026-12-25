# RW PhotoCollage Creative Studio

Photoshop-UXP-Erweiterung für Windows und Photoshop 2027. Das Projekt enthält eine deutsche Oberfläche zum Auswählen, Sortieren und Anordnen von Fotos, zum Festlegen eines Bild- oder Farbhintergrunds sowie von Dokumentgröße und Exportformat.

## Funktionen

- Mehrere Bilder auswählen und später ergänzen
- Import von JPG, PNG, WebP, BMP und GIF; TIFF bitte vor dem Import als JPG oder PNG speichern
- Bilddateien werden über Photoshop UXP eingelesen und als UXP-`Blob` für die Vorschau dekodiert
- Reihenfolge per Ziehen und Ablegen oder mit den Pfeiltasten ändern
- Bilder entfernen
- Collage-Vorschau mit Spalten, Abständen, Rand und abgerundeten Ecken
- Hintergrundfarbe oder Hintergrundbild festlegen
- Breite, Höhe und Auflösung des Dokuments einstellen
- Collage in Photoshop mit je einer Ebene pro Foto und einer separaten Hintergrundebene erstellen
- Export-Auswahl für JPEG, PNG, WebP, TIFF, PSD und PDF
- Einstellbarer Dateiname, DPI-Anzeige und Bildqualität

Der PSD-Export enthält die Fotoebenen einzeln und einen separaten, zusammengesetzten Hintergrund. Die Fotos werden an ihren Collage-Plätzen zugeschnitten und mit transparentem Rand auf der jeweiligen Ebene gespeichert.
Für eine zuverlässige Verarbeitung ist die maximale Dokumentgröße beim Erstellen auf 40 Megapixel begrenzt. Dokumentbreite und -höhe werden in Pixeln festgelegt; die dpi-Auflösung kann nach dem Erstellen in Photoshop angepasst werden.

## In Photoshop laden

1. Installiere **UXP Developer Tool** von Adobe und starte es.
2. Wähle **Add Plugin** und öffne diese Projektmappe, indem du die Datei `manifest.json` auswählst.
3. Wähle **Load**. In Photoshop findest du das Bedienfeld unter **Plugins > RW PhotoCollage**. Nach einer Codeänderung zuerst **Unload** und dann erneut **Load** wählen. Vergewissere dich, dass du die `manifest.json` aus dem zuletzt entpackten Versionsordner geladen hast.

## CCX-Paket erstellen

1. Lade das Projekt im **UXP Developer Tool** über `manifest.json`.
2. Wähle beim Plugin **Package** und gib einen Speicherort an.
3. Das Tool erstellt dort das `.ccx`-Installationspaket. Öffne die Datei anschließend mit dem Creative-Cloud-Installationsdialog.

## Testen

1. Im UXP Developer Tool **Add Plugin** wählen und die Projektdatei `manifest.json` öffnen.
2. **Load** drücken (bei bereits geladenem Plugin zuerst **Unload**, danach erneut **Load**), anschließend in Photoshop **Plugins > RW PhotoCollage** öffnen.
3. Mit zwei oder drei Fotos testen: Reihenfolge ändern, **Collage mit Fotoebenen erstellen** klicken und im Ebenen-Bedienfeld prüfen, ob jedes Foto eine eigene Ebene hat.
4. Für eine PSD-Datei im Bereich **Export** das Format **Photoshop (PSD)** auswählen und exportieren.

Das UXP Developer Tool und Photoshop müssen auf dem Windows-Rechner installiert sein, auf dem getestet wird. Dieses Projekt wurde hier nicht in Photoshop ausgeführt.
