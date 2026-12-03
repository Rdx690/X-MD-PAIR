const express = require("express");
const fs = require("fs-extra");
const path = require("path");
const axios = require("axios");
const pino = require("pino");
const crypto = require("crypto");
const {
  default: makeWASocket,
  useMultiFileAuthState,
  delay,
  makeCacheableSignalKeyStore,
} = require("@whiskeysockets/baileys");

const app = express();
if (process.env.NODE_ENV === "production" && !process.env.PAIR_API_TOKEN) {
  throw new Error("PAIR_API_TOKEN is required in production");
}
const PORT = Number(process.env.PORT || 3000);
const PAIR_API_TOKEN = process.env.PAIR_API_TOKEN || "";
const SESSION_PASTE_URL = process.env.SESSION_PASTE_URL || "";
const SESSION_DIR = path.join(__dirname, "session");
const logger = pino({ level: process.env.LOG_LEVEL || "warn" });
let pairingInProgress = false;

app.disable("x-powered-by");
app.use(express.json({ limit: "2kb" }));

app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "web", "index.html")));
app.get("/health", (_req, res) => res.status(200).json({ ok: true }));

function authorized(req) {
  if (!PAIR_API_TOKEN) return true;
  const supplied = Buffer.from(req.get("x-pair-api-token") || "");
  const expected = Buffer.from(PAIR_API_TOKEN);
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

async function pairingHandler(req, res) {
  if (!authorized(req)) return res.status(401).json({ error: "Unauthorized" });
  const number = String((req.body && req.body.number) || "").replace(/\D/g, "");
  if (!/^\d{8,15}$/.test(number)) {
    return res.status(400).json({ error: "Enter a valid phone number including country calling code." });
  }
  if (pairingInProgress) {
    return res.status(429).json({ error: "A pairing request is already active. Try again shortly." });
  }

  pairingInProgress = true;
  let socket;
  try {
    await fs.ensureDir(SESSION_DIR);
    const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
    if (state.creds.registered) {
      pairingInProgress = false;
      return res.status(409).json({ error: "This worker already has a linked WhatsApp session. Clear or move its session folder before pairing another number." });
    }

    socket = makeWASocket({
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger.child({ level: "fatal" })),
      },
      printQRInTerminal: false,
      logger: logger.child({ level: "fatal" }),
      browser: ["VFX PAIRING", "Chrome", "1.0.0"],
    });
    socket.ev.on("creds.update", saveCreds);
    socket.ev.on("connection.update", async ({ connection, lastDisconnect }) => {
      if (connection === "open") {
        try {
          await delay(8000);
          if (SESSION_PASTE_URL) {
            const pasteUrl = new URL(SESSION_PASTE_URL);
            if (pasteUrl.protocol !== "https:") throw new Error("SESSION_PASTE_URL must use HTTPS");
            const credentials = await fs.readFile(path.join(SESSION_DIR, "creds.json"), "utf8");
            const result = await axios.post(pasteUrl.toString(), credentials, {
              headers: { "Content-Type": "application/x-www-form-urlencoded" },
              timeout: 15000,
              maxBodyLength: 100000,
            });
            const pasteId = String(result.data).split("/").filter(Boolean).at(-1);
            if (!pasteId) throw new Error("Session export provider returned an invalid response");
            const sessionMessage = await socket.sendMessage(socket.user.id, {
              text: `VFX-MD:${pasteId}\n\nKeep this session ID private. Anyone who obtains it may be able to access your linked WhatsApp account.`,
            });
            await socket.sendMessage(socket.user.id, {
              text: `Thanks for using VFX PAIRING.\n\nOwner: SOURAJITVFX\nRepository: https://github.com/Rdx690/X-MD-PAIR\nWhatsApp channel: https://whatsapp.com/channel/0029Vb9GgMWLI8YZ2iiUtL3q\nSupport group: https://chat.whatsapp.com/CDr52sDaUZF084Ln8pCnIx?s=cl&p=a&iam=2\n\nSession data is hosted by the configured external paste provider. Treat the session ID as a password.`,
            }, { quoted: sessionMessage });
            await fs.emptyDir(SESSION_DIR);
          } else {
            await socket.sendMessage(socket.user.id, {
              text: "Your WhatsApp device is linked to the VFX PAIRING worker. No session ID was exported. The service owner has not configured SESSION_PASTE_URL.",
            });
          }
        } catch (error) {
          logger.error({ err: error }, "Post-pair session handling failed");
        }
      }
      if (connection === "close") {
        const status = lastDisconnect && lastDisconnect.error && lastDisconnect.error.output && lastDisconnect.error.output.statusCode;
        logger.warn({ status }, "WhatsApp connection closed");
        pairingInProgress = false;
      }
    });

    await delay(1000);
    const code = await socket.requestPairingCode(number);
    res.set("Cache-Control", "no-store");
    return res.status(200).json({ code });
  } catch (error) {
    logger.error({ err: error }, "Pairing code request failed");
    pairingInProgress = false;
    if (socket) socket.end(undefined);
    return res.status(503).json({ error: "Pairing service is unavailable. Please try again later." });
  }
}

app.post("/api/pairing", pairingHandler);
// Retained for older clients; the new site uses POST /api/pairing.
app.get("/pairing", (req, res) => {
  req.body = { number: req.query.number };
  return pairingHandler(req, res);
});

app.listen(PORT, "0.0.0.0", () => logger.info({ port: PORT }, "VFX PAIRING worker listening"));
