# ✨ FormPilot AI

[![Chrome Extension](https://img.shields.io/badge/Platform-Chrome%20Extension-blue.svg)](https://developer.chrome.com/)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-orange.svg)](https://developer.chrome.com/docs/extensions/mv3/)
[![AI-Powered](https://img.shields.io/badge/AI-Gemini%20%7C%20OpenAI-success.svg)](#ai-powered-matching)

An AI-powered form filling agent for Google Forms and Microsoft Forms. Enter your information once, fill forms forever. FormPilot AI uses localized semantic parsing and optional LLM intelligence (Gemini & OpenAI) to accurately map complex questions to your profile data, taking the hassle out of repeated manual data entry.

---

## 🚀 Features

- **🌐 Cross-Platform Support**: Works natively on **Google Forms** and **Microsoft / Office Forms**.
- **🧠 Hybrid Matcher**: Uses deterministic local text matching with fallback to AI (Gemini or OpenAI) for complex or ambiguous question prompts.
- **🔒 Privacy First**: Your actual profile values are **never** sent to any AI APIs. The AI is only queried with the question text and a list of empty field names to determine the correct mapping.
- **📁 Multi-Profile System**: Setup different profiles (e.g., *Personal*, *Work*, *Academic*) and switch between them seamlessly.
- **⚙️ Configurable Confidence Levels**: Set specific threshold configurations for auto-fill vs. review required states.
- **🛡️ Sensitive Data Protection**: High-sensitivity fields (like PAN, Passport, Aadhaar, Student ID) are masked and require explicit user confirmation before being injected.
- **📋 Detailed Fill History**: Track when, where, and what profiles were used with zero external tracking.

---

## 🛠️ Architecture

FormPilot AI is built as a lightweight, modular **Manifest V3 Chrome Extension**:

```mermaid
graph TD
    User([User]) <--> Popup[popup.html / popup.js]
    Popup <--> SW[service-worker.js]
    SW <--> LocalStorage[(chrome.storage.local)]
    
    Content[content.js] <--> SW
    Content --> FormDet[form-detector.js]
    Content --> FieldAna[field-analyzer.js]
    Content --> QuesMap[question-mapper.js]
    Content --> FieldFill[field-filler.js]
    
    QuesMap --> Matcher[matcher.js]
    QuesMap --> Confidence[confidence.js]
    QuesMap --> Providers[providers.js]
    
    SW <--> GeminiAPI[Gemini API]
    SW <--> OpenAIAPI[OpenAI API]
```

- **Background Script (`service-worker.js`)**: Handles first-run redirection, stores configurations, logs execution history, and acts as a secure API proxy to bypass CORS restrictions for AI calls.
- **Content Scripts (`content/*`)**: Injected into forms to detect input elements, analyze form fields, map them to profiles, and inject values safely.
- **AI Matcher (`ai/*`)**: Performs local/remote NLP matching using Gemini (`gemini-2.0-flash`) or OpenAI (`gpt-4o-mini`).
- **Profile Store (`storage/*`)**: Standardizes JSON profile data and stores it in encrypted/secured local storage using Chrome Storage APIs.

---

## 📁 Repository Structure

```tree
formpilot-ai/
├── manifest.json             # Extension manifest metadata
├── icons/                    # App icons (16px, 32px, 48px, 128px)
├── ai/
│   ├── matcher.js            # Deterministic matching & token helpers
│   ├── confidence.js         # Confidence calculator
│   ├── providers.js          # Service worker AI proxy communications
│   └── agent.js              # High-level AI controller
├── background/
│   └── service-worker.js     # Background worker, message routing & API clients
├── content/
│   ├── content.css           # Inline styling for warning widgets & badge indicators
│   ├── content.js            # Main content script entry
│   ├── form-detector.js      # Detects structure of Google/Microsoft Forms
│   ├── field-analyzer.js     # Scrapes form fields, labels, and choices
│   ├── question-mapper.js    # Orchestrates mapping from questions to profiles
│   └── field-filler.js       # Safely interacts with DOM elements to fill values
├── options/
│   ├── options.html          # Onboarding wizard / settings dashboard
│   ├── options.css           # Dashboard styling
│   └── options.js            # Options panel controller
├── popup/
│   ├── popup.html            # Extension dropdown UI popup
│   ├── popup.css             # Popup UI styling
│   └── popup.js              # Dropdown interactions & status polling
└── profiles/
    └── profile-schema.js     # Standard Schema definitions for all profiles
```

---

## 📦 Installation Instructions

Since FormPilot AI is currently in developer preview, you can load it unpackaged:

1. **Clone the Repository**:
   ```bash
   git clone https://github.com/zaiba0808/Intelligent-Form-Automation-Agent.git
   ```
2. **Open Chrome Extensions**:
   - In Google Chrome, navigate to `chrome://extensions/`
   - Enable **Developer mode** (toggle in the top-right corner).
3. **Load Unpacked**:
   - Click the **Load unpacked** button in the top-left corner.
   - Select the `formpilot-ai` directory (the one containing `manifest.json`) from this project.
4. **Pin the Extension**:
   - Click the puzzle icon in the Chrome toolbar and pin **FormPilot AI**.

---

## ⚙️ Setup and Configuration

1. **Create Profile**:
   Upon installation, the **Onboarding Wizard** will launch. Fill out your details (Personal, Contact, Academic/Education, Address, and Identity) and save them into a profile.
2. **Configure AI Provider**:
   - Open the **Options** dashboard (Right-click extension icon -> Options).
   - Go to the **AI Settings** tab.
   - Choose your provider: **Google Gemini** or **OpenAI**.
   - Input your API Key (stored securely locally).
   - Select a model (e.g., `gemini-2.0-flash` or `gpt-4o-mini`).
   - Click **Save Settings**.

---

## 🔒 Privacy & Data Policy

FormPilot AI is designed with extreme privacy constraints:
- **Zero Server Storage**: Your profiles and settings are stored locally on your device via Chrome's `chrome.storage.local` sandbox.
- **Zero Value Leaks to AI**: When translating form questions to profile schemas, the extension only uploads the **Form Question Title** and the **Target Field Names** (e.g. `personal.fullName`, `contact.email`). **Your values (like your actual name or email) are never sent to external AI servers.**
- **Sensitive Fields Confirmation**: Identity numbers (Aadhaar, Passport, PAN) are designated as sensitive. FormPilot will prompt you for explicit permission before filling them.

---

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.
