# INFS3201 Assignment 3 — Laundry Order Management

Node.js, Express, Handlebars and the official MongoDB driver. The application uses a three-layer structure:

- `app.js` handles HTTP requests and renders pages.
- `business.js` provides customer, order, and pricing logic.
- `persistence.js` is the only module that accesses MongoDB.

## Setup

1. Run `npm install` in this folder.
2. Copy `.env.example` to `.env`.
3. Replace the `MONGODB_URI` placeholder in `.env` with your own Atlas URI. Never commit `.env` to GitHub.
4. In MongoDB Atlas, use database `infs3201_fall2026` and collections `customers`, `services`, and `orders`. Populate them with the course-provided data if they are empty.
5. Run `npm start` and browse to `http://localhost:3000`.

### Pages

- `/` — Home and navigation
- `/services` — Laundry service list
- `/customer` — Customer lookup by customer ID, including that customer's orders
- `/orders` — All orders and status links
- `/orders/:orderId/status` — Update an order's status through a form

Status progression follows `Received → Washing → Ready → Delivered`. Invalid or backwards updates are rejected. After a successful update the browser redirects to the orders page.

### MongoDB indexes

Create and verify the following ascending indexes using MongoDB Compass or Atlas:

| Collection | Field | Direction |
| --- | --- | --- |
| `customers` | `customerId` | Ascending |
| `services` | `serviceId` | Ascending |
| `orders` | `orderId` | Ascending |
| `orders` | `customerId` | Ascending |

### Final submission reminders

- Keep `.env` and `node_modules` out of the submitted ZIP and Git repository.
- Push your local work to your own private GitHub repository.
- Check your course requirements for the required commit history, `Assignment 3` tag/release, instructor collaborator, and D2L submission link.
- The project folder alone does not create the MongoDB indexes, GitHub history, or D2L submission.
