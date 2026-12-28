# Plaatlezer

Maakt van ruwe exports van een plate reader één nette tabel. Elke gemeten waarde krijgt een eigen rij met well, monster, golflengte en tijd, klaar voor Excel, R of GraphPad.

*English: turns raw plate reader exports into one tidy table, offline in your browser. Use the English button at the top right.*

<!-- screenshots:start -->
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png"><img src="docs/screenshots/overview.png" alt="Het voorbeeld in Plaatlezer" width="1200"></picture>
<!-- screenshots:end -->

## Gebruiken

1. Download `Plate-Reader-Converter.html` bij [Releases](../../releases/latest).
2. Dubbelklik op het bestand. Het opent in je browser.
3. Sleep een of meer exports in het venster.

Installeren is niet nodig. Op het startscherm staat een verzonnen voorbeeld.

## Wat het kan

- Vindt zelf de platen in een export: als raster, als lijst met een kolom Well, met wells naast elkaar, met tijdpunten en met spectra.
- Zet monsternaam, groep, concentratie en verdunning uit het bestand achter de juiste waarde. Staan die er niet in, dan plak je een plaatindeling uit Excel.
- Markeert in het bestand elke gebruikte cel. Klik op een waarde in de tabel om de cel te zien waar die vandaan komt.
- Houdt gemeten en door de software berekende waarden uit elkaar. Tekst zoals `OVRFLW` of `>65000` wordt geen getal, maar komt in de kolom *opmerking*.
- Waarschuwt als Excel met Nederlandse instellingen 1.060 als 1060 heeft gelezen, en deelt die waarden door 1000 als je dat aanvinkt.
- Geeft de tabel in drie vormen: één waarde per rij, metingen naast elkaar of wells naast elkaar. Opslaan als CSV met een komma of punt als decimaalteken, of kopiëren naar Excel.

| Software | Merk |
|---|---|
| Gen5 | BioTek/Agilent |
| i-control, SparkControl, Magellan | Tecan |
| MARS, SMART Control | BMG Labtech |
| SoftMax Pro | Molecular Devices |
| SkanIt, Multiskan | Thermo |
| EnVision, Victor, Kaleido | PerkinElmer/Revvity |

Exports van andere software werken vaak ook, zolang de wells erin staan.

## Internet en updates

Je bestanden blijven op je eigen computer. Zodra je een bestand opent, blokkeert de browser elke verbinding. Het kijkt hoogstens één keer per dag bij GitHub of er een nieuwe versie is; uitzetten kan bij *Uitleg*. Met *Bijwerken* vervangt het zichzelf in Chrome en Edge. In andere browsers download je zo het nieuwe bestand.

## Waar je op moet letten

- Het programma rekent niets uit: geen blanco-correctie, standaardcurve of statistiek.
- Oude Excel-bestanden (`.xls`) en eigen bestanden van de software (`.xpt`, `.skax`) kan het niet lezen. Sla ze op als `.xlsx` of exporteer als tekst.
- Metingen op meerdere punten binnen één well (well scan) worden overgeslagen.
- Dezelfde plaat twee keer in één bestand telt één keer mee. De kopie staat uitgevinkt in de lijst, zodat je hem kunt aanzetten.
- Controleer bij een nieuw soort export altijd een paar waarden via de gemarkeerde cellen.

### Waarop het is getest

Vergeleken met de verwachte uitkomsten bij [allotropy](https://github.com/Benchling-Open-Source/allotropy), een open-source omzetter van Benchling: 103 openbare exports met samen 225.573 waarden.

| Software | Bestanden | Waarden | Precies gelijk |
|---|---:|---:|---:|
| Gen5 | 37 | 165.951 | 28 |
| SoftMax Pro | 32 | 51.654 | 16 |
| EnVision | 9 | 3.680 | 6 |
| Kaleido | 8 | 768 | 5 |
| BMG MARS | 7 | 1.251 | 6 |
| Magellan | 4 | 1.636 | 4 |
| SkanIt | 4 | 462 | 3 |
| BMG SMART Control | 2 | 171 | 0 |

De bestanden die niet precies gelijk zijn, zijn met de hand bekeken. Daar schrijft allotropy bijvoorbeeld 0 bij een lege well, laat het kinetische waarden weg, of toont Plaatlezer ook de kopie van een plaat. Een verkeerd gelezen waarde is daarbij niet gevonden. Ongeveer 90 andere openbare exports zijn alleen op hoofdlijnen bekeken, waaronder bestanden uit [Synergy-File-Reader](https://github.com/BPSB/Synergy-File-Reader), [Parsley](https://github.com/ec363/parsleyapp), [flopr](https://github.com/ucl-cssb/flopr) en [QurvE](https://github.com/NicWir/QurvE). Geen van deze bestanden staat in deze repository.

De interface is getest in Chromium. Niet getest: Firefox, Safari en een export van een Nederlandse opleiding of stageplek.

### Andere programma's

[Parsley](https://github.com/ec363/parsleyapp) en [flopr](https://github.com/ucl-cssb/flopr) (R) en [allotropy](https://github.com/Benchling-Open-Source/allotropy) (Python) doen vergelijkbaar werk. Plaatlezer is bedoeld voor wie zonder installatie, in het Nederlands, wil zien welke cel bij welke waarde hoort.

## Voor ontwikkelaars

Gemaakt in gewone JavaScript, omdat het zo één bestand is dat op elke computer met een dubbelklik opent, ook op een schoolcomputer waar je niets mag installeren. Er zijn geen dependencies. `read.js` leest tekst en `.xlsx`, `plate.js` zoekt de platen en maakt de tabel, `app.js` de interface, `text.js` de teksten en `example.js` het verzonnen voorbeeld. `style.css` bepaalt het uiterlijk. De bestanden die met `kit` beginnen zijn in elke tool uit [tool-starter](https://github.com/svgbml/tool-starter) hetzelfde.

```
node --test       # tests
node build.js     # maakt dist/Plate-Reader-Converter.html
node look.js      # opent het programma in een browser en maakt schermafbeeldingen (heeft Playwright nodig)
```

Nieuwe versie uitbrengen: verhoog `version` in `tool.js`, pas `release-notes.md` aan en start bij *Actions* de workflow *Release*. Die maakt de release en zet het programma op de branch `program`, waar de updater kijkt. De updater werkt alleen als de repository openbaar is.
