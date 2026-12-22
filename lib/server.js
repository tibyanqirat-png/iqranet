const admin = require("firebase-admin");

if (!admin.apps.length) {
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
}
const db = admin.firestore(), FV = admin.firestore.FieldValue;

// Missed lessons are counted only from this day. From next month on, the whole month counts again.
const COUNT_FROM = "2026-12-21";

const eat = () => new Date(new Date().toLocaleString("en-US", { timeZone: "Africa/Addis_Ababa" }));
const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
// column order: ustaz, admin, madrasa, advertising
const SPLIT = fee => (fee >= 2500 ? [1000, 200, 1000, 300] : [600, 200, 600, 100]);

async function tg(chat, text) {
  if (!chat) return false;
  const r = await fetch("https://api.telegram.org/bot" + process.env.TELEGRAM_BOT_TOKEN + "/sendMessage", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chat, text })
  });
  return !!(await r.json()).ok;
}
async function note(to, text, action, label) {
  const ref = db.collection("notifications").doc();
  await ref.set({ userId: to, text, read: false, createdAt: FV.serverTimestamp(), ...(action ? { action, actionLabel: label } : {}) });
  let chat = "";
  if (to === "admin") chat = process.env.ADMIN_TELEGRAM_ID;
  else { const u = await db.collection("users").doc(to).get(); chat = u.exists ? String(u.data().telegram || "").trim() : ""; }
  if (await tg(chat, text)) await ref.update({ tgSent: true });
}
// Sends a message only once: the same id can never be created twice.
async function noteOnce(id, to, text, action, label) {
  const ref = db.collection("notifications").doc(id);
  try { await ref.create({ userId: to, text, read: false, createdAt: FV.serverTimestamp(), ...(action ? { action, actionLabel: label } : {}) }); }
  catch (e) { return false; }
  const u = await db.collection("users").doc(to).get();
  const chat = u.exists ? String(u.data().telegram || "").trim() : "";
  if (await tg(chat, text)) await ref.update({ tgSent: true });
  return true;
}
const hist = (userId, kind, text) => db.collection("history").add({ userId, kind, text, createdAt: FV.serverTimestamp() });

function heartMsg(name, student, date, left) {
  return left > 1
    ? `ውድ ${name} የተማሪ ${student} ቂርኣት በቀን ${date} መገኘት ስላልቻሉ ያሎት እድል ወደ ${left} ዝቅ ብሏል`
    : `ውድ ${name} የተማሪ ${student} ቂርኣትን በቀን ${date} መገኘት ስላልቻሉ ያሎት እድል ወደ 1 ዝቅ ብሏል፣ ከዚህ በኋላ ያለ ፈቃድ አንድ ቀን ከቀሩ እስካሁን የሰሩት ገንዘብ ተከፍሎት ከመድረሳው የሚባረሩ ይሆናል`;
}

function totals(ms, mine, att, last, tk) {
  const dim = new Date(ms.getFullYear(), ms.getMonth() + 1, 0).getDate(), t = [0, 0, 0, 0];
  mine.forEach(s => {
    const sp = SPLIT(s.fee || 2500), c = new Date(s.activeFrom + "T00:00:00");
    if (c.getFullYear() * 12 + c.getMonth() > ms.getFullYear() * 12 + ms.getMonth()) return;
    for (let d = c >= ms ? c.getDate() : 1; d <= last; d++) {
      const k = ymd(new Date(ms.getFullYear(), ms.getMonth(), d)), a = att.get(s.id + "|" + k);
      if (a && (a.ustaz !== "present" || a.student === "permission")) continue;
      if (k === tk && !a) continue;
      sp.forEach((v, i) => (t[i] += v / dim));
    }
  });
  return t;
}

function report(ms, mine, att, fromDay, last) {
  const dim = new Date(ms.getFullYear(), ms.getMonth() + 1, 0).getDate(), rows = [];
  mine.forEach(s => {
    const c = new Date(s.activeFrom + "T00:00:00");
    if (c.getFullYear() * 12 + c.getMonth() > ms.getFullYear() * 12 + ms.getMonth()) return;
    let days = 0;
    for (let d = Math.max(fromDay, c >= ms ? c.getDate() : 1); d <= last; d++) {
      const a = att.get(s.id + "|" + ymd(new Date(ms.getFullYear(), ms.getMonth(), d)));
      if (a && (a.ustaz !== "present" || a.student === "permission")) continue;
      days++;
    }
    if (days) rows.push({ code: s.code, days, amount: days * (s.fee >= 2500 ? 1000 : 600) / dim });
  });
  return { rows, total: rows.reduce((a, r) => a + r.amount, 0) };
}

// lost = { ustazId: [{ s: student, k: "YYYY-MM-DD" }] }; getAtt() returns a Map of this month's attendance
async function applyLost(lost, getAtt) {
  const now = eat(), YM = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
  const ms = new Date(now.getFullYear(), now.getMonth(), 1);
  let removed = 0;
  for (const [id, list] of Object.entries(lost)) {
    const us = await db.collection("users").doc(id).get();
    if (!us.exists || us.data().status === "removed") continue;
    const u = { id, ...us.data() }, tt = (u.type === "Ustaza" ? "ኡስታዛ " : "ኡስታዝ ") + u.name;
    let h = u.heartsMonth === YM ? (u.hearts ?? 5) : 5;
    for (const { s, k } of list) {
      if (h <= 0) break; h--;
      await hist(id, "heart", `${k} · −1 ልብ፡ ተማሪ ${s.name} — ትምህርት አልተጀመረም`);
      await note(id, heartMsg(tt, s.name, k, h), "attendance", "Attendance");
    }
    if (h > 0) { await db.collection("users").doc(id).update({ hearts: h, heartsMonth: YM }); continue; }
    await db.collection("users").doc(id).update({ hearts: 0, heartsMonth: YM, status: "removed", removedAt: FV.serverTimestamp(), removedBy: "system", removeReason: "5 absences in a month" });
    removed++;
    const mine = (await db.collection("users").where("ustazId", "==", id).get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(s => s.role === "student" && s.status !== "removed");
    const att = await getAtt();
    const earned = totals(ms, mine.filter(s => s.activeFrom && !s.testLessonPending), att, now.getDate() - 1, ymd(now))[0];
    for (const s of mine) {
      await db.collection("users").doc(s.id).update({ needsUstaz: true });
      await note(s.id, `ውድ ${s.name} ${tt} በወር ውስጥ መቅረት ከሚፈቀደው በላይ ስለቀሩ ሲስተሙ ከመድረሳው ቀንሷቸዋል፣ ሌላ ኡስታዝ እስክንመድብ ድረስ በትዕግስት ጠብቁን (ኡስታዝ እስክንመድብ ድረስ ባሉት ቀናት ውስጥ ምንም አይነት ክፍያ ተቀናሽ የማናደርግ መሆኑን እንገልፃለን) ስለተፈጠረው ክፍተት በጣም ይቅርታ፣ አዲስ ኡስታዝ በመደብን ቅፅበት መልዕክት ይደርሶታል።`);
    }
    await note("admin", `${tt} ልቦቹ አልቀው ታግደዋል። በዚህ ወር የሰሩት፦ ${earned.toFixed(2)} ብር። ${mine.length} ተማሪዎች አዲስ ኡስታዝ ይፈልጋሉ።`);
  }
  return removed;
}

module.exports = { admin, db, FV, COUNT_FROM, eat, ymd, SPLIT, tg, note, noteOnce, hist, heartMsg, totals, report, applyLost };
