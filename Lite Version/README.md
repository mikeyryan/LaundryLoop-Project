# LaundryLoop Lite Version

This will be the finalized version of LaundryLoop and will be deployed at the end of October. It keeps the red-black interface and offers two ways to begin:

1. Scan the QR label attached to a machine
2. Select a floor and machine manually.

Each device may have no more than two sessions at once. Fixed bugs on selected machine changes from **Available** to **In progress**, then to **Finished** when the timer ends.

## Main files

- `dist/index.html` — page structure
- `dist/styles.css` — responsive visual design
- `dist/app.js` — selection, QR scanning, two-session limit, and timers
- `dist/qr-labels/index.html` — printable label sheet
- `dist/qr-labels/*.svg` — the twelve machine QR codes
- `.openai/hosting.json` — website publishing configuration
- `work/serve.mjs` — small local preview server
- `work/generate-qr.mjs` — recreates labels for the hosted address
