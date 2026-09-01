# 🚀 LaundryLoop MVP

## What is an MVP?

MVP stands for Minimum Viable Product.

The goal is not to build every possible LaundryLoop feature.

The goal is to build the smallest version capable of testing whether the core idea works.

---

# Core Hypothesis

LaundryLoop is based on the following hypothesis:

> Boarding students will scan a QR code when starting laundry if doing so gives them useful reminders and machine availability information.

---

# MVP User Flow

## Step 1 — Scan

Student scans the QR code attached to a machine.

Example:

laundryloop.app/machine/W03

---

## Step 2 — Machine Page

LaundryLoop displays:

Washer 03

Status: Available

Cycle:

[30 minutes]

[45 minutes]

[60 minutes]

[Start Laundry]

---

## Step 3 — Session

After starting:

Washer 03

Status: In Use

Estimated Remaining:

42 minutes

Estimated Completion:

8:32 PM

---

## Step 4 — Completion

When the estimated cycle ends:

Washer 03

Status:

Estimated Finished

The student should receive a reminder.

---

## Step 5 — Collection

Student returns and selects:

[I've Collected My Laundry]

LaundryLoop changes the machine back to:

Available

---

# Required Features

## Priority 1 — Essential

- [ ] QR identification
- [ ] Machine pages
- [ ] Start session
- [ ] Timer
- [ ] Estimated finish time
- [ ] Machine status
- [ ] Collect laundry
- [ ] Central dashboard

## Priority 2 — Important

- [ ] Mobile responsive interface
- [ ] Session expiration
- [ ] Basic error handling
- [ ] Multiple machines
- [ ] Washer/dryer distinction

## Priority 3 — Later

- [ ] Notifications
- [ ] User accounts
- [ ] School login
- [ ] Analytics
- [ ] Queues
- [ ] Predictions
- [ ] Sensors

---

# What NOT to Build Yet

Do not build features simply because they sound interesting.

The first prototype does NOT need:

- AI
- Machine learning
- Native iOS app
- Native Android app
- Physical sensors
- Complicated administrator dashboards
- Payment systems
- Social features

These features can be considered after validating the basic system.

---

# MVP Success Criteria

The MVP should help answer:

1. Do students scan the QR codes?
2. Do students start sessions correctly?
3. Do reminders help students return?
4. Does LaundryLoop reduce forgotten laundry?
5. Do students check machine availability remotely?
6. Do students want to continue using the system?

---

# MVP Philosophy

> Build → Test → Measure → Learn → Improve

Do not assume LaundryLoop works.

Test whether it works.
