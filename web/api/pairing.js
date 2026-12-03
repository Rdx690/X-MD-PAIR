const PHONE_RE = /^\d{8,15}$/;

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const number = String((req.body && req.body.number) || "").replace(/\D/g, "");
  if (!PHONE_RE.test(number)) {
    return res.status(400).json({ error: "Enter a valid phone number including country calling code." });
  }

  const backend = process.env.PAIRING_BACKEND_URL;
  if (!backend) return res.status(503).json({ error: "Pairing service is not configured." });

  let target;
  try {
    target = new URL("/api/pairing", backend);
    if (target.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(target.hostname)) {
      return res.status(500).json({ error: "Pairing backend must use HTTPS." });
    }
  } catch {
    return res.status(500).json({ error: "Pairing backend URL is invalid." });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(target, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(process.env.PAIR_API_TOKEN ? { "x-pair-api-token": process.env.PAIR_API_TOKEN } : {}),
      },
      body: JSON.stringify({ number }),
      signal: controller.signal,
    });
    const body = await response.json().catch(() => ({}));
    return res.status(response.status).json(body);
  } catch {
    return res.status(502).json({ error: "Pairing service could not be reached. Please try again later." });
  } finally {
    clearTimeout(timeout);
  }
};
