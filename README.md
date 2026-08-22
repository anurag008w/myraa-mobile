# MYRAA Mobile App - Extracted Source Code & Architecture

Yeh repository **MYRAA (v1.0.2-mobile-performance)** Android APK ka full extracted aur decompiled source code contain karti hai.

---

## 📁 Directory Structure

```
myapp/
├── MYRAA-Mobile-OPTIMIZED-v1.0.2.apk      # Original APK file
│
├── extracted_apk/
│   ├── web_frontend/                      # Web UI (Capacitor/React/Three.js)
│   │   ├── index.html                     # Main Web Entry point
│   │   ├── capacitor.config.json          # Capacitor configuration
│   │   ├── idle.mp4, talking.mp4, ...     # Video assets
│   │   ├── characters/evelyn/             # 3D Avatar (PMX model & textures)
│   │   └── assets/
│   │       ├── app_source.formatted.js    # ✨ Beautified, human-readable JavaScript (~52k lines)
│   │       ├── style.formatted.css        # ✨ Beautified CSS styling (~5.8k lines)
│   │       ├── index-D1Yb3TTp.js          # Original production JS bundle
│   │       └── index-W6fqiTMJ.css         # Original CSS bundle
│   │
│   ├── android_source/                    # Native Android Java Source Code (Decompiled)
│   │   ├── sources/ai/myraa/mobile/
│   │   │   ├── MainActivity.java          # Android Entry Activity
│   │   │   ├── MyraaNativePlugin.java     # Capacitor Native Bridge (Gemini Live & Hardware controls)
│   │   │   ├── MyraaBackgroundService.java# Foreground service for "Hey Myraa" wake-phrase
│   │   │   └── MyraaNotificationService.java # Android Notification listener service
│   │   └── resources/
│   │       ├── AndroidManifest.xml        # Android Manifest with all permissions & services
│   │       └── res/                       # Drawables, layouts, strings, values
│   │
│   └── raw_apk/                           # Raw unzipped APK structure & DEX files
│
└── tools/                                 # Reverse engineering tools (JADX, js-beautify)
```

---

## 🧠 App Architecture & Key Components

### 1. **AI & Core Intelligence Engine**
* **Model 1 (Live Voice & Interaction):** `gemini-3.1-flash-live-preview` (Bi-directional WebSocket streaming on `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent`)
* **Model 2 (Memory Consolidation):** `gemini-3.5-flash` (`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent`)
* **Voice Name:** `Aoede` (Prebuilt Audio generation)
* **Audio Format:** PCM 16kHz audio input/output streaming.

### 2. **Native Device Features**
* **Android Keystore Security:** AES key stored safely in Android Keystore (`myraa_gemini_aes_key`).
* **Hardware Controls:** Flashlight toggle, Camera controls, Brightness controls, Volume & Media playback.
* **App Actions:** Launch WhatsApp, YouTube, Maps & Navigation, Call Contacts, Send SMS.
* **Continuous Wake Service:** `MyraaBackgroundService` listens for "Hey Myraa" using Android's speech recognizer.
* **Notification Reading:** `MyraaNotificationService` with privacy filtering (excludes OTPs and auth tokens).

### 3. **Frontend UI**
* **Framework:** React + Tailwind CSS + Framer Motion.
* **3D Visuals:** Three.js PMX MMD Loader (`characters/evelyn/model.pmx`) + Interactive motion states (`idle.mp4`, `talking.mp4`, `thinking.mp4`).

---

## 🚀 How to Run the Web Frontend Locally

Web interface ko browser me check karne ke liye:

```bash
cd /home/anurag/Desktop/myapp/extracted_apk/web_frontend
python3 -m http.server 8080
```

Fir browser me `http://localhost:8080` open karein.
