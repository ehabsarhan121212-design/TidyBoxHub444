# TidyBoxHub — Master AI Context & System Specification
> **Single-File AI Integration Context (Ready for Claude, ChatGPT, Gemini, Cursor, or LLM System Prompts)**

---

## 1. Executive Summary & Core Philosophy
- **Project Name:** TidyBoxHub
- **Core Architecture:** 100% Local-First / Zero Cloud Storage Dependency File Utility.
- **Target Platforms:** Android (Native Kotlin 2 / Target API 36 / 16 KB Page Support), Desktop (macOS / Windows), Web Landing / Docs.
- **Primary Purpose:** Advanced file deduplication, intelligent automated sorting, local PDF extraction, directory flattening, local encrypted vault storage, and on-device AI semantic search (OCR & CLIP).

---

## 2. Technical Stack & Multi-Tier Architecture
- **Native High-Performance Core (`native/`):**
  - Built in Rust using `Cargo` with C-ABI / JNI bindings for Android & Desktop.
  - Multithreaded hashing (`SHA-256`, `BLAKE3`), partial 8KB block hashing, and 64-bit `dHash` perceptual image hashing.
  - On-device encryption engine using `AES-256-GCM` for secure vaults.
- **Mobile Client (`app/`):**
  - Native Kotlin 2 with Jetpack Coroutines and Android SAF (Storage Access Framework) compliance.
  - Strict store compliance: `Target API 36` and 16 KB memory page alignment.
- **Desktop Wrapper (`desktop/`):**
  - Build scripts for macOS (`build_macos.sh`) and Windows (`build_windows.bat`).
- **Web & Security (`web/` & Cloud Config):**
  - Web frontend (`HTML5`, `CSS3`, `JS`) with `firestore.rules` security policies and payment/CDN integration setups (`Paddle`, `Cloudflare R2`).

---

## 3. Complete Feature Inventory (100% Functional Map)
### A. Deduplication Module (`DEDUP`)
- Exact byte-matching via full `SHA-256` hashing and 8KB preliminary chunk screening.
- Perceptual visual matching for images using `64-bit dHash` with similarity thresholds (85% to 98%+).
- Image comparison preview & automated "Best Original" retention algorithm.

### B. Smart Sorting Module (`SORT`)
- Automated sorting into predefined categories (`Legal_and_IDs`, `Media_and_Scans`, `General_Files`).
- Custom JSON rule engine supporting priority matching, keyword filters, file extension mapping, and path segment matching.
- Fallback handling for unmatched files (`Unmatched Policy`).

### C. PDF Processing Module (`PDF`)
- Multi-file PDF merger.
- On-device text extraction to `UTF-8 TXT` without sending data externally.

### D. Directory Cleanup Module (`CLEANUP`)
- Nested folder flattening (bringing nested files up to root level).
- Automatic recursive deletion of empty directories.

### E. Safety, Integrity & Operations
- **Dry-Run Mode:** Full operation simulation without modifying file system.
- **Undo Journal & Batch Restore:** Transactional logging of file operations enabling 1-click rollback.
- **Live Operations Console:** Real-time log stream of active operations.
- **Android SAF Compliance:** Safe access across scoped storage and removable SD cards.

### F. Advanced On-Device AI Extensions
- **Local OCR Engine:** Optical Character Recognition for scanned PDFs and image receipts.
- **Local CLIP Model Integration:** Semantic text-to-image search performed 100% on-device.
- **Encrypted Local Vault:** Password/Biometric-protected local folder encryption via `AES-256-GCM`.

---

## 4. Directory & Codebase Layout
```text
TidyBoxHub/
├── 00_MASTER_BLUEPRINT.md            # Master Architectural Blueprint
├── 01_ERROR_PREVENTION_LOG.md         # Error Prevention & Root Cause Log
├── setup_project.sh                   # Unified Automated Setup & Generation Script
├── settings.gradle.kts                # Gradle Root Settings
├── build.gradle.kts                   # Root Build Script
├── gradle.properties                  # Build Configuration Properties
├── firebase.json                      # Firebase Deployment Config
├── firestore.rules                    # Security & Access Rules
├── native/                            # Rust Core Engine
│   ├── Cargo.toml                     # Rust Package Manifest
│   └── src/
│       └── lib.rs                     # High-performance Hashing & AES Engine
├── app/                               # Native Android Application
│   ├── build.gradle.kts               # Android App Build Config
│   └── src/main/
│       ├── AndroidManifest.xml        # App Permissions & SAF Declarations
│       ├── res/values/strings.xml     # Localized Strings
│       └── java/com/example/
│           ├── MainActivity.kt        # Main Entry & UI Orchestrator
│           └── engine/
│               └── RustBridge.kt      # JNI Native Interop Bridge
├── desktop/                           # Desktop Platform Build Harness
│   ├── README.md                      # Desktop Build Guidelines
│   ├── build_macos.sh                 # macOS Target Packager
│   └── build_windows.bat              # Windows Target Packager
└── web/                               # Web & Landing Ecosystem
    ├── index.html                     # Web Landing Page
    ├── styles.css                     # Responsive UI Styles
    ├── app.js                         # Web Client Logic
    └── config.js                      # Service & API Configuration
```

---

## 5. Directives for AI Assistants Reading This File
1. **Maintain 100% Feature Parity:** Never omit, simplify away, or break any module described in Section 3 during code refactoring or additions.
2. **Zero Cloud Upload Assumption:** All file scanning, hashing, encryption, OCR, and AI indexing MUST execute strictly locally on-device.
3. **Error Logging Protocol:** Any bug fix or modification must update `01_ERROR_PREVENTION_LOG.md` with the root cause and preventive rule.
4. **Code Quality:** Ensure strict type safety (Kotlin, Rust, TypeScript/JS) with zero `TODO` stubs or truncated functions.
