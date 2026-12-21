# Chrome Web Store Listing — PoliMi Webex Enhancer

> Last Updated: 2026-12-20

## Store Listing

**Extension Name** [REQUIRED]
PoliMi Webex Enhancer

**Short Description** [REQUIRED]
Ottimizzazione e funzionalità avanzate per lo studio e la visione offline delle videolezioni PoliMi su Webex e SharePoint.

**Detailed Description** [REQUIRED]
PoliMi Webex Enhancer trasforma le registrazioni universitarie su Cisco Webex e Microsoft SharePoint/Stream in un ambiente di studio veloce, comodo e accessibile anche senza connessione internet.

Funzionalità principali:
Controllo avanzato della velocità di riproduzione (fino a 4.0x) con scorciatoie da tastiera rapide e indicatore in tempo reale dell'orario stimato di fine lezione (Live ETA)
Salto automatico dei silenzi regolabile per eliminare le pause morte durante la spiegazione
Potenziamento audio fino al 300%, rimozione neurale del rumore di fondo e filtri audio personalizzabili per voci più chiare
Player Offline integrato e libreria locale per salvare le lezioni sul proprio dispositivo e rivederle senza connessione
Trascrizione automatica e sottotitoli sincronizzati parola per parola tramite chiave API Groq personale (opzionale), con esportazione in TXT, SRT e JSON
Zoom interattivo della lavagna fino a 3.0x con trascinamento, filtri video per lavagne sbiadite e modalità scura per le slide bianche
Loop A-B per ripetere passaggi complessi, blocco appunti con timestamp esportabile in Markdown, cattura rapida di screenshot HD negli appunti e ripresa automatica dal punto esatto in cui avevi interrotto
Compilazione automatica opzionale dell'email istituzionale nella pagina di accesso Webex

Come si usa:
1. Installa l'estensione e apri una registrazione su Webex o SharePoint del Politecnico di Milano.
2. Usa i controlli integrati nel player o le scorciatoie da tastiera (Spazio, frecce, Z per lo zoom, C per i filtri video, X per il salto dei silenzi, N per gli appunti).
3. Apri il popup dell'estensione per accedere alla Libreria Offline, configurare l'email per l'accesso rapido o impostare la tua chiave Groq opzionale per le trascrizioni.

Privacy e sicurezza:
Tutte le impostazioni, gli appunti, i segnalibri e le lezioni salvate per la visione offline restano esclusivamente in locale sul tuo dispositivo. Nessun dato personale viene raccolto, venduto o condiviso con terze parti. La trascrizione opzionale invia solo i frammenti audio necessari all'API Groq utilizzando esclusivamente la chiave fornita dall'utente.

Supporto e codice sorgente:
Progetto open-source (GPL-3.0) su GitHub: https://github.com/fravagli/Polimi-webex-enhancer

**Category** [REQUIRED]
Productivity

**Single Purpose** [REQUIRED]
Enhances Politecnico di Milano recorded video lectures on Cisco Webex and SharePoint with playback controls, audio/video filters, offline study library, notes, and optional speech-to-text transcription.

**Primary Language** [REQUIRED]
Italian

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon [REQUIRED] | 128×128 PNG | ✅ Ready | `images/logo128.png` |
| Screenshot 1 [REQUIRED] | 1280×800 | ✅ Ready | `images/preview.png` (and store assets in `Webex_encancher_photo`) |

### Screenshot Notes
Existing published store listing (`clnnpniohjimgjljjpomnkbldbfoboho`) already has approved icons and screenshots. No visual layout changes require refreshing store screenshots for `v2.0.15`.

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `activeTab` | permissions | Allows the extension popup to query and send playback/export actions to the currently open Webex or SharePoint lecture tab when the user opens the popup. |
| `storage` | permissions | Stores user preferences locally (preferred playback speed, audio/video filter presets, optional student email for login autofill, and optional user-provided Groq API keys). |
| `unlimitedStorage` | permissions | Allows storing downloaded university video lectures and transcripts locally in the browser's offline library without hitting standard storage quotas. |
| `downloads` | permissions | Enables users to export lecture recordings (MP4), transcripts (TXT/SRT/JSON), and timestamped study notes (Markdown) to their computer on demand. |
| `webRequest` | permissions | Detects active authenticated lecture media stream URLs on Webex and SharePoint pages so the user can save lectures for offline study or transcribe their audio locally. |
| `declarativeNetRequest` | permissions | Applies static header rules (`rules.json`) required to load authenticated educational media segments cleanly inside the extension's offline download and transcription pipeline. |
| `*://*.webex.com/*` | host_permissions | Injects playback controls, study tools, notes, and optional login email autofill on Cisco Webex lecture and sign-in pages. |
| `*://*.wbx2.com/*` | host_permissions | Accesses Cisco Webex media streaming endpoints needed for offline lecture saving and optional audio transcription. |
| `*://*.webexcontent.com/*` | host_permissions | Accesses Cisco Webex lecture content and recording segments for offline playback and transcription. |
| `*://polimi365.sharepoint.com/*` | host_permissions | Injects study controls and lecture playback enhancements on Politecnico di Milano SharePoint lecture pages. |
| `*://*.sharepoint.com/*` | host_permissions | Supports Microsoft SharePoint educational video hosts used for recorded lectures. |
| `*://*.microsoftstream.com/*` | host_permissions | Supports Microsoft Stream video embeds used for recorded university lectures. |
| `https://api.groq.com/*` | host_permissions | Used strictly when the user opts in to AI transcription and supplies their own Groq API key, sending audio chunks for Whisper transcription. |

## Privacy & Data Use

### Data Collection

**Does the extension collect user data?** No

- All preferences, optional institutional email, notes, bookmarks, and offline video lectures stay locally on the user's device.
- No analytics, tracking, telemetry, or third-party data sharing exist.
- Optional Whisper transcription sends audio segments directly to `https://api.groq.com/` only when triggered by the user with their own API key.

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Privacy Policy

**Privacy Policy URL** [REQUIRED]
https://github.com/fravagli/Polimi-webex-enhancer/blob/main/PRIVACY.md

## Distribution

**Visibility**: Public  
**Regions**: All regions

## Developer Info

**Publisher Name** [REQUIRED]
Francesco Vagli

**Contact Email** [REQUIRED]
francescovagli@gmail.com

**Support URL / Email** [RECOMMENDED]
https://github.com/fravagli/Polimi-webex-enhancer/issues

**Homepage URL** [RECOMMENDED]
https://github.com/fravagli/Polimi-webex-enhancer

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 2.0.15 | 2026-12-20 | Rewrote Webex SSO login autofill from scratch; added multi-API Whisper transcription pipeline improvements, invalid key warnings, and graceful extension reload handling | Draft |
| 2.0.12 | 2026-11-04 | Chrome Web Store release and documentation update | Published |

## Review Notes

### Packaging Reminder
Before uploading the ZIP archive to the Chrome Web Store Developer Dashboard, exclude `.git/`, `CHROMEWEBSTORE.md`, and any local temporary/test files.
