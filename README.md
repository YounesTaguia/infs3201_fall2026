# INFS3201 Assignment 4 — Laundry System

**Younes Taguia — 60105831**

Node.js, Express, Handlebars and MongoDB Atlas. The project provides customer and shop logins, MongoDB-backed sliding sessions (10 minutes), customer-only order history, shop-wide order management, phone-number customer lookup, and restricted staff operations.

## Installation

1. Use a current Node.js version compatible with the versions in `package-lock.json` (Node.js 22.22.2 or newer is recommended).
2. Run `npm ci`.
3. Copy `.env.example` to `.env` and replace `CONNECTION_STRING` with **your MongoDB Atlas application database-user URI**; do not use your email account password. Never commit or submit `.env`.
4. The MongoDB Atlas database `infs3201_fall2026` must already have populated `customers`, `services`, and `orders` collections from Assignment 3.
5. Back up these three collections. If they still contain custom IDs such as `customerId: "C001"`, run `node db_transform.js` **once**. If they are already converted, **do not run this script**.
6. Run `node db_add_users.js` to add course demonstration login accounts. Confirm matching customer emails and review `users.md`; it does not create missing customers.
7. Run `node db_check.js` to report collection counts and detect unconverted order references.
8. Run `npm start`, then visit `http://localhost:8000/login`.

## Main pages

- `/login` — sign in as customer or staff
- `/customer-dashboard` — customer orders only
- `/staff-dashboard` — all orders, visible only to staff
- `/customer` — phone-number lookup, visible only to staff
- `/update-status?order=...` — staff-only status update
- `/services` — service listing with role-appropriate navigation
- `/logout` — clears the session

## Notes

MongoDB-backed sessions use `cookie-parser`, not `express-session`. The password field is plain text only because the assignment explicitly requires it; do not deploy this sample system publicly with real passwords. `db_transform.js` is a one-time migration utility. `db_add_users.js` is a demonstration-account setup utility.

## Submission

Submit a ZIP containing JavaScript, templates, external CSS, `package.json`, `package-lock.json`, `.gitignore`, `.env.example`, `db_conversion.md`, `db_transform.js`, and `users.md`. Exclude `.env` and `node_modules`. Separately include the private GitHub repository URL in D2L comments, ensure the instructor has access, and create the required GitHub release **Assignment 4**. The GitHub repository is `https://github.com/YounesTaguia/infs3201_fall2026`.
