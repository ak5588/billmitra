# BillMitra V2 — Design System

**Status:** Active (implemented in Phase 3) | **Styling:** Locally bundled Tailwind CSS v4 (`@tailwindcss/vite`) + semantic CSS custom properties | **Font:** Locally bundled Poppins (`@fontsource/poppins`, weights 400, 500, 600, 700, OFL license)

Source of truth: `client/src/styles/index.css`.

## 1. Color Palette & Semantic Tokens
All UI surfaces, borders, text, and actions reference CSS custom properties prefixed `--bm-*`. Never scatter raw hex values inside feature components for standard UI chrome.

| Token | Light Theme | Dark Theme | Usage |
| --- | --- | --- | --- |
| `--bm-nav-bg` | `#172554` (Navy) | `#0f172a` | Sidebar & mobile drawer background |
| `--bm-nav-hover` | `#1e3a8a` | `#1e293b` | Navigation hover background |
| `--bm-nav-active` | `#2563eb` (Blue) | `#2563eb` | Active navigation item highlight |
| `--bm-nav-text` | `#f1f5f9` | `#f8fafc` | Navigation primary text/icons |
| `--bm-nav-muted` | `#94a3b8` | `#94a3b8` | Navigation secondary text |
| `--bm-primary` | `#2563eb` | `#3b82f6` | Primary buttons, links, active accents |
| `--bm-primary-hover` | `#1d4ed8` | `#2563eb` | Primary hover state |
| `--bm-primary-soft` | `#dbeafe` | `rgba(59,130,246,0.18)` | Soft blue highlight surfaces |
| `--bm-primary-soft-text` | `#1d4ed8` | `#93c5fd` | Text on soft blue surfaces |
| `--bm-bg` | `#f8fafc` | `#0b1120` | Application canvas background |
| `--bm-surface` | `#ffffff` | `#111827` | Cards, headers, tables |
| `--bm-surface-elevated` | `#ffffff` | `#1e293b` | Dialogs & elevated overlays |
| `--bm-surface-muted` | `#f1f5f9` | `#1e293b` | Table headers, secondary buttons, code blocks |
| `--bm-text` | `#1e293b` | `#f1f5f9` | Primary body text & headings |
| `--bm-text-secondary` | `#475569` | `#cbd5e1` | Supporting text |
| `--bm-text-muted` | `#64748b` | `#94a3b8` | Labels, metadata, timestamps |
| `--bm-border` | `#e2e8f0` | `#1e293b` | Card/table dividers |
| `--bm-border-strong` | `#cbd5e1` | `#334155` | Form inputs, outline buttons |
| `--bm-input-bg` | `#ffffff` | `#0f172a` | Input/select/textarea backgrounds |
| `--bm-focus-ring` | `#2563eb` | `#60a5fa` | Keyboard `:focus-visible` ring (2px, 2px offset) |
| `--bm-success` / soft / text | `#16a34a` / `#dcfce7` / `#166534` | `#22c55e` / `rgba(34,197,94,0.16)` / `#86efac` | Active badges, success feedback |
| `--bm-warning` / soft / text | `#d97706` / `#fef3c7` / `#92400e` | `#f59e0b` / `rgba(245,158,11,0.16)` / `#fcd34d` | Provisioning badges, warnings |
| `--bm-danger` / soft / text | `#dc2626` / `#fee2e2` / `#991b1b` | `#ef4444` / `rgba(239,68,68,0.16)` / `#fca5a5` | Destructive buttons, suspended badges, errors |

## 2. Theme Management (`ThemeProvider.tsx`)
- Supports **`light`**, **`dark`**, and **`system`** (default when unset).
- Persists only `billmitra_theme_mode` in `localStorage`.
- An inline pre-paint script in `client/index.html` applies `.dark` before React hydrates to eliminate light/dark flash.
- Switching themes updates `document.documentElement.classList` without touching auth state or dirty forms.
- Application dark mode never dictates printable document output in future rendering phases.

## 3. Typography & Icons
- Primary sans font: **Poppins** (`400`, `500`, `600`, `700`) bundled locally via `@fontsource/poppins` (includes `latin`, `latin-ext`, and `devanagari` subsets).
- System fallbacks: `ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`.
- Icons: lightweight inline SVG components in `client/src/components/ui/Icons.tsx` (`w-4 h-4` inline/compact, `w-5 h-5` navigation; includes `UsersIcon`, `BoxIcon`, `SearchIcon`, and `DocumentIcon` added in Phases 4 & 6).

## 4. Reusable UI Components (`client/src/components/ui/`)
| Component | Purpose | Variants / Behavior |
| --- | --- | --- |
| `Button` | Accessible button with spinner & double-submit prevention | Variants: `primary`, `secondary`, `danger`, `outline`, `ghost`; Sizes: `sm` (`34px`), `md` (`40px`), `lg` (`44px`); `isLoading` |
| `ConfirmDialog` | Modal dialog with focus trap & Escape handling | `primary` / `danger`, restores focus to trigger on close, locks busy dismissal |
| `StatusBadge` | Pill badge for statuses | `success`, `warning`, `danger`, `info`, `neutral` + `toneForBusinessStatus()` |
| `Pagination` | Bounded server-side pagination bar | Page label, optional total, Previous/Next buttons |
| `LoadingState` | Centered spinner + `role="status"` message | Consistent loading presentation |
| `EmptyState` | Title, description, optional CTA action | Distinct from `ErrorState` |
| `ErrorState` | Persistent `role="alert"` error banner with optional Retry | Never replaces failed requests with empty data |
| `PageHeader` | Consistent title, subtitle, and right-aligned actions | Truncates long names cleanly |

## 5. Layout, Navigation & Breakpoints
- Desktop breakpoint: **`lg` (`1024px`)**.
  - **Desktop (`>= 1024px`):** Persistent sticky collapsible left sidebar (`w-64` expanded ↔ `w-[72px]` collapsed; state persisted in `billmitra_sidebar_collapsed`), sticky `h-16` header (`AppHeader`), scrollable main container (`max-w-7xl` admin / `max-w-6xl` business).
  - **Mobile (`< 1024px`):** Sticky `h-16` header with menu button, slide-over `MobileDrawer` (focus trap, Escape close, body scroll lock, closes on navigation/resize >= 1024px, restores focus), and fixed `MobileBottomNav` respecting `env(safe-area-inset-bottom)`. Main content reserves `pb-24` on mobile so fixed bars never cover controls.
- Overflow rule: `overflow-x: clip` on `html, body`; tables wrap inside `overflow-x-auto` containers on desktop and switch to stacked cards on mobile (`md:hidden`).

## 6. Accessibility & Motion Rules
- Explicit `<label htmlFor="...">` on all form controls.
- Visible 2px `:focus-visible` outlines using `--bm-focus-ring`.
- Respects `@media (prefers-reduced-motion: reduce)`.
- Minimum touch target height `>= 40px` for interactive header/nav controls and `44px` for mobile drawer items.
- Do not hijack `Ctrl+S` or other global shortcuts in shell/admin screens.

## 7. Guidelines for Future Modules (Phase 4+)
- Reuse `AdminLayout` / `BusinessLayout`, `PageHeader`, `Button`, `StatusBadge`, `Pagination`, `LoadingState`/`EmptyState`/`ErrorState`, `ConfirmDialog`, and `--bm-*` tokens.
- Keep route-level lazy loading for new feature pages.
- Never add navigation entries pointing to unimplemented pages.
- Store UI preferences (not secrets, passwords, or JWTs) in `localStorage`.
