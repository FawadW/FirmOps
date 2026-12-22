# FirmOps

A legal billing / account-management prototype: client & matter management,
trust accounting, a General Ledger with double-entry postings, time & cost
entry, and a chat-driven billing assistant.

This is a static, front-end-only app — all data lives in React state and
resets on page reload. There's no backend or database yet.

## Run it locally

Requires [Node.js](https://nodejs.org) 18+.

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually `http://localhost:5173`).

## Build for production

```bash
npm run build
```

This outputs a static site to `dist/`. Preview it locally with:

```bash
npm run preview
```

## Deploy

`dist/` is a plain static site, so any static host works:

- **Vercel**: `npx vercel` from this folder, or connect the repo in the
  Vercel dashboard (framework preset: Vite).
- **Netlify**: drag-and-drop the `dist/` folder onto
  [app.netlify.com/drop](https://app.netlify.com/drop), or connect the repo
  (build command `npm run build`, publish directory `dist`).
- **GitHub Pages**: push this folder to a repo, then use
  `vite.config.js`'s `base` option if it's not served from the domain root,
  and deploy `dist/` via GitHub Actions or `gh-pages`.

## Project structure

```
firmops-app/
├── index.html            # HTML entry point
├── package.json
├── vite.config.js
├── tailwind.config.js
├── postcss.config.js
└── src/
    ├── main.jsx           # React root
    ├── index.css          # Tailwind + font imports
    └── App.jsx            # The entire app (single component)
```

## Note on the Billing Assistant

The chat search box in the Billing page tries a live call to Claude
(`api.anthropic.com`) for natural-language search/edit/invoice-generation
parsing. That call was made available inside the Claude.ai artifact
environment specifically — once this is deployed as a standalone site, that
request will fail (no API key, CORS), and the app **automatically falls
back** to a built-in keyword parser (see `localAssistant` in `App.jsx`), so
the assistant keeps working without any changes needed.

If you want the real Claude-powered version once deployed, you'll need to:
1. Get an API key from the [Claude Platform](https://console.anthropic.com).
2. Add a small backend/serverless function (e.g. a Vercel Edge Function) that
   holds the key and proxies the request — never ship an API key in
   client-side code.
3. Point the `fetch(...)` call in `App.jsx`'s `sendChatMessage` at your proxy
   endpoint instead of `api.anthropic.com` directly.

## Persisting data

Right now all client/matter/invoice/ledger data is seeded in `App.jsx` and
kept in memory only. To make it persistent you'd add a backend (or a
service like Supabase/Firebase) and replace the `useState` calls that hold
`clients`, `invoices`, and `glEntries` with data fetched from it.
