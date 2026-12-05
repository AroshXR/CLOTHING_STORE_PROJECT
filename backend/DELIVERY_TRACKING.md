# Delivery and collection tracking

Admins arrange shipments at `/admin/deliveries` using the **Awaiting arrangement** tab. Select whole order lines from the same checkout; multiple shipments may reference different lines in that checkout. Rental collections are separate and grouped only for the same outfit owner. Each order line belongs to one tracking record. Partial-quantity splitting and courier API synchronization are outside this version.

Customers open **My deliveries** at `/deliveries`, or **Track order** under their account's orders. An unassigned order displays its recorded preparation state until an admin arranges tracking. Existing orders are retained; historical courier events are never fabricated. Customer detail pages refresh every 30 seconds while visible. Administrators use explicit refresh to protect edits in progress.

## States and existing order behavior

- Delivery: preparing → ready for dispatch → dispatched → out for delivery → delivered. Delays, failed attempts, retries, and return to sender have separate states. Exceptions require a customer-facing explanation and next action.
- Collection: preparing → ready for collection → collected. Rental collections also support returned.
- Custom clothing must complete production before readiness/handover. Production controls stop at completed; delivery tracking records handover and synchronizes the production history.
- Verified PayHere settlement is required before readiness, dispatch, or customer handover. Physical return/exception updates remain recordable after a chargeback for reconciliation. Cash payment is recorded separately using existing payment controls. Delivery never marks an invoice paid, and recording rental cash receipt preserves tracked handover state.
- Cancelling a pending checkout cancels its tracking preparation in the same transaction as stock release. Existing production/payment cancellation restrictions still apply. Once handover has been recorded, status corrections cannot make the shipment eligible for stock-release cancellation. Returned stock/refunds require the store's separate reconciliation process.

## Collections and permissions

`deliveries`: reference, customerId, paymentId, orderIds, mode, rental, recipient snapshot, status, courier, trackingNumber, estimatedDate, handedOverAt, deliveredAt, returnedAt, version, createdBy, createdAt, updatedAt. Unique indexes protect references and order-line assignments. Customer/date, status/estimated-date, and payment indexes support reads.

`deliveryevents`: deliveryId, version, type, fromStatus, status, message, internalNote, correctionReason, changes, createdBy, createdAt. There are no event edit/delete APIs. Each delivery/version pair is unique. Corrections append an event preserving previous courier/date values and the reason. Administrator IDs and internal notes/reasons/change details are excluded from customer responses.

`orders.deliveryId` links the existing order item to its shipment. MongoDB replica-set/Atlas transactions are required, as for checkout. Updates use a supplied version to reject concurrent edits with HTTP 409. Delivery, order, production-history, and in-app notification writes commit together. Only identifiers, counts, and versions enter diagnostic logs.

## API

All endpoints require authentication. Existing per-account read/write rate limits apply.

| Endpoint | Access | Purpose |
| --- | --- | --- |
| `GET /deliveries` | Admin / customer | Paginated list; customers are restricted to their own records |
| `GET /deliveries/eligible` | Admin | Unassigned active order lines; optional `q`, `orderId`, `page`, `limit` |
| `GET /deliveries/order/:id` | Admin / owning customer | Tracking or recorded preparation state for an order |
| `GET /deliveries/:id` | Admin / owning customer | Shipment, items, payment summary, timeline |
| `POST /deliveries` | Admin | Create preparation using `orderIds` and optional courier, tracking number, estimated date, customer message, internal note |
| `PATCH /deliveries/:id` | Admin | Change details/status with required `version`; corrections require `correctionReason` |

List filters: `q` (reference, order number, courier, tracking number, or admin customer-name search), `status`, `mode`, `overdue=true`, `mine=true` (restricts administrators to their own purchases too), `page`, `limit` (maximum 50). Estimated dates use `YYYY-MM-DD` and overdue evaluation uses the Sri Lanka calendar day. Changing an existing courier, tracking number, or estimated date requires a reason. Tracking API responses use `Cache-Control: no-store`.

## Verification

Run `npm run test:deliveries` in the backend for isolated MongoDB replica-set integration tests. The runner accepts explicit test-file arguments for checkout/PayHere regression runs. Frontend tests cover admin arrangement, customer visibility, status updates, corrections, conflicts, collection states, and errors. No courier credentials or additional environment variables are required for manual tracking.
