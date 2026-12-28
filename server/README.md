# BillMitra Server

Express + TypeScript + MongoDB backend for BillMitra.

## Structure

```text
server/
├── src/
│   ├── config/        # Environment validation & MongoDB connection
│   ├── controllers/   # HTTP request/response handlers
│   ├── middlewares/   # JWT auth & centralized error handler
│   ├── models/        # Mongoose User & Invoice schemas
│   ├── routes/        # Express route definitions
│   ├── scripts/       # Local CLI helpers (list-users, reset-password)
│   ├── services/      # Business logic & database operations
│   ├── utils/         # HttpError, invoice helpers, Puppeteer PDF generator
│   ├── validators/    # Input & ID validation
│   ├── app.ts         # Express app setup
│   └── server.ts      # Database connection & HTTP server bootstrap
├── uploads/           # Generated invoice PDFs (ignored by git)
├── .env.example
├── nodemon.json
├── package.json
└── tsconfig.json
```

## Setup

1. Ensure MongoDB is running locally or configure `MONGO_URI` in `.env`.
2. Copy `.env.example` to `.env` and set a strong `JWT_SECRET`.
3. Install dependencies and start dev server:

```powershell
npm install
npm run dev
```

## Scripts

- `npm run dev` – start dev server with nodemon (`src/server.ts`)
- `npm run build` – compile TypeScript to `dist/`
- `npm start` – run compiled server (`dist/server.js`)
- `npm run typecheck` – run TypeScript type check
- `npm run list-users` – list account emails in MongoDB
- `npm run reset-password -- <email> <newPassword>` – reset password in MongoDB

For full API and architecture details, see `../docs/API_REFERENCE.md` and `../docs/ARCHITECTURE.md`.
