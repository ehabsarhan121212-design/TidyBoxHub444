# 00_MASTER_BLUEPRINT.md: TidyBoxHub Full System Architecture Blueprint

## 1. Executive Overview & Strategy
TidyBoxHub is an enterprise-grade, local-first file engineering, smart categorization, visual deduplication, local AI OCR/CLIP search, and zero-knowledge encrypted vault application. 100% private, zero-cloud-upload execution architecture where all file processing, hash calculations, image embeddings, OCR, and vault cryptography run directly on client CPU/GPU.

### Core Quality & Security Standards
- **Local-First Privacy:** Zero file bytes transmitted to remote servers.
- **Security:** OWASP ASVS 5.0, OAuth 2.1 (Google Sign-In), Passkeys, AES-256-GCM zero-knowledge vault protection.
- **Android Target API:** Target API 36 with 16 KB page memory alignment (`-z max-page-size=16384`).
- **UI & i18n:** Full RTL (Arabic) & LTR (English) Jetpack Compose UI, WCAG 2.2 AA compliant.
