# BillMitra — Database Schema

## 1. Database Technology
- **Database:** MongoDB
- **ODM:** Mongoose `^7.4.0`
- **Connection helper:** `server/src/config/db.ts` (`connectDB(mongoUri)`)
- **Configuration:** Loaded via `MONGO_URI` in `server/src/config/env.ts` (defaults to `mongodb://localhost:27017/billmitra` if unset; credentials are never stored in code or documentation).
- **Migrations:** No formal migration tool (Mongoose schema-based evolution). Collection names follow Mongoose's default lowercase pluralization: `users` and `invoices`.

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ INVOICES : owns

    USERS {
        ObjectId _id PK
        string name
        string email UK "required, lowercase, trimmed"
        string passwordHash "required (bcrypt hash)"
        Date createdAt
        Date updatedAt
    }

    INVOICES {
        ObjectId _id PK
        ObjectId user FK "required, indexed, ref User"
        string invoiceNumber
        string companyName
        string companyLogo "optional (data URL or http/https URL)"
        string signature "optional (data URL or http/https URL)"
        string customerName
        string customerAddress
        LineItem[] items "embedded subdocument array (_id disabled)"
        number taxRate "min 0, default 0"
        number amount "min 0, default 0 (subtotal + taxAmount)"
        number taxAmount "min 0, default 0"
        string date "YYYY-MM-DD string"
        string fileLink "optional PDF download URL"
        Date createdAt
        Date updatedAt
    }

    LINE_ITEM {
        string name "default ''"
        number quantity "min 0, default 1"
        number price "min 0, default 0"
    }

    INVOICES ||--o{ LINE_ITEM : embeds
```

## 3. Collection: `users`
Source: `server/src/models/User.ts` (`User` model)

| Field | Type | Required | Constraints / Modifiers | Default | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | `ObjectId` | Auto | Primary key | Auto-generated | Unique user identifier |
| `name` | `String` | No | `trim: true` | `""` | Optional display name |
| `email` | `String` | Yes | `unique: true`, `lowercase: true`, `trim: true` | — | Login email address |
| `passwordHash` | `String` | Yes | Stored as `bcryptjs` hash (10 salt rounds) | — | Never returned by `/auth/me` or serialized auth responses |
| `createdAt` | `Date` | Auto | `timestamps: true` | Auto | Record creation timestamp |
| `updatedAt` | `Date` | Auto | `timestamps: true` | Auto | Last update timestamp |

### Indexes (`users`)
- `_id` (default unique index)
- `email` (unique index)

## 4. Collection: `invoices`
Source: `server/src/models/Invoice.ts` (`Invoice` model)

| Field | Type | Required | Constraints / Modifiers | Default | Description |
| --- | --- | --- | --- | --- | --- |
| `_id` | `ObjectId` | Auto | Primary key | Auto-generated | Unique invoice identifier |
| `user` | `ObjectId` | Yes | `ref: 'User'`, `index: true` | — | Owner user ID (enforced on all invoice queries/mutations) |
| `invoiceNumber` | `String` | No | `trim: true` | `""` | Display invoice identifier (e.g., `INV-001`) |
| `companyName` | `String` | No | `trim: true` | `""` | Issuer company name |
| `companyLogo` | `String` | No | Sanitized to `data:image/`, `https://`, or `http://` | `undefined` | Optional company logo |
| `signature` | `String` | No | Sanitized to `data:image/`, `https://`, or `http://` | `undefined` | Optional authorized e-signature |
| `customerName` | `String` | No | `trim: true` | `""` | Recipient name |
| `customerAddress` | `String` | No | — | `""` | Multi-line recipient address |
| `items` | `LineItem[]` | No | Embedded subdocument array (`_id: false`) | `[]` | Billed line items |
| `taxRate` | `Number` | No | `min: 0` | `0` | Tax percentage |
| `amount` | `Number` | No | `min: 0` | `0` | Grand total (`subtotal + taxAmount`), calculated server-side |
| `taxAmount` | `Number` | No | `min: 0` | `0` | Computed tax value, calculated server-side |
| `date` | `String` | No | Stored as ISO date string (`YYYY-MM-DD`) | `""` | Invoice date |
| `fileLink` | `String` | No | Set after PDF generation | `undefined` | URL pointing to `/invoice/:id/pdf` |
| `createdAt` | `Date` | Auto | `timestamps: true` | Auto | Creation timestamp (used for descending sort in `GET /invoice/all`) |
| `updatedAt` | `Date` | Auto | `timestamps: true` | Auto | Last update timestamp |

### Embedded Subschema: `LineItem` (`_id: false`)
| Field | Type | Required | Constraints | Default | Description |
| --- | --- | --- | --- | --- | --- |
| `name` | `String` | No | Trimmed in sanitizer | `""` | Line item description |
| `quantity` | `Number` | No | `min: 0` | `1` | Quantity |
| `price` | `Number` | No | `min: 0` | `0` | Unit price |

### Indexes (`invoices`)
- `_id` (default unique index)
- `user` (non-unique index for per-user listing)

### Notable Constraints & Gaps
- `invoiceNumber` is **not** uniquely indexed per user at the database level; duplicate detection is currently handled only in the client UI (`useInvoices.ts`).
- `companyLogo` and `signature` are stored directly in MongoDB documents (subject to Express `10mb` JSON body limit and MongoDB's 16 MB BSON document limit).
- Deleting a `User` does not automatically cascade-delete associated `Invoice` documents (no user deletion endpoint exists).
- Older invoices created before `companyLogo` and `signature` were added to the schema simply have those fields absent (`undefined`).
