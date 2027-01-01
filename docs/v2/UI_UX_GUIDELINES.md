# UI/UX blueprint — responsive and keyboard-first

## Principles
Design for a small-business owner who creates documents daily, not a developer. Fast search, minimal repeated data entry, readable labels, clear hierarchy and consistent actions. Professional neutral shell and restrained accent colors; do not mimic other proprietary app interfaces. Reuse existing styles/components where practical. No artificial badges, dashboard filler, decorative metric numbers or excessive cards. INR and Indian date formatting in display (unambiguous stored date). Accessible states at all widths.

## Proposed route map (P11)
| Business | Admin |
|---|---|
| /login (shared) | /admin |
| /dashboard | /admin/businesses |
| /invoices/new | /admin/businesses/:id |
| /quotations/new | /admin/businesses/:id/company |
| /challans/new | /admin/businesses/:id/templates |
| /documents (filter type in URL) | /admin/templates |
| /documents/:id | /admin/activity |
| /documents/:id/edit (draft only) | /admin/settings |
| /customers, /items | |
| /company (if allowed), /settings | |
Route redirects depend on authenticated role/status; enforce on API. Direct navigation and reload/back/forward work. No flashing private UI before auth. Use clear 403/setup-required and not-found views.

## Layout
Desktop: persistent/collapsible sidebar, compact header with business identity and account actions, main content. Document editor with generous form/table space and A4 preview on side when width permits; allow user to expand preview or focus editor. Dedicated document viewer fullscreen-friendly with stable header/action toolbar and document centered, zoom as needed. History desktop table with number/type/date/customer/total and row actions. Mobile: drawer or compact nav, full-width forms, one editor/preview tab at a time; state persists when switching; sticky bottom primary action without obscuring fields. History transforms into readable cards or accessible responsive table. Avoid horizontally scrolling the entire app. Long document may scroll/zoom in dedicated preview explicitly.

## Document editor order
1. Header: type/mode, draft/issued status, date and server number placeholder.
2. Customer searchable combobox: choose existing or manual; relevant address/contact/tax fields fill. Quick-add customer may open isolated dialog with predictable return focus, and cannot erase active draft.
3. Items combobox: keyboard-select product/service/job work; auto-fill name/description/unit/rate/tax; manual line supported.
4. Line grid desktop: description, unit, qty, rate, discount/tax conditional, amount, remove. Mobile line cards with same fields. Tab order = visual order. Default qty focus after selection; Enter commits valid editable number and moves to next logical input or new item search; Arrow navigation only when grid/combobox focused, never hijack text caret.
5. Totals: subtotal, discounts/tax components/roundoff where approved, grand total; read-only calculated. Distinguish estimated draft and saved authoritative response.
6. Notes/terms and type-specific details, then actions Save Draft / Issue (subject to decision), preview, and direct print/download/WhatsApp/email on saved view. Explicit loading, disabled duplicate action, safe retry.
7. Dirty draft warning before leaving route; saving, responsive resizing and profile updates do not clear content. Display save error near action and preserve entries.

## Master forms and admin
Customer/item lists support keyboard search, pagination, create/edit/archive; dialog focus trapped, Esc closes when safe, focus returns to opener, errors inline and first error focused on submit. Use explicit labels not only placeholders. Admin onboarding steps business -> owner -> profile -> fixed templates -> visibility -> activate, with review screen and no premature enabled account. Never display password hashes or permanent plaintext credentials. Owner company page read-only with no deceptive edit. When disabled, hide navigation and block direct route/backend. Template preview uses synthetic data, not financial records.

## Keyboard interaction contract (suggested shortcuts; finalize before binding)
| Key | Behavior |
|---|---|
| Tab / Shift+Tab | Native logical navigation, every control reachable |
| Enter | Select combobox result, commit field or submit deliberate form action; avoid global destructive default |
| Arrow Up/Down | Navigate focused combobox/options or focused grid |
| Esc | Close topmost popup/dialog (confirm unsaved content where needed) |
| Ctrl/Cmd+S | Optional save draft shortcut inside editor only; prevent browser save only there and never issue |
| F2 / Alt-based | Optional explicit action after collision audit; no global shortcuts without user approval |
*(Phase 10 implemented scoped shortcuts on `DocumentActionBar`: `Alt+P` for Print and `Alt+D` for Download, ignored inside inputs/textareas/selects/`contentEditable`/dialogs, during key repeat, or while busy/ineligible.)*
Prefer standard accessible keyboard navigation before custom shortcuts. Handle composition/IME, repeated keydown, modal stacking, typing in textareas and screen reader roles. Never intercept key events in background dialog; do not force focus out of text inputs. Visible focus ring; do not remove browser accessibility. Provide keyboard help if shortcuts added. Touch targets approximately 44 px, no hover-only actions, no accidental delete.

## UI states and performance
Loading distinct from empty; actionable retry for network/server unavailable, never discard credentials/draft on timeout. Skeletons or restrained indicator. Render cold start message and bounded delay; no false "logged out" on 503. Disabled buttons explain why. Confirmation for issue/cancel/archive; no confirmation for harmless search. Desktop/mobile action labels consistent. Cache only safe account-scoped data; clear on logout. Avoid fetching all history, large template bundles or image data in list. Cancel stale search. Test common widths 360, 390, 768, 1024 and 1440px, actual touch/keyboard and print.

## Accessibility and visual acceptance
WCAG-oriented contrast, semantic landmarks, field labels, live status/errors where appropriate, responsive font sizes, zoom at 200%, image alternatives; honor reduced motion. Test very long business/customer names, multi-line address, high-value invoices, long line descriptions, 0/empty/invalid numbers, large tables, mobile keyboard overlap. No clipping, unreadable PDF, hidden action or horizontal page overflow. Design thumbnails should not be mistaken for final approved templates.
