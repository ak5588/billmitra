# BillMitra V2 — Document Actions Design (Phase 10)

## Purpose
This document defines the unified action architecture implemented for **invoices**, **quotations**, and **delivery challans** across dedicated preview pages, document details pages, and the unified Document History list.

## Primary Actions
All eligible documents (`issued` and unreserved `draft`) expose five consistent primary actions:

1. **Preview** — Opens the dedicated lazy-loaded local PDF.js viewer (`PdfCanvasViewer`).
2. **Print** — Generates or reuses the authoritative server PDF Blob and triggers native browser A4 PDF printing via a hidden same-origin iframe (`printPdfBlob`). Never prints the React shell, toolbar, or canvas screenshot.
3. **Download** — Triggers a direct browser download of the authoritative PDF Blob (`downloadPdfBlob`) with a safe, standardized filename.
4. **WhatsApp** — Opens the shared `DocumentShareDialog` configured for WhatsApp (native PDF file share when supported by Web Share Level 2 on HTTPS, plus manual `Download PDF` + `wa.me` prefilled chat fallback).
5. **Email** — Opens the shared `DocumentShareDialog` configured for Email (native PDF file share when supported, plus manual `Download PDF` + `mailto:` prefilled composer fallback and copy buttons).

## Eligibility & Server Enforcement
The server derives action flags in `deriveDocumentActions` (`server/src/services/documentHistoryService.ts`) and returns them on both `/api/v2/documents/history` and `/api/v2/documents/:id/details`:

| Document State | `print` | `download` | `share` | Notes |
| :--- | :---: | :---: | :---: | :--- |
| `draft` (no `issuanceState`) | `true` | `true` | `true` | Draft PDF carries mandatory `DRAFT` watermark; external sharing requires explicit confirmation checkbox. |
| `draft` (with `issuanceState`) | `false` | `false` | `false` | Blocked while issuance intent exists. |
| `issuance_pending` | `false` | `false` | `false` | Read-only recovery state; draft & historical PDF endpoints return `409`. |
| `issued` | `true` | `true` | `true` | Historical PDF renders strictly from captured snapshot, template version, and branding asset refs. |

All PDF generation remains server-authoritative, authenticated, tenant-isolated, rate-limited, and ephemeral (`Cache-Control: private, no-store`). No generated PDF is persisted on disk or in MongoDB, and no public unauthenticated document link exists.

## Frontend Module Structure
Located under `client/src/features/document-actions/`:

- `types/index.ts` — Shared action target, artifact cache, lifecycle feedback, and share capability types.
- `utils/documentFilename.ts` — Mirrors server filename sanitization (`buildSafeDocumentFilename`, `sanitizeServerFilename`).
- `utils/normalizeRecipient.ts` — Conservative international phone normalization (explicit `+91` toggle) and email validation.
- `utils/documentMessages.ts` — Document-type-specific default messages, draft disclaimers, and safe `wa.me` / `mailto:` URL encoders.
- `utils/shareCapabilities.ts` — Secure-context and Web Share Level 2 (`navigator.canShare({ files })`) detection.
- `services/documentPdfService.ts` — Unified PDF fetcher validating `application/pdf` and `%PDF-` magic header.
- `services/documentPrintService.ts` — Hidden same-origin iframe print with honest fallback outcomes.
- `services/documentDownloadService.ts` — Temporary anchor download with delayed Object URL revocation.
- `services/documentShareService.ts` — Native file share wrapper treating `AbortError` honestly as cancellation.
- `hooks/useDocumentActions.ts` — In-memory artifact reuse keyed by `${id}:${status}:${revision|'issued'}:${type}`, double-click guard, abort handling, and Blob URL cleanup.
- `components/DocumentActionBar.tsx` — Shared toolbar with scoped `Alt+P` / `Alt+D` shortcuts.
- `components/DocumentActionMenu.tsx` — Contextual overflow menu for Document History rows/cards.
- `components/DocumentActionFeedback.tsx` — Dismissible accessible status banner with `Open PDF in New Tab` fallback link.
- `components/DocumentShareDialog.tsx` — Unified accessible WhatsApp & Email share modal with draft confirmation gate.

## Integrated Pages
- `InvoicePreviewPage.tsx` (seeds cached PDF artifact to avoid duplicate server renders)
- `QuotationPreviewPage.tsx` (seeds cached PDF artifact)
- `ChallanPreviewPage.tsx` (seeds cached PDF artifact)
- `HistoricalDocumentPreviewPage.tsx` (seeds cached PDF artifact; uses `actionsPolicy`)
- `DocumentDetailsPage.tsx` (includes `Preview` + `Print` + `Download` + `WhatsApp` + `Email`)
- `DocumentHistoryPage.tsx`, `DocumentHistoryTable.tsx`, `DocumentHistoryCard.tsx`, `DocumentHistoryActions.tsx` (contextual `DocumentActionMenu` + single shared `DocumentShareDialog`)

## Non-Negotiable Boundaries
- `realIssuanceEnabled` remains `false` server-side for GST invoices, non-GST invoices, quotations, and delivery challans (`503 REAL_ISSUANCE_DISABLED`).
- No delivery/sent/read/printed tracking claims are fabricated or stored.
- *(Phase 10.1 note: On `/documents/history/:id?completed=1`, completed issued records show the 5 actions without the draft confirmation gate. In isolated sandbox mode, `DocumentShareDialog` simulates WhatsApp/Email handoffs without contacting real recipients.)*
