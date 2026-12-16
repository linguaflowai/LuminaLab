# LuminaLab

**LuminaLab** ist eine lokale, datenschutzfreundliche Medien- und Projektverwaltungs-App für **Android** (und iOS-kompatibel) auf Basis von **Expo / React Native**, **SQLite** und **React Native Skia**.

Alle Fotos, Videos, Bewertungen, Farb-Tags, Schlagwörter, Beschreibungen, Bildbearbeitungen und API-Schlüssel bleiben **ausschließlich lokal auf dem Endgerät**. LuminaLab betreibt keine eigenen Server, legt keine Nutzerkonten an und verwendet keinerlei Tracking- oder Werbe-SDKs.

---

## Inhaltsverzeichnis

1. [Funktionsumfang im Überblick](#1-funktionsumfang-im-überblick)
2. [Datenschutz & Sicherheit](#2-datenschutz--sicherheit)
3. [KI-Bildanalyse (BYOK – Bring Your Own Key)](#3-ki-bildanalyse-byok--bring-your-own-key)
4. [Projektstruktur & Architektur](#4-projektstruktur--architektur)
5. [Natives Android-Modul (`luminalab-video`)](#5-natives-android-modul-luminalab-video)
6. [Lokale Entwicklung & Voraussetzungen](#6-lokale-entwicklung--voraussetzungen)
7. [Android-APK-Build über GitHub Actions](#7-android-apk-build-über-github-actions)
8. [Automatische Open-Source-Lizenz-Erfassung](#8-automatische-open-source-lizenz-erfassung)
9. [Rechtliche Hinweise & Lizenz](#9-rechtliche-hinweise--lizenz)

---

## 1. Funktionsumfang im Überblick

### Galerie, Ansichten & Suche
* **Drei Ansichtsmodi:**
  * **Raster-Ansicht (3 Spalten):** Kompakte Übersicht mit Video-Indikator, Sterne-Bewertung und Farb-Tag-Punkten.
  * **Listen-Ansicht:** Kompakte Zeilen mit Vorschaubild, Dateiname, Uhrzeit, Bewertung und Farb-Tags.
  * **Karten-Ansicht:** Große Vorschaukarte mit Dateiname, Uhrzeit, 5-Sterne-Leiste, Farb-Tags, allen Schlagwörtern, Beschreibung und interaktiver **Mini-Karte** bei hinterlegten GPS-Daten.
* **Intelligente Filter:**
  * Medienart: *Alle*, *Fotos*, *Videos*, *Favoriten*, *Tags* (Farb-Tags und Schlagwörter).
  * Dynamische Zusatzfilter: *Jahr* (aus Aufnahme- oder Importdatum) und *Ort* (automatisch über Reverse-Geocoding aufgelöste Ortsnamen).
  * **Geschützter Bereich (*Ausgeblendet*):** Zugriff erst nach biometrischer Authentifizierung (Fingerabdruck, Gesichtserkennung) oder Geräte-PIN/Muster. Beim Wechsel in den Hintergrund sperrt sich der Bereich automatisch wieder.
* **Aufklappbare Live-Suche:**
  * Kompaktes Lupen-Symbol in der Aktionsleiste; filtert live und ohne Groß-/Kleinschreibung über **Dateiname**, **Beschreibung**, **Schlagwörter**, **Farb-Tags** und **Ort**.
  * Der aktive Suchbegriff bleibt beim Öffnen eines Mediums im Betrachter erhalten und wird erst über das Schließen-Symbol (`×`) zurückgesetzt.
* **Mehrfachauswahl:** Langes Drücken auf ein Medium aktiviert den Auswahlmodus zum gebündelten Löschen.

### Import & Kamera-Zentrale
* **Geräte-Galerie (`expo-image-picker`):** Mehrfachauswahl von Fotos und Videos; Dateien werden asynchron und verlustfrei in den privaten App-Ordner kopiert (`Passthrough` für Videos). Originaldateien bleiben unverändert.
* **Direkte Kamera-Aufnahme:** Auswahl zwischen *Foto aufnehmen* und *Video aufnehmen* direkt aus der App heraus inklusive Erfassung der aktuellen GPS-Position (sofern freigegeben).
* **System-Teilen-Empfänger (`ACTION_SEND` / `ACTION_SEND_MULTIPLE`):** Bilder und Videos können aus anderen Apps (z. B. Galerie, Browser, Messenger) direkt über *„Teilen → LuminaLab“* importiert werden.

### Medienbetrachter & Metadaten
* **Vollbild-Zoom (`ZoomImageModal`):** Pinch-to-Zoom und Pan-Gesten für hochauflösende Fotos.
* **Integrierter Video-Player (`VideoPlayerView`):** Direktes Abspielen von Videos im Betrachter.
* **Metadaten & Organisation (aufklappbare Akkordeons):**
  * **Bewertung:** 0 bis 5 Sterne.
  * **Farb-Tags:** 6 Farben (*Rot*, *Orange*, *Gelb*, *Grün*, *Blau*, *Violett*).
  * **Schlagwörter:** Beliebig viele Suchbegriffe hinzufügen oder entfernen.
  * **Beschreibung:** Freitext bis 500 Zeichen (manuell oder per KI generiert).
  * **Details (`MediaInfo`):** Aufnahmedatum, Importdatum, Dateiname, MIME-Typ, Auflösung, Dateigröße, Videodauer, GPS-Koordinaten, Höhe (`GPS ↑`), Blickrichtung (`GPS ⌖`), Kameramodell, Objektiv, Blende, Belichtungszeit, ISO, Brennweite (inkl. 35-mm-Äquivalent), Digitalzoom, Blitz, Farbraum und Software.
* **Interaktive Mini-Karte (`LocationMapCard`):** Zeichnet mit Skia eine Vektor-Standortkarte samt Ortsname und Koordinaten; ein Tipp öffnet über `geo:` direkt die installierte Karten-App (z. B. Google Maps).

### Nicht-destruktives Bildstudio (`React Native Skia`)
* **Tab „Anpassen“:** Live-Bearbeitung von *Helligkeit*, *Kontrast*, *Sättigung*, *Drehung* (90°-Schritte) und *Zuschnitt* (*Original*, *1:1*, *4:3*, *3:4*, *16:9*, *9:16*).
* **Tab „Markieren“:** Zeichenwerkzeuge (*Stift*, *Pfeil*, *Rahmen*) sowie **Zensur-Werkzeug (*Unkenntlich*)** wahlweise als *Verpixeln* oder *Schwärzen*, inkl. Farbauswahl, 3 Linienstärken und *Rückgängig*.
* **Nicht-destruktiv:** Alle Anpassungen und Markierungen werden als JSON-Bearbeitungszustand in SQLite gespeichert; die Originaldatei bleibt unberührt. Optional kann eine fertig gerenderte JPEG-Kopie in die Mediathek exportiert werden.

* ### Videoschnitt (`Media3 Transformer`)
* **Natives Trimmen:** Frame-genauer Start- und Endpunkt-Schnitt sowie optionales Entfernen der Tonspur (*Ton entfernen*). Exportiert ein neues MP4 (`H.264` / `AAC`) in die Mediathek, ohne das Original zu verändern.

### Teilen, Export & Themes
* **Metadaten-Austausch (`JSON`):** Export und Import von Bewertungen, Tags, Beschreibungen und Bearbeitungszuständen als JSON-Datei oder über die Zwischenablage (ohne Mediendateien und ohne API-Schlüssel).
* **Live-Themeneditor:** Anpassung aller 11 Farbwerte per HSL-Schieberegler oder Hex-Eingabe, Eckenradius (`0–32`), Textskalierung (`0,8–1,4`), Vorlagen (*Dunkel*, *Hell*, *AMOLED*) sowie JSON-Export/-Import von Themes.
* **Mehrsprachigkeit (`i18next`):** Vollständige Lokalisierung (inkl. RTL-Unterstützung) mit automatischer Systemerkennung und Sprachauswahl.

---

## 2. Datenschutz & Sicherheit

* **Hardwaregestützte Schlüsselablage (`src/services/secureStorage.ts`):**
  * API-Schlüssel werden ausschließlich über `expo-secure-store` gespeichert (**Android Keystore** mit TEE/StrongBox bzw. **iOS Keychain** mit `WHEN_UNLOCKED_THIS_DEVICE_ONLY`).
  * Schlüssel gelangen niemals in `AsyncStorage`, SQLite, Log-Ausgaben, Screenshots oder JSON-Exporte.
* **Datensparsame EXIF- & Standortverarbeitung:**
  * GPS-Daten werden lokal aus EXIF/MP4-Headern oder über Android `ExifInterface` (`MediaStore.setRequireOriginal`) bzw. den Gerätestandort bei Kamera-Aufnahmen ausgelesen und im lokalen App-Cache gespeichert.
  * Ortsnamen werden ausschließlich über den systemeigenen Android-Geocoder aufgelöst.
* **Rechtstexte & Open-Source-Transparenz:**
  * Verlinkung auf Datenschutzerklärung und Impressum (sprachabhängig Deutsch/Englisch) sowie vollständige, beim Build generierte Open-Source-Lizenzübersicht in den Einstellungen.

---

## 3. KI-Bildanalyse (BYOK – Bring Your Own Key)

LuminaLab unterstützt eine optionale KI-Bildanalyse (`src/services/aiVision.ts`), die aus einem Foto automatisch eine prägnante Beschreibung (1–2 Sätze) sowie 3–6 passende Such-Schlagwörter in der gewählten App-Sprache erzeugt.

* **Unterstützte Anbieter & Modell-Kaskade:**
  1. **Google Gemini (primär):** Nutzt schnelle Flash-Lite-Modelle (`gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`) mit automatischer Selbstheilung über `/v1beta/models`, falls sich Modell-IDs ändern.
  2. **Groq (optionaler Reserve-Anbieter):** Nutzt `meta-llama/llama-4-scout-17b-16e-instruct` als automatischen Fallback, falls kein Gemini-Schlüssel hinterlegt ist oder ein Rate-Limit erreicht wird.
* **Live-Verbindungstest (`AiSettingsScreen`):** Jeder gespeicherte API-Schlüssel kann direkt nach der Eingabe per Knopfdruck (*„Verbindung testen“*) gegen die jeweilige Modell-API geprüft werden.
* **Volle Kontrolle:** Eine Datenübertragung an Gemini oder Groq findet ausschließlich statt, wenn im Betrachter aktiv auf *„Mit KI analysieren“* getippt wird.

---

## 4. Projektstruktur & Architektur

    luminalab/
    ├── .github/workflows/
    │   └── build-android.yml            # GitHub Actions Workflow für APK-Build & Lizenz-Generierung
    ├── assets/                          # App-Icons, Splash-Screen und Logo
    ├── modules/luminalab-video/         # Eigenes natives Expo-Modul (Kotlin / TypeScript)
    │   ├── android/src/main/java/expo/modules/luminalabvideo/
    │   │   └── LuminaLabVideoModule.kt  # Media3-Trim, ExifInterface, LocationManager, Geocoder, Biometrie, Share-Intent
    │   └── index.ts                     # TypeScript-Schnittstelle zum nativen Modul
    ├── scripts/
    │   ├── check-i18n.mjs               # Prüft Vollständigkeit aller Übersetzungsschlüssel
    │   ├── generate-licenses.mjs        # Erfasst alle JS/NPM-Produktionspakete & Lizenztexte
    │   └── generate-native-licenses.mjs # Erfasst alle nativen Android-Gradle-Pakete & POM-Lizenzen
    ├── src/
    │   ├── components/                  # Wiederverwendbare UI-Bausteine (LocationMapCard, ZoomImageModal, LicensesModal, SecretField, ...)
    │   ├── config/                      # App-Metadaten, Farb-Tags, Standard-Themes
    │   ├── db/                          # SQLite-Schema, Migrationen und Repository (projectsRepository.ts)
    │   ├── editor/                      # Nicht-destruktiver Bildeditor-State & Skia-Renderer
    │   ├── gallery/                     # Datums-Sektionen und Formatierungshelfer
    │   ├── i18n/                        # Sprachverwaltung & Lokalisierungsdateien (de.json, en.json, ...)
    │   ├── legal/                       # Open-Source-Lizenz-Definitionen & generierte Lizenzlisten
    │   ├── navigation/                  # Leichtgewichtige Stack-Navigation (NavigationContext)
    │   ├── screens/                     # Hauptbildschirme (GalleryScreen, ViewerScreen, EditorScreen, VideoTrimScreen, SettingsScreen, AiSettingsScreen, ...)
    │   ├── services/                    # Geschäftslogik (aiVision.ts, devicePicker.ts, mediaMetadata.ts, locationIndex.ts, secureStorage.ts, ...)
    │   ├── state/                       # Persistenter Sitzungszustand der Galerie (galleryState.ts)
    │   ├── theme/                       # Theme-Context & Live-Theme-Verwaltung
    │   └── types/                       # Zentrale TypeScript-Typdefinitionen
    ├── app.json                         # Expo-Konfiguration, Android-Berechtigungen & Share-Intent-Filter
    └── package.json                     # Abhängigkeiten und Skripte
    ---

## 5. Natives Android-Modul (`luminalab-video`)

Das lokale Expo-Modul unter `modules/luminalab-video` kapselt sämtliche plattformspezifischen Android-Funktionen ohne Drittanbieter-Tracker:

| Funktion | Android-API | Aufgabe |
|---|---|---|
| `trimVideo` | `androidx.media3.transformer.Transformer` | Schneidet MP4-Videos (`H.264` / `AAC`) und entfernt optional die Audiospur |
| `probeVideo` | `android.media.MediaMetadataRetriever` | Liest Videodauer, gedrehte Auflösung und ISO-6709-GPS-Koordinaten aus |
| `probeImage` | `android.media.ExifInterface` + `MediaStore.setRequireOriginal` | Liest ungestrippte GPS-Koordinaten, Höhe und Blickrichtung aus Fotos |
| `getCurrentLocation` | `android.location.LocationManager` | Liefert die aktuellste bekannte GPS-/Netzwerk-Position bei Kamera-Aufnahmen |
| `reverseGeocode` | `android.location.Geocoder` | Wandelt GPS-Koordinaten lokal in Ortsnamen um |
| `authenticateDevice` | `android.app.KeyguardManager` | Schützt den ausgeblendeten Bereich per Biometrie oder Gerätesperre |
| `consumeSharedMedia` | `Intent.ACTION_SEND` / `ACTION_SEND_MULTIPLE` | Übernimmt geteilte Bilder und Videos aus anderen Apps |

---

## 6. Lokale Entwicklung & Voraussetzungen

### Voraussetzungen
* **Node.js** 22 oder neuer
* **Java Development Kit (JDK)** 17
* **Android SDK** (für lokale Android-Builds)

### Installation & Prüfung

    # Abhängigkeiten installieren
    npm ci

    # Übersetzungsdateien prüfen
    node scripts/check-i18n.mjs

    # TypeScript-Typprüfung ausführen
    npx tsc --noEmit

### Natives Android-Projekt lokal erzeugen

    npx expo prebuild --platform android --no-install
    cd android
    ./gradlew assembleDebug

---

## 7. Android-APK-Build über GitHub Actions

Das Repository enthält den Workflow `.github/workflows/build-android.yml` zum Bauen von Android-APKs direkt auf GitHub:

1. Auf GitHub den Tab **Actions** öffnen.
2. Den Workflow **„APK bauen“** auswählen und auf **Run workflow** klicken.
3. Gewünschte Parameter wählen:
   * **`build_type`:** `release` (Standard) oder `debug`
   * **`architectures`:** z. B. `arm64-v8a` (Standard für moderne Android-Smartphones)
4. Nach Abschluss steht die fertige APK-Datei unter **Artifacts** (`luminalab-release-apk`) zum Download bereit.

---

## 8. Automatische Open-Source-Lizenz-Erfassung

Während des GitHub-Builds werden alle verwendeten Open-Source-Pakete inklusive Lizenztyp, Copyright und Volltext automatisch erfasst:

1. **JavaScript- / NPM-Abhängigkeiten (`scripts/generate-licenses.mjs`):**
   * Durchläuft den vollständigen Produktions-Abhängigkeitsbaum in `node_modules`, liest `LICENSE`-/`NOTICE`-Dateien aus und schreibt `src/legal/generatedLicenses.ts`.
2. **Native Android-Abhängigkeiten (`scripts/generate-native-licenses.mjs`):**
   * Wertet `./gradlew :app:dependencies --configuration releaseRuntimeClasspath` aus, liest die `.pom`-Metadaten aus dem lokalen Gradle-Cache sowie Google Maven / Maven Central und schreibt `src/legal/generatedNativeLicenses.ts`.
3. **Anzeige in der App (`src/components/LicensesModal.tsx`):**
   * Unter *Einstellungen → Open-Source-Lizenzen* werden alle Hauptkomponenten (React Native, Expo SDK, Skia, C++-Bibliotheken), nativen Android-Bibliotheken und NPM-Pakete aufklappbar mit vollständigem Lizenztext dargestellt.

---

## 9. Rechtliche Hinweise & Lizenz

* **Urheberrecht:** Alle Rechte am Quellcode und Design von **LuminaLab** liegen beim Entwickler / Rechteinhaber. Eine Vervielfältigung, Verbreitung oder öffentliche Zugänglichmachung ohne ausdrückliche Genehmigung ist nicht gestattet.
* **Datenschutz & Impressum:** Die in der App verlinkten Rechtstexte werden sprachabhängig (`de` / `en`) bereitgestellt.
* **Drittanbieter-Lizenzen:** Eine vollständige Aufstellung aller enthaltenen Open-Source-Bibliotheken und deren Lizenzbedingungen ist direkt in der App unter *Einstellungen → Open-Source-Lizenzen* einsehbar.
* 
