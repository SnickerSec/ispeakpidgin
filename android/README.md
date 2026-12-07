# ChokePidgin Android App 🤙

Native Android application for **ChokePidgin** built with Kotlin, Jetpack Compose, and Material 3.

## Features
- **Home & Word of the Day**: Daily Hawaiian Pidgin word with audio, examples, and learning stats.
- **Dictionary**: Offline-cached searchable dictionary with Hawaiian diacritic-insensitive matching, category filters, saved favorites, and full word detail sheets (usage, origin, examples, share).
- **Bidirectional AI Translator**: English ↔ Hawaiian Pidgin with Light / Standard / Heavy Local styles, RAG vocabulary context, cultural notes, and audio playback.
- **Audio Pronunciation (TTS)**: Streams Uncle Kimo ElevenLabs audio via `POST /api/text-to-speech`, caches MP3 clips locally, and automatically falls back to Android `TextToSpeech` when offline.
- **Talk Story AI Tutor**: Interactive Hawaiian Pidgin conversation with 5 local personas (Uncle Kimo, Aunty Pua, Sister Hoku, Keanu, Cousin Kaipo), 8 island roleplay scenarios, cultural hints, and character-specific ElevenLabs voice playback.
- **Bilingual Stories Reader**: 22 cultural Hawaiian Pidgin stories with difficulty filtering, English translation toggle, cultural notes, full story audio, and per-word vocabulary audio.
- **Ask a Local Community Q&A**: Browse community questions and expert/AI answers, listen to Pidgin replies, and submit new questions with instant Kimo AI suggestions.
- **Phrases**: Filterable everyday local phrases with pronunciation and context.
- **Games & Quizzes**: Daily 5-letter **Pidgin Wordle** and interactive **Pidgin Quiz**.
- **Configurable API Server**: Defaults to `https://chokepidgin.com/` with an in-app Settings dialog to switch to a local dev server (`http://10.0.2.2:3000/`).

## Build & Run
```bash
cd android
./gradlew testDebugUnitTest assembleDebug
```

The debug APK is generated at:
`android/app/build/outputs/apk/debug/app-debug.apk`

To install on a connected device or running emulator:
```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```
