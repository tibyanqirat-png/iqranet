const admin = require("firebase-admin");

if (!admin.apps.length) {
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).end();
  try {
    const token = (req.headers.authorization || "").replace("Bearer ", "");
    await admin.auth().verifyIdToken(token);

    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const db = admin.firestore();
    const ref = db.collection("notifications").doc(String(body.id));
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ ok: false });

    const n = snap.data();
    if (n.tgSent) return res.json({ ok: true, skipped: true });

    let chat = null;
    if (n.userId === "admin") chat = process.env.ADMIN_TELEGRAM_ID;
    else {
      const u = await db.collection("users").doc(n.userId).get();
      chat = u.exists ? String(u.data().telegram || "").trim() : null;
    }
    if (!chat) return res.json({ ok: true, noChat: true });

    const r = await fetch("https://api.telegram.org/bot" + process.env.TELEGRAM_BOT_TOKEN + "/sendMessage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: n.text })
    });
    const j = await r.json();
    if (j.ok) await ref.update({ tgSent: true });
    return res.json({ ok: !!j.ok });
  } catch (e) {
    return res.status(500).json({ ok: false });
  }
};
