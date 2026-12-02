# CRDB Direct Debit Frontend

React + Vite + Tailwind single-page frontend for CRDB Direct Debit mock dashboard.

## Scripts

- `npm run dev` - start dev server
- `npm run build` - build for production
- `npm run preview` - preview build

## Install and build

Requires Node.js `^20.19.0 || >=22.12.0` (see `engines` in `package.json`; `.nvmrc` pins 22).
`node_modules/` and `dist/` are generated and are not tracked in Git. The lockfile is the
source of truth, so install with `npm ci` (never `npm install`) on the server:

```
npm ci
npm run build   # outputs to dist/, served by the backend/nginx
```

`.env.production` holds only the public `VITE_API_BASE_URL`; never put secrets in `VITE_*` variables.

The `overrides` in `package.json` pin patched transitive versions (`uuid`, and `glob` inside
`workbox-build`). Re-check `npm audit` before removing them.

## Collection Reports

Office Reports includes Monthly Collection, Collection Exceptions, and Period
Collection. All payment reporting uses the shared 19th-to-18th business month;
mandate start dates determine schedules and cohort groups, not payment windows.

Collection Exceptions includes account numbers, missed/partial deductions,
repeated incomplete cycles, and late settlements. Period Collection separates
opening arrears, scheduled amounts, prepaid amounts, current dues, collections,
advances, and remaining obligations. Both new reports support branch/search
filters and Excel export and require the backend's `reports.read` permission.

Build verification: `npm run build`.

Browser verification: with Playwright and Chromium installed and the frontend
running, execute `node scripts/test-collection-reports.mjs`. This uses sample
API responses, not live customer data. Set `PLAYWRIGHT_MODULE` to an external
Playwright `index.mjs` when it is not installed in this project, and optionally
set `REPORT_TEST_URL` for a non-default preview URL.
