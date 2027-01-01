# BillMitra V2 — Invoice Editor Design (Phase 7)

**Status:** Implemented (`client/src/features/invoice-drafts/`); awaiting owner manual browser acceptance. Real invoice issuance remains blocked (`realIssuanceEnabled: false`).

---

## 1. Architecture & Coexistence
- Legacy V1 invoice components remain preserved untouched under `client/src/features/invoices/` pending Phase 9 reconciliation.
- New V2 invoice drafting module lives under `client/src/features/invoice-drafts/`:
  - `types/index.ts` — DTOs, form types, client key helper, presentation-only `formatPaiseINR`
  - `services/invoiceDraftService.ts` — typed API transport + `fetchDraftPreviewPdf` (`cache: 'no-store'`, `AbortSignal`)
  - `components/CustomerSearch.tsx` — debounced active-customer combobox (`Alt+C`, Up/Down/Enter/Esc)
  - `components/CatalogItemSearch.tsx` — debounced active-item combobox (`Alt+I`, type filter, Up/Down/Enter/Esc)
  - `components/QuickCreateCustomerDialog.tsx` — modal reusing `customerService.create` w/ duplicate confirmation
  - `components/QuickCreateItemDialog.tsx` — modal reusing `itemService.create` w/ `COMMON_UNITS` + tax defaults
  - `components/InvoiceTotalsCard.tsx` — server-authoritative totals display w/ pending/stale/error states
  - `components/InvoiceIssueConfirmation.tsx` — honest disabled-issuance notice (`realIssuanceEnabled: false`)
  - `pages/InvoiceDraftListPage.tsx` — `/invoices`
  - `pages/InvoiceEditorPage.tsx` — `/invoices/new`, `/invoices/:id/edit`
  - `pages/InvoicePreviewPage.tsx` — `/invoices/:id/preview`

## 2. Shared State Across Desktop & Mobile
- **One state & calculation contract:** Desktop (`hidden lg:block`) uses a compact editable table; Mobile (`lg:hidden`) renders touch-friendly editable cards with `inputMode="decimal"`.
- **No client-side financial engine:** Totals are computed exclusively by `POST /api/v2/documents/calculate` (debounced `320ms`, `AbortController`, monotonic `calcSeqRef` stale-response guard).
- **Zero browser persistence:** Financial form data is never written to `localStorage` or `sessionStorage`.

## 3. Keyboard-First Workflow
| Shortcut | Behavior |
|---|---|
| `F2` | Save invoice draft (never issues, never allocates number, blocked when busy/in modal) |
| `Escape` | Closes active dropdown/dialog first; otherwise triggers unsaved-changes confirmation |
| `Alt+C` | Focuses customer search combobox |
| `Alt+I` | Focuses catalog item search combobox |
| `Enter` (in line) | Progresses `Qty` → `Rate` → `Discount` → back to Item Search |
| `ArrowUp` / `ArrowDown` | Navigates autocomplete results, or moves between same-column inputs across adjacent desktop billing rows |
| `Tab` / `Shift+Tab` | Standard native focus progression |

## 4. Phase 7 Scope Boundaries
- Invoices only (`quotation` and `challan` creation deferred to Phase 8).
- No owner-selectable templates; no full Phase 9 document history; no dedicated Print/Download/WhatsApp/Email actions (Phase 10); no payments/stock/analytics.
