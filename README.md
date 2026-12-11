# LuminaLab

Teil der LinguaflowAI-Familie. Kostenlose, serverlose Open-Source-App (Bring-Your-Own-Key) fuer Android und iOS.

- Identitaet: `com.luminalab.app`, Slug `luminalab`
- Stack: React Native, Expo (Custom Development Build, kein Expo Go), TypeScript strict
- Build: GitHub -> Actions -> "Android APK Build" -> "Run workflow" (nur manuell)
- Assets (`icon.png`, `adaptive-foreground.png`, `splash-icon.png`) gehoeren nach `./assets/`

## Schritt 2

- `src/services/secureStorage.ts`: alle API-Schluessel und OAuth-Client-IDs ausschliesslich ueber expo-secure-store
- Live-Themeneditor mit JSON-Export/-Import (`src/theme`, `src/screens/ThemeEditorScreen.tsx`)
- i18n fuer 68 Sprachen (`src/i18n`); `en` und `de` von Hand, uebrige per Workflow "Nachuebersetzen" (Quelle: de.json)
- Secret `GEMINI_API_KEY` im Repository hinterlegen (Settings -> Secrets and variables -> Actions), dann Workflow manuell starten
