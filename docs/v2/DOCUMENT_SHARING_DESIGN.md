# BillMitra V2 — Document Sharing Design (Phase 10)

## Zero-Cost, Honest Sharing Strategy
Phase 10 uses only free browser-native sharing and manual attachment fallbacks:
- **No paid messaging APIs** (no WhatsApp Business API, no Twilio)
- **No outbound SMTP / email API**
- **No public unauthenticated PDF download links**
- **No server-side PDF storage**
- **No fabricated "Sent", "Delivered", "Read", or "Printed" status**

## Two-Option Share Flow (`DocumentShareDialog`)
### Option 1: Native PDF File Share (Web Share Level 2)
Shown as supported only when `detectPdfShareSupport()` verifies:
1. `window.isSecureContext === true` (HTTPS or `localhost`)
2. `navigator.share` and `navigator.canShare` exist
3. `navigator.canShare({ files: [probePdf] })` returns `true`

Uses a **two-step user-gesture flow** (**Prepare PDF** → **Share PDF**) so `navigator.share({ files: [pdfFile], title, text })` always executes cleanly inside a direct user click without browser user-activation expiry.

`AbortError` is reported honestly as cancellation (*"Sharing was cancelled. No document was sent."*). Successful share-sheet closure reports *"Share sheet closed. BillMitra cannot confirm whether the message was sent or delivered."*

### Option 2: Manual Download & Attach Fallback (Always Available)
Works on every desktop and mobile browser, including insecure HTTP pilots:
- **Download PDF** — Downloads the exact authoritative PDF file using the safe standardized filename.
- **Open WhatsApp Chat** — Opens `https://wa.me/<digits>?text=<encoded>` in a new tab with `noopener,noreferrer`. Explicitly notes that `wa.me` cannot attach PDFs automatically.
- **Open Email Composer** — Opens `mailto:<email>?subject=<encoded>&body=<encoded>` via the OS default email handler. Explicitly notes that BillMitra does not send or track emails.
- **Copy buttons** — One-click copy for Recipient, Subject (email only), and Message, with graceful fallback messaging if clipboard permission is blocked.

## Mandatory Draft Confirmation Gate
When `target.status !== 'issued'`:
- The dialog displays a prominent warning banner noting the mandatory `DRAFT` watermark and lack of an official document number.
- An explicit confirmation checkbox (*"I understand this is a draft (not issued) and still want to share it externally."*) starts unchecked.
- Native **Prepare/Share PDF** and **Open WhatsApp Chat / Email Composer** remain disabled until checked.
- Default messages for drafts always contain: `"This document is a draft and has not been officially issued."`

## Recipient Validation & Encoding
- **Phone numbers (`normalizeInternationalPhone`):** Conservative international handling. Does **not** silently assume every 10-digit input is Indian; requires either a leading `+` country code or the explicit **"+91 country code for 10-digit numbers"** checkbox (enabled by default and visibly toggleable). Rejects letters, CRLF, null bytes, leading `0` after normalization, and lengths outside 10–15 digits.
- **Email addresses (`validateShareEmail`):** Rejects CRLF, null bytes, commas, semicolons, angle brackets, spaces, and lengths > 254 characters to prevent `mailto:` header injection.
- **URL encoding:** `encodeURIComponent` is applied strictly to WhatsApp message text, email address, subject (with CR/LF stripped), and body.

## Document-Specific Default Messages
- **Invoice:** Draft or issued invoice wording (uses official number only when `status === 'issued'`).
- **Quotation:** Draft or issued quotation wording with review invitation.
- **Delivery Challan:** Draft or issued delivery challan wording — never describes a challan as a `"tax invoice"`.

When sharing from the Document History list, the dialog prefills saved customer phone/email by fetching `/api/v2/documents/:id/details?type=...`, keeping the history list endpoint lean.
