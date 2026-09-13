# LaundryLoop Centralized QR Prototype

LaundryLoop now includes a small-basic central server, a shared SQLite database, signed machine QR codes, individual device sessions, live updates, and browser notifications.

The dorm layout has also been changed. The previous model was an interactive concept of the idea, but it now contains three floors, matching Old Mains general layout. Since I am not a boarder anymore, I will assume that each floor has two washers and two dryers, for twelve machines total. Machine identifiers encode the floor: `W101` is Washer 01 on Grace Hall, and `D302` is Dryer 02 on Green Hall. 

##Project files
- `index-advanced.html` - website backbone
- `style.css`- protecting the "red-and-black" responsive design
- `app.js` - machine selection, scanning, timer, and notification interface
- `server.mjs` - central API, signed-token verification, Web Push, live updates, and database access
- `manifest.webmanifest` - makes LaundryLoop installable as a web app
- `service-worker.js` receives private completion notifications after the site closes
- `scripts/generate-qr.mjs` creates one signed QR label per machine
- `qr-labels-three floor/print.html` - printable twelve-label sheet grouped by halls
- `data/laundryloop-three-floor.db` - created automaticaly when the server starts

## Run Locally
1. Install the project packages with `pnpm install`.
2. Copy `.env.example` to `.env` and replace `QR_SECRET`.
3. Run `pnpm start`.
4. Open `https://localhost:8787`

Do not open `index.html` directly. Shared sessions require the server. 

## Generate machine labels

Set both values before generating the final labels:
- `APP_BASE_URL` - the public HTTPS address of the deployed website
- `QR_SECRET` - The same long secret used by the server

Then run `pnpm run generate-qr`. The twelve SVG files and their manifest appear in 
`qr-labels-three-floor/`. Open `qr-labels-three-floor/print.html` through the server to print them. 

Each QR contains a URL shaped like:

`https://your-school.example/?machine=W01&token=v1.signed-value`

The token is signed, not encrypted. That is the correct model here: the machine ID is not secret, but the server must be able to reject invented or modified QR links. No student identity is stored inside a QR code.

## How individual sessions work

The browser creates a random device identifier and keeps it on that device. When a student scans a valid machine label and starts a cycle, the server associates that session with the device identifier. Other students see that the machine is occupied, but do not see a name, room number, or device identifier.

The server stores a separate Push API subscription for each anonymous device. When a session finishes, it sends the notification only to the device that owns that session. Expired subscriptions are removed automatically.

For local development, the server creates and remembers a development VAPID key pair. Before deployment, generate permanent keys with `pnpm exec web-push generate-vapid-keys` and place them in `.env` or the hosting provider's secret settings. Never commit the private key.

On iPhone and iPad, students must add LaundryLoop to the Home Screen and then enable notifications from the installed app. The deployed site must use HTTPS.

## Before a real dorm deployment

This is a functional pilot prototype, not a completed school production system. A real deployment should add:

1. HTTPS and a strong private `QR_SECRET`
2. School-approved hosting and privacy review
3. A notification-permission explanation approved by the school
4. Staff authentication for resolving machine reports
5. Rate limiting and misuse monitoring
6. A short automatic retention period for sessions and device identifiers
7. Backups and an emergency method for dorm staff to clear incorrect machine states

Avoid collecting student names, dorm room numbers, or schedules unless the school determines they are truly necessary.
