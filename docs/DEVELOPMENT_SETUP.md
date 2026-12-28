# BillMitra — Development Setup

## 1. System Requirements
- **Node.js:** v18+ (verified on v22.20.0)
- **npm:** v9+ (verified on v10.9.3)
- **MongoDB:** Local MongoDB Community Server or MongoDB Atlas cluster
- **Browser (for server-side PDF):** Google Chrome or Microsoft Edge installed locally (or Puppeteer's managed Chromium via `npx puppeteer browsers install chrome` or `PUPPETEER_EXECUTABLE_PATH`)

## 2. Dependency Installation

From the repository root:
```powershell
npm run install:all
```

Or individually:
```powershell
npm install
npm --prefix client install
npm --prefix server install
```

## 3. Environment Variables

> Never commit private `.env` or `.env.local` files containing real secrets.

### Client (`client/.env.local`)
Copy `client/.env.example` to `client/.env.local`:
| Variable | Purpose | Local Example |
| --- | --- | --- |
| `VITE_API_URL` | Base URL of the BillMitra backend API (no trailing slash needed) | `http://localhost:5000` |

### Server (`server/.env`)
Copy `server/.env.example` to `server/.env`:
| Variable | Purpose | Notes |
| --- | --- | --- |
| `MONGO_URI` | MongoDB connection URI | Default fallback: `mongodb://localhost:27017/billmitra` |
| `JWT_SECRET` | Secret key used to sign/verify JWTs | **Required in production**; change from placeholder before deploying |
| `PORT` | HTTP port for the Express server | Default fallback: `5000` |
| `CLIENT_URL` | Allowed CORS origin(s), comma-separated | Always merged with `http://localhost:3000`, `http://localhost:5173`, `https://billmitra.onrender.com` |
| `NODE_ENV` | Runtime mode (`development` or `production`) | Production enforces non-empty, non-placeholder `JWT_SECRET` |
| `PUPPETEER_EXECUTABLE_PATH` | Optional path to Chrome/Chromium executable | Optional; auto-detected if unset |

## 4. Database Setup
Ensure MongoDB is running locally:
```powershell
# Windows PowerShell check
Get-Service -Name "*mongo*"
```
Default database name is `billmitra`; Mongoose automatically creates the `users` and `invoices` collections and indexes on first write.

## 5. Development Commands

Run both client and server simultaneously from the root:
```powershell
npm run dev
```
- Client runs at: `http://localhost:3000`
- Server runs at: `http://localhost:5000`

Run separately:
```powershell
npm run dev:client
npm run dev:server
```

## 6. Type Checking & Production Builds
From the root:
```powershell
npm run typecheck          # Checks both client and server
npm run typecheck:client
npm run typecheck:server

npm run build              # Builds both client (client/dist) and server (server/dist)
npm run build:client
npm run build:server
```

Start compiled server in production mode:
```powershell
cd server
npm start                  # Runs node dist/server.js
```

## 7. Local Account Recovery Scripts
Run from `server/` (or via `npm --prefix server run ...`):
```powershell
cd server
npm run list-users
npm run reset-password -- user@example.com NewSecurePass123
```

## 8. Deployment Notes
- **Frontend (Static Hosting — e.g., Render Static Site / Vercel / Netlify):**
  - Root directory: `client`
  - Build command: `npm run build`
  - Publish directory: `dist`
  - Environment variable: `VITE_API_URL=<deployed-backend-url>`
- **Backend (Node Service — e.g., Render Web Service):**
  - Root directory: `server`
  - Build command: `npm install && npm run build`
  - Start command: `npm start`
  - Environment variables: `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`, optional `PUPPETEER_EXECUTABLE_PATH`.
  - Note: On ephemeral filesystems, PDFs written to `server/uploads/` are lost on redeploy, though `GET /invoice/:id/pdf` regenerates them on demand if Chrome/Chromium is available.

## 9. Troubleshooting
| Problem | Cause & Solution |
| --- | --- |
| Signup/Login hangs or times out | Check `client/.env.local` `VITE_API_URL` points to a running server (`http://localhost:5000` locally; Render free tier may sleep or be down). |
| `MongoDB connection error` | Start local MongoDB service or verify `MONGO_URI` in `server/.env`. |
| `CORS blocked for origin` | Add the exact frontend origin to `CLIENT_URL` in `server/.env`. |
| `Could not find Chrome` during server PDF | Install Google Chrome/Edge, run `npx puppeteer browsers install chrome` inside `server/`, or set `PUPPETEER_EXECUTABLE_PATH`. |
| `PDF library failed to load` in client | Client `jsPDF` is loaded via CDN in `client/index.html`; verify internet connectivity. |
| Port `3000` or `5000` already in use | Stop any previously running Vite/nodemon process before running `npm run dev`. |
| `JWT_SECRET environment variable must be set` | Set a strong `JWT_SECRET` in `server/.env` when `NODE_ENV=production`. |
