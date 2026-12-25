# Collage Studio

Photoshop-UXP-Plugin für Fotocollagen mit Layouts, Hintergründen, Rahmen, Text und Export. Diese Fassung basiert auf Collage Studio 2.0.2 und enthält lokale Korrekturen an Farbbefehlen, Rahmenfüllung, Dokumentgrößenlimit und Exportfehlerbehandlung.

## Funktionen

- Mehrere Bilder auswählen, hinzufügen, austauschen, sortieren und entfernen
- Bilder in der Vorschau auswählen, verschieben und mit Umschalttaste drehen
- Ausgewähltes Bild in der Vorschau mit goldenem Rahmen und Bildnummer markieren
- Photoshop-Synchronisation: Ebenenauswahl in beide Richtungen und Verschieben von Ebenen übernehmen
- Individuelle Bildrahmengröße, Drehung, Position und Ebenenreihenfolge
- Layouts: Auto gleiche Höhe/Breite, Mosaik flexible Reihen, horizontale und vertikale feste Zellen, Raster, ausgewogene Reihen, Hero links, Magazin oben, Kontaktbogen und Verstreut
- Layout-Menü als zweispaltiges Button-Raster im Design der Screenshot-Vorlage
- Automatische Erkennung von Quer- und Hochformat sowie seitenverhältnisabhängige Rasterspalten (`0 = automatisch`)
- Einfarbiger, gestreifter, karierter oder bildbasierter Hintergrund
- Bildrahmen und Polaroid-Stil mit Rahmenfarbe und Schlagschatten
- Text mit Größe, Farbe und Position
- Rückgängig und Wiederholen
- Bearbeitbare Photoshop-Vorschau als Dokument mit einzelnen Fotoebenen
- Export als JPEG, PNG, TIFF, WebP und PSD

Erstellte und exportierte Dokumente sind auf maximal 40 Megapixel begrenzt. Die Vorschau wird auf höchstens 900 Pixel in der längsten Seite skaliert. Das Bedienfeld hat eine bevorzugte Breite von 640 Pixel.

Die Photoshop-Synchronisation überträgt die Ebenenauswahl in beide Richtungen und Verschiebeänderungen in das Plugin. Direkte Drehungen oder Skalierungen in Photoshop werden derzeit nicht zurückgeschrieben; dafür stehen die Bedienelemente im Panel zur Verfügung.

## In Photoshop laden

1. Installiere das **UXP Developer Tool** von Adobe und starte es.
2. Wähle **Add Plugin** und öffne `manifest.json` aus diesem Projekt.
3. Wähle **Load**. Das Bedienfeld erscheint unter **Plugins > Collage Studio**.
4. Nach Codeänderungen zuerst **Unload** und danach erneut **Load** wählen.

## Testen

1. Mit zwei oder drei Bildern auf „Vorschau in Photoshop bearbeiten“ klicken und die Ebenen im geöffneten Dokument prüfen.
2. Alle Layouts mit Quer- und Hochformatbildern testen, insbesondere Mosaik, Hero, Magazin und Kontaktbogen.
3. Rahmenfarbe, Hintergrundbild, Text und Bilddrehung testen.
4. Jeden Exportbereich testen, insbesondere TIFF und WebP, da diese über Photoshop-Befehle gespeichert werden.
5. Große Dokumentmaße testen, um das 40-Megapixel-Limit zu prüfen.

Die statische JavaScript-Syntaxprüfung kann mit `node --check main.js` ausgeführt werden. Ein Test in Photoshop wurde in dieser Entwicklungsumgebung nicht durchgeführt.

## CCX-Paket erstellen

1. Das Plugin im UXP Developer Tool laden und testen.
2. **Unload**, dann **Add Plugin → `manifest.json` → Load** wählen.
3. **Package** wählen und den Speicherort bestätigen.

Das Manifest enthält Plugin- und Panel-Symbole als PNG in 1x- und 2x-Auflösung.
