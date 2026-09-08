# LaundryLoop Centralized QR Prototype

LaundryLoop now includes a small-basic central server, a shared SQLite database, signed machine QR codes, individual device sessions, live updates, and browser notifications.

The dorm layout has also been changed. The previous model was an interactive concept of the idea, but it now contains three floors, matching Old Mains general layout. Since I am not a boarder anymore, I will assume that each floor has two washers and two dryers, for twelve machines total. Machine identifiers encode the floor: `W101` is Washer 01 on Grace Hall, and `D302` is Dryer 02 on Green Hall. 

##Project files
- `index-advanced.html` - website backbone
- `style.css`- protecting the "red-and-black" responsive design
- `app.js` - machine selection, scanning, timer, and notification interface
---
*API, server, Web Push, live updates, database access, QR labels, and `.db` files in development....*

## Run locally
IN DEVELOPMENT
