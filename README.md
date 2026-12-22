# FirmOps

A legal billing and trust accounting prototype that runs inside one chat.
Type a request to log time, draft and approve invoices, post to the general
ledger, pay from trust, or reconcile, then confirm it on a card. Nothing is
recorded until you confirm.

All data is sample data.

## Files

- `index.html`: page and styles
- `app.js`: chat interface
- `engine.js`: accounting rules, role permissions, and all calculations
- `vercel.json`: serves the files as a static site with no build step

## Run it

Open `index.html` in a browser. There is nothing to install.

## Roles

Timekeeper, billing specialist, billing partner, trust accountant, and
controller. Each role can only do its own job, and the engine checks
permissions on every recorded event.

## How requests are read

Inside Claude, a Claude model turns each request into steps, and changes can
be saved. On a standalone site, a built-in parser reads requests instead, and
changes last until the page is closed.
