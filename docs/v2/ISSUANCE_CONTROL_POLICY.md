# BillMitra V2 — Issuance Control Policy (Phase 10.1)

## Structure (`server/src/domain/documents/issuance/issuanceControl.ts`)
```ts
{
  realIssuanceEnabled: false,      // Highest-level global master lock
  documentIssuance: {
    gstInvoice: false,
    nonGstInvoice: false,
    quotation: false,
    challan: false,
  },
  sandboxMode: false,              // True ONLY in isolated local sandbox entrypoint
}
```

## Non-Negotiable Fail-Closed Rules
1. **Global master lock wins:** When `realIssuanceEnabled !== true`, all four document categories are rejected with `HTTP 503 REAL_ISSUANCE_DISABLED` before any database write or sequence allocation.
2. **Missing/malformed config fails closed:** Non-object configs, missing keys, or non-boolean values evaluate to `false`.
3. **Server-only authority:** `issuanceControl` and `sandboxMode` are injected strictly from trusted server code (`app.ts` defaults to `LOCKED_ISSUANCE_CONFIG`). No HTTP header, query parameter, cookie, request body field, or Business Owner setting can activate issuance.
4. **Cross-type enforcement:** `POST /api/v2/documents/:id/issue?type=<type>` rejects type mismatches with `404`.
5. **Minimal read-only exposure:** `GET /api/v2/documents/config` returns only boolean capabilities (`realIssuanceEnabled`, `documentIssuance`, `sandboxMode`); no secrets or internal environment settings are exposed.

## Current Status
- **Normal development (`billmitra`):** ALL flags `false`.
- **Production build:** ALL flags `false`.
- **Required future gates before enabling real issuance:**
  - Qualified GST statutory compliance review & sign-off (Phase 12 gate).
  - Owner manual browser acceptance of sandbox lifecycle QA.
  - Explicit written owner activation approval per document category.
