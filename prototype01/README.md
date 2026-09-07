# LaundryLoop Interactive Prototype

Open `index.html` in a browser. The tree application files are intentionally separated:
- `index.html` contains the page structure and accessible labels.
- `style.css` contains the red-and-black distinctive *Pennington Pride* color design and responsive rules.
- `app.js` contains the machine data, timers, filters, reports, notifications, and local persistence.

## What works in this prototype
- Machine filtering and detail views
- 30, 45, and 60 minute sessions
- Countdown and progress that survive page refreshes
- Demo completion and collection flow
- Local browser-notification requests
- Machine issue reporting
- Quiet-hours messaging based on local time
- Direct machine links such as `index.html?machine=W03`
- Mobile layouts down to 320px

## Important production limitation
This version stores data in the browser using `localStorage`. That is useful for testing one student's experience, but it does not synchronize between students or devices.

Before a real dorm pilot, replace the local data layer with a school-approved backend that provides:
1. Shared real-time machine state
2. Anonymous session identifiers with expiration
3. Staff-only issue resolution
4. Rate limiting so students cannot repeatedly claim machines
5. Push notifications through an approved service
6. A clear privacy policy and short data-retention period

QR stickers should link to each machine's public URL, for example:
`https://tps.example/laundry?machine=W03`

## Next Step
For Prototype02, I will be adding unique and signed QR codes - one per washer or dryer
- QR links open the corresponding machine automatically
- Invalid or modified QR tokens are rejected
- A shared machine status stored in central SQLite database using JavaScript
- A variety of sessions belongs anonymously to student's device
- A live countdown and shared availability updates
- An individual completion notificiation while the site remains open.
- A built-in camera scanner with pasted-link fallback.
- Printing some printable QR label sheets and see if it works
- Machine issue reporting
