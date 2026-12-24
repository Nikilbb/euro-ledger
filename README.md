# Euro Ledger

A clean, minimal Euro (`€`) personal expense tracker built with React, TypeScript, Tailwind CSS, Recharts, Tesseract.js (browser OCR), and Firebase Auth + Cloud Firestore. Installable as a mobile web app (PWA) on both Android and iPhone.

## Features

- **Income & Expense Logging** — Log expenses and income with European categories, customizable payment methods (`Card`, `Bank Transfer (SEPA)`, `Cash`, `UPI`, `Digital Wallet`), dates, and notes. Press `N` for quick add.
- **Monthly Budgets & Limit Alerts** — Set an overall monthly budget and per-category limits (recurring default or single-month overrides). Get banner alerts, modal impact warnings, and toast notifications when approaching (configurable `70%–90%`) or exceeding `100%`.
- **Charts & Monthly Summaries** — Net cashflow KPI strip, cumulative daily spending vs. budget pace chart, category breakdown donut, 6-month income vs. expenses trend, and payment-method share bars.
- **Multi-Receipt Photo Scanning (Free Browser OCR)** — Upload up to 30 receipt photos at once. Tesseract.js runs entirely in the browser (no vision API key needed) to extract total `€` amounts, dates, merchants, and suggested categories alongside zoomable thumbnails and a live combined total.
- **Batch Entry & Paste List** — Add up to 50 entries in a spreadsheet-style editor or paste plain lines (e.g., `12.50 Coffee`, `42,90 Lidl`, `+3250 Salary`) with live Expense, Income, and Net totals.
- **CSV Import & Export** — Drag-and-drop CSV import with auto-detected column mapping, European decimal support (`12,50` / `1.234,50`), `+/-` sign inference, duplicate skipping, and one-click RFC 4180 CSV export.
- **Installable Mobile App (PWA)** — Includes manifest, custom icons, and app-shell service worker for full-screen home-screen installation on Android (Chrome) and iPhone (Safari).
- **Per-User Cloud Sync** — Google Sign-In keeps each user's data isolated with strict owner-only Firestore security rules.

## Project Structure

```text
├── public/                     # PWA manifest, service worker, and icons
├── src/
│   ├── components/             # Overview, Ledger, Budgets, Settings, and modals
│   ├── lib/                    # Formatting, CSV import/export, OCR parser, constants
│   ├── App.tsx                 # Auth-gated real-time state and batch handlers
│   ├── firebase.ts             # Firebase Web SDK initialization & error helpers
│   └── types.ts                # Shared TypeScript data models
├── firebase-blueprint.json     # Firestore data model schema
├── firestore.rules             # Owner-isolated Cloud Firestore security rules
├── firebase-applet-config.example.json
└── server.js                   # Lightweight Express static server for Cloud Run
```

## Getting Started (Deploy Your Own Copy)

### 1. Set up Firebase & Firestore

1. Create a Google Cloud / Firebase project.
2. Register a **Web App** in Firebase and copy its SDK config values.
3. Enable **Google Sign-In** under Firebase Authentication and add `localhost` (plus your deployed domain) as authorized domains.
4. Create a named **Firestore database** (e.g., `euro-ledger-db`).
5. Copy the example config and fill in your project values:

   ```bash
   cp firebase-applet-config.example.json firebase-applet-config.json
   ```

   *(Note: `firebase-applet-config.json` is gitignored so personal project IDs are not committed publicly.)*

6. Deploy the security rules from `firestore.rules` to your database:

   ```bash
   gcloud alpha firebase security-rules release "cloud.firestore/euro-ledger-db" \
     --source=firestore.rules \
     --project=YOUR_PROJECT_ID
   ```

### 2. Run Locally

```bash
npm install   # or bun install
npm run dev   # starts Vite dev server on http://localhost:5173
```

To build and test the production server:

```bash
npm run build
npm start     # serves dist/ on http://localhost:8080
```

### 3. Deploy to Google Cloud Run

After running `npm run build` (and optionally pruning devDependencies since frontend code is bundled into `dist/`):

```bash
gcloud alpha run deploy euro-ledger \
  --project=YOUR_PROJECT_ID \
  --source . \
  --no-build \
  --base-image=nodejs22 \
  --run-upload \
  --region=europe-west2 \
  --allow-unauthenticated
```

After deploying, make sure your Cloud Run service URL is added to your Firebase Authentication authorized domains.

## Install on Your Phone

- **Android (Chrome):** Open your deployed link → tap **⋮** → **Install app** (or **Add to Home screen**).
- **iPhone (Safari):** Open your deployed link → tap **Share** → **Add to Home Screen**.

## Security Rules

Review and verify `firestore.rules` before broadly sharing your deployment. Every collection (`/transactions`, `/budgets`, `/preferences`) is strictly scoped to the authenticated owner (`ownerId == request.auth.uid`) with schema validation, integer Euro-cent bounds, immutable attribution fields, and server timestamps.

## License

[MIT](LICENSE)
