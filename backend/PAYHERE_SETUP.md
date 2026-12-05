# PayHere sandbox

Cash checkout remains available. PayHere sandbox supports custom clothing, products and rental bookings. New PayHere orders reserve inventory and rental payment arrangements, then wait for a signed server notification before recording payment. No real money is transferred in sandbox.

## Configuration

Keep credentials in the ignored `backend/.env.local` file:

```dotenv
PAYHERE_MERCHANT_ID=your_sandbox_merchant_id
PAYHERE_MERCHANT_SECRET=your_sandbox_domain_secret
PAYHERE_SANDBOX=true
STORE_CURRENCY=LKR
PAYHERE_CURRENCY=LKR
PAYHERE_RESERVATION_MINUTES=30
PAYHERE_NOTIFY_URL=https://your-public-host/payment/payhere/notify
```

The secret must match the domain/app registered in your sandbox merchant account. The frontend only receives a server-generated checkout hash; the Merchant Secret never goes to the browser. The integration rejects live mode. Store and PayHere currencies must match. Existing price amounts are preserved without conversion. Set `REACT_APP_CURRENCY=LKR` in the ignored `frontend/.env.local` and restart Vite to display rupee prices.

## Local HTTPS tunnel

Install Cloudflare's official `cloudflared` executable from [the download page](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/). On Windows, place the executable at `backend/.tools/cloudflared.exe`, add it to PATH, or set `CLOUDFLARED_PATH`.

From the backend directory:

```powershell
npm run payhere:dev
```

The helper starts a callback proxy on loopback port 5002 (or `PAYHERE_CALLBACK_PORT`) and publishes only `POST /payment/payhere/notify`. Other paths, methods and non-form requests are rejected without reaching the backend. Notifications are capped at 16 KB and their signatures are verified by the backend. The tunnel never publishes the complete backend. It writes its callback URL to `.env.local`, then starts the backend on port 5001 (or `PORT`) when that port is free. If you already have a backend running, restart that process once to load the new URL. Run the frontend separately with `npm start` from its directory.

Keep the helper running while testing. The hostname changes when the tunnel restarts; rerun the helper to update configuration. Quick Tunnels require no account and are for development. The `payhere:dev` backend disables scheduled reminder emails during this local test session; reservation expiry still runs. To run only the tunnel, use `npm run payhere:tunnel`.

## Payment flow

1. The authenticated buyer reviews a server-priced quote and selects cash or PayHere sandbox.
2. Checkout creates one invoice and its order records in a MongoDB transaction, reserving stock and rental arrangements. PayHere collection orders also require a billing address, city and country.
3. The buyer retrieves a hash for their own pending invoice and opens PayHere's official JavaScript popup.
4. `/payment/payhere/notify` accepts form-encoded server callbacks without a user JWT. It verifies the PayHere signature, merchant, order, exact amount and currency before changing state.
5. The browser polls its authenticated payment-status endpoint. Closing or completing the popup does not mark an order paid. Refreshing the checkout page can resume a pending invoice from session storage.

Repeated notifications are idempotent. Failure, cancellation or reservation expiry releases unpaid stock, restores available custom designs to the cart, clears rental payment arrangements, and retains order history. The expiry job runs every minute; status/start requests also check the reservation deadline. Production and fulfillment cannot start for an unverified PayHere invoice. Owners cannot collect cash for an online rental arrangement, and administrators cannot manually mark PayHere payments paid.

A verified receipt arriving after stock was released, a second distinct successful transaction for the same invoice, or a chargeback is recorded for manual review. Such events do not silently re-reserve inventory or overwrite a receipt. Review flags and provider payment IDs appear in payment administration and diagnostic logs. Refunds and chargeback resolution are not automated by this sandbox integration.

## Testing

```powershell
npm run test:payhere
```

This suite uses its own temporary MongoDB replica set and fake credentials. It never loads `.env.local` or connects to the configured store database.

For the real sandbox popup, PayHere publishes these simulated success cards: Visa `4916217501611292`, MasterCard `5307732125531191`, AMEX `346781005510225`. Use a valid future expiry, test cardholder name and matching-length test CVV. Other numbers simulate failures; see [PayHere sandbox testing](https://support.payhere.lk/sandbox-and-testing) for specific decline cases. Enter test card details only in the PayHere popup.

Protocol references: [JavaScript SDK](https://support.payhere.lk/api-%26-mobile-sdk/javascript-sdk), [Checkout API](https://support.payhere.lk/api-%26-mobile-sdk/checkout-api), [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).
