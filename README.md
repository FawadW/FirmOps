# FirmOps on your own server

The same FirmOps chat, with real logins. The server checks every change against the roles of the person who signed in.

**Status: ready to test with sample data. Not ready for real client or medical records until the list at the end is done.**

## What you need

- A Linux server in your cloud account, with Docker installed
- A web address, such as firmops.yourfirm.com, pointed at that server
- Ports 80 and 443 open

## Set it up

1. Copy this folder to the server and open a terminal in it.
2. Run `cp env.example .env`, then fill in the web address and time zone. Run `openssl rand -base64 32` and paste the result after `BACKUP_KEY=`. Save a second copy of that key in the firm's password manager. AI is optional. To use it, put your own Anthropic API key in this file.
3. Add yourself: `docker compose run --rm firmops node manage.js add`
   It asks for a name, a password and roles, then shows a key for an authenticator app.
4. Start it: `docker compose up -d --build`
5. Open your web address and sign in.

To try it on your own computer first, with Node 22 or later:

    node manage.js add
    LOCAL_TEST=1 node server.js

Then open http://localhost:8080. Never use LOCAL_TEST on a real server. It allows sign-in without an encrypted connection.

## Roles

| Role | Can do |
|---|---|
| timekeeper, legal | Time, case records, chronologies, bill reviews, letters |
| partner | All of that, plus approvals, discounts and demand amounts |
| billing | Invoices, payments, payables, collections |
| trust | Trust deposits, transfers and reconciliation |
| controller | Posting, payables, reports and the general ledger |
| admin | Everything except the attorney's own approvals |

A person can have more than one role. Give `partner` only to attorneys, because it approves letters.

## Bring in a firm's data

1. Sign in as an administrator and type "Set up my own firm".
2. Type "Import our data" and download the blank files. The download has instructions and a small example.
3. Fill in the files from the old system as of one cutover date, normally a month end.
4. Choose all the files at once. FirmOps lists every problem by file and row.
5. Import when every balance agrees, then compare the trial balance, open invoices and trust with the old system.

You can import again until someone records new work. To let people log their own time, put their login email in `timekeepers.csv`, or add it later under Timekeepers.

The import does not cover paid invoices, closed matters, time already billed, invoice numbers with letters, or accounts outside the FirmOps list. Keep the old system available for that history.

## Backups

FirmOps backs up every hour that has new changes. Each backup is encrypted, then read back and rebuilt into working books. A backup that fails that test is thrown away and reported.

It keeps every backup for 2 days, the last one of each day for a month, and the last one of each month for a year. Administrators see the time of the last tested backup under the menu, or a warning.

**Copy them off the server.** A backup on the same disk does not survive losing that disk. The files are encrypted, so a nightly copy to your cloud storage is fine. Set `BACKUP_FOLDER` in `.env` to a folder your copy job can read.

**Keep the key safe.** Without `BACKUP_KEY`, no backup can be opened by anyone.

**Get alerts.** Point an uptime monitor at `https://YOUR-ADDRESS/health/backup`. It answers with an error when changes have gone more than 2 hours without a backup.

Check that the latest backup works, without changing anything:

    docker compose exec firmops node manage.js test-restore

Restore after a disaster:

    docker compose stop firmops
    docker compose run --rm firmops node manage.js restore latest
    docker compose up -d

Restore shows what the backup holds and what newer work would be lost, then asks you to type RESTORE. The files it replaces are kept in the data folder. To restore on a new server, set up FirmOps there with the same `BACKUP_KEY` and put the backup file in the backup folder first.

You can lose up to about an hour of work if the server is destroyed. Practice a restore every quarter.

## Managing people

An administrator types "Show people" in the chat to add someone, change roles, reset a login, or turn one off.

- **Adding someone** gives you a one-time link, good for 3 days. Send it privately. They choose their own password and connect their phone, so you never see either.
- **Lost phone or forgotten password:** choose Reset login. The old password and phone stop working right away.
- **Someone leaves:** choose Turn off. They are signed out within seconds, and everything they recorded stays.
- FirmOps asks for a code from your phone before any of these changes.
- Only an administrator who is also a billing partner can add or change a billing partner. Give your first login both roles.
- Nobody can change their own roles. Everyone can change their own password from the menu.
- "Show the sign-in history" lists recent sign-ins, refused tries and login changes.

If every administrator is locked out, use the server. Put `docker compose exec -it firmops` in front of these:

- `node manage.js add` adds a login
- `node manage.js list` shows every login
- `node manage.js roles EMAIL` changes roles
- `node manage.js password EMAIL` sets a new password
- `node manage.js code EMAIL` makes a new authenticator key
- `node manage.js off EMAIL` turns a login off and ends its session
- `node manage.js check` confirms saved history was not altered

After restoring a backup, logins go back to how they were then. Check "Show people" and turn off anyone who has left since.

## What the server enforces

- A password of 14 or more characters plus an authenticator code at every sign-in
- Lockout for 15 minutes after repeated wrong tries
- Sign-out after 30 minutes without use, and after 12 hours in any case
- Roles, names, dates and times come from the server, not the browser
- Each login receives only the records its roles can open. Billing never receives case records. Timekeepers and paralegals never receive invoices, trust, the ledger, other people's time or other people's rates
- Saved history can be added to but not edited or erased. A changed line stops the server from starting
- A log of sign-ins, refusals and AI use, in `access.jsonl`

## What it does not do yet

- Files on the server are not encrypted by FirmOps. Turn on disk encryption with your cloud provider
- Backups stay on this server until you copy them somewhere else. See Backups
- One server at a time. Two copies must not share the same data
- No single sign-on
- No Gmail link here. That works in the Claude version. This version gives you the email text to copy
- The Docker files have not been run yet. The server itself was tested directly with Node 22
- It has not been tested with years of history or a large number of users
- If two people save at the same moment, the second is asked to repeat the step

## Before real client or medical records

- [ ] An independent security review
- [ ] A signed business associate agreement with your cloud provider
- [ ] The same with your AI provider, or leave AI off. The redaction works by pattern and can miss things
- [ ] Disk encryption, backups copied off the server, a restore practiced on a second server, and server updates
- [ ] A named person who reviews the access log and removes logins when people leave
- [ ] Your attorney's approval of the trust accounting rules for your state
