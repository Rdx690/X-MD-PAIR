# VFX PAIRING

A responsive VFX PAIRING page for requesting a WhatsApp phone-number pairing code. The page includes the owner and community links for **SOURAJITVFX**. The frontend is static HTML; the pairing API is a Node.js/Express service using Baileys.

## Deployment architecture

Deploy `web/` as the Vercel project root for the website and its short-lived Node.js proxy Function. Run the Baileys worker from this repository's root on a persistent Node/container host. Vercel Functions have a configured maximum execution duration and are not a durable WhatsApp WebSocket host; do not run the connected Baileys worker inside the Vercel Function.

Python is **not needed** for this project. Baileys is a Node.js library, and the existing pairing worker is already Node.js. Vercel supports Python Functions too, but adding Python would not make the Baileys worker persistent. See [Vercel Python Functions](https://vercel.com/docs/functions/runtimes/python), [Vercel Node.js Functions](https://vercel.com/docs/functions/runtimes/node-js), and [Function duration configuration](https://vercel.com/docs/functions/configuring-functions/duration).

### 1. Deploy the frontend to Vercel

1. Import `Rdx690/X-MD-PAIR` into Vercel.
2. Set **Root Directory** to `web` and deploy. Vercel uses `web/vercel.json` and `web/api/pairing.js` automatically.
3. In Vercel project settings, add `PAIRING_BACKEND_URL` as the HTTPS origin of the persistent worker (for example `https://pair-api.example.com`, with no `/api/pairing` suffix).
4. Add `PAIR_API_TOKEN` with the same long random secret configured on the backend. Redeploy after changing environment variables.

The Vercel Function forwards only validated POST JSON to the backend; the secret is never included in browser JavaScript. It has a 25-second maximum duration.

### 2. Run the persistent Node worker

Build this repository's root `Dockerfile` on a host that supports a long-running container and persistent disk. Publish port `3000` through HTTPS. Mount durable storage at `/app/session` so WhatsApp auth state survives a container restart. Set `PAIR_API_TOKEN` to the exact same secret as the Vercel value. Generate one with `openssl rand -hex 32` or another secure random generator. Do not commit `.env` or put secrets in frontend/public environment variables.

The backend accepts `POST /api/pairing` with JSON such as `{"number":"919876543210"}` and returns a pairing code. `/health` is a basic process health check. An optional `GET /pairing?number=...` remains for older clients; the new site uses POST. The worker allows one pairing operation/session at a time per process. Protect the backend with HTTPS and the shared API token; use the host's ingress/firewall to restrict access further if available.

For local testing, install dependencies with `npm install`, set `PAIR_API_TOKEN`, then run `npm run start:server`. A standalone Vercel deployment without a configured persistent backend will show “Pairing service is not configured”; the site will not create WhatsApp codes on its own.

## Session and account security

A pairing code authorizes a new linked device. Use only a WhatsApp number you own or have explicit permission to link. Treat pairing codes, credentials and any derived session ID like passwords. A copied session can grant access to the linked account.

By default, the backend does **not** upload credentials to an external paste host and does not produce the old `VFX-MD:` session string. If the owner deliberately configures `SESSION_PASTE_URL`, the backend sends the linked account's credentials to that HTTPS endpoint after linking and sends the resulting session ID to the linked WhatsApp account. This exposes account credentials to that third-party provider; configure only a provider you trust, review its retention/access controls, and never share the resulting ID. HTTPS protects transport, not the provider from seeing the credentials. `SESSION_PASTE_URL` must be an HTTPS URL.

The backend retains auth files in `/app/session` unless the optional export path succeeds, when it clears that directory after sending the session ID. Keep the storage private and backed up only if you understand the credential risk. If a session is exposed, unlink the device in WhatsApp and rotate/revoke affected credentials.

## Links

- Owner: **SOURAJITVFX**
- Repository: https://github.com/Rdx690/X-MD-PAIR
- WhatsApp channel: https://whatsapp.com/channel/0029Vb9GgMWLI8YZ2iiUtL3q
- Support group: https://chat.whatsapp.com/CDr52sDaUZF084Ln8pCnIx?s=cl&p=a&iam=2
