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
async function note(U, to, text, action, label) {
  const ref = db.collection("notifications").doc();
  await ref.set({ userId: to, text, read: false, createdAt: FV.serverTimestamp(), ...(action ? { action, actionLabel: label } : {}) });
  const chat = to === "admin" ? process.env.ADMIN_TELEGRAM_ID : String((U.get(to) || {}).telegram || "").trim();
  if (await tg(chat, text)) await ref.update({ tgSent: true });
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

async function run() {
  const now = eat(), YM = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
  const ms = new Date(now.getFullYear(), now.getMonth(), 1), t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [us, at, ls, pay] = await Promise.all([db.collection("users").get(), db.collection("attendance").get(), db.collection("lessons").get(), db.collection("payments").get()]);
  const U = new Map(us.docs.map(d => [d.id, { id: d.id, ...d.data() }]));
  const ustazs = [...U.values()].filter(u => u.role === "ustaz" && u.status !== "removed");
  const students = [...U.values()].filter(u => u.role === "student" && u.status !== "removed");
  const att = new Map(at.docs.map(d => [d.data().studentId + "|" + d.data().date, d.data()]));
  const have = new Set([...att.keys(), ...ls.docs.map(d => d.data().studentId + "|" + d.data().date)]);
  const lost = {}; let missed = 0, removedUstaz = 0, removedStudents = 0;

  for (const s of students) {
    if (!s.activeFrom || s.testLessonPending || s.needsUstaz || !s.ustazId || s.blocked || !(Number(s.balance) > 0)) continue;
    const from = new Date(Math.max(ms, new Date(s.activeFrom + "T00:00:00"), new Date((s.ustazSince || s.activeFrom) + "T00:00:00"), new Date(COUNT_FROM + "T00:00:00")));
    for (const d = new Date(from); d < t0; d.setDate(d.getDate() + 1)) {
      const k = ymd(d), key = s.id + "|" + k;
      if (!(s.days || []).includes((d.getDay() + 6) % 7) || have.has(key)) continue;
      await db.collection("attendance").doc(s.id + "_" + k).set({ date: k, studentId: s.id, ustazId: s.ustazId, ustaz: "absent", student: "" });
      att.set(key, { ustaz: "absent", student: "" }); have.add(key); missed++;
      (lost[s.ustazId] = lost[s.ustazId] || []).push({ s, k });
    }
  }

  for (const [id, list] of Object.entries(lost)) {
    const u = ustazs.find(x => x.id === id); if (!u) continue;
    const tt = (u.type === "Ustaza" ? "ኡስታዛ " : "ኡስታዝ ") + u.name;
    let h = u.heartsMonth === YM ? (u.hearts ?? 5) : 5;
    for (const { s, k } of list) {
      if (h <= 0) break; h--;
      await hist(id, "heart", `${k} · −1 ልብ፡ ተማሪ ${s.name} — ትምህርት አልተጀመረም`);
      await note(U, id, heartMsg(tt, s.name, k, h), "attendance", "Attendance");
    }
    if (h > 0) { await db.collection("users").doc(id).update({ hearts: h, heartsMonth: YM }); continue; }
    await db.collection("users").doc(id).update({ hearts: 0, heartsMonth: YM, status: "removed", removedAt: FV.serverTimestamp(), removedBy: "system", removeReason: "5 absences in a month" });
    removedUstaz++;
    const mine = students.filter(s => s.ustazId === id);
    const earned = totals(ms, mine.filter(s => s.activeFrom && !s.testLessonPending), att, now.getDate() - 1, ymd(now))[0];
    for (const s of mine) {
      await db.collection("users").doc(s.id).update({ needsUstaz: true });
      await note(U, s.id, `ውድ ${s.name} ${tt} በወር ውስጥ መቅረት ከሚፈቀደው በላይ ስለቀሩ ሲስተሙ ከመድረሳው ቀንሷቸዋል፣ ሌላ ኡስታዝ እስክንመድብ ድረስ በትዕግስት ጠብቁን (ኡስታዝ እስክንመድብ ድረስ ባሉት ቀናት ውስጥ ምንም አይነት ክፍያ ተቀናሽ የማናደርግ መሆኑን እንገልፃለን) ስለተፈጠረው ክፍተት በጣም ይቅርታ፣ አዲስ ኡስታዝ በመደብን ቅፅበት መልዕክት ይደርሶታል።`);
    }
    await note(U, "admin", `${tt} ልቦቹ አልቀው ታግደዋል። በዚህ ወር የሰሩት፦ ${earned.toFixed(2)} ብር። ${mine.length} ተማሪዎች አዲስ ኡስታዝ ይፈልጋሉ።`);
  }

  const paid = new Set(pay.docs.filter(d => d.data().status !== "rejected").map(d => d.data().studentId));
  for (const s of students) {
    if (!s.continueAt || s.activeFrom || paid.has(s.id) || Date.now() - s.continueAt < 3 * 86400000) continue;
    await db.collection("users").doc(s.id).update({ status: "removed", removedAt: FV.serverTimestamp(), removedBy: "system", removeReason: "No payment within 3 days" });
    removedStudents++;
    await note(U, s.id, `ውድ ${s.name} በ3 ቀናት ውስጥ የክፍያ ስክሪንሾት ስላልላኩ ከመድረሳው ተቀንሰዋል። በድጋሚ ለመቀጠል እንደ አዲስ መመዝገብ ይኖርብዎታል።`);
    await note(U, "admin", `ተማሪ ${s.name} (${s.code}) በ3 ቀናት ውስጥ ክፍያ ስላልላከ ከመድረሳው ተቀንሷል።`);
  }
  let reports = 0;
  if (now.getDate() === 1) {
    const pm = new Date(now.getFullYear(), now.getMonth() - 1, 1), pYM = pm.getFullYear() + "-" + String(pm.getMonth() + 1).padStart(2, "0");
    const dim = new Date(pm.getFullYear(), pm.getMonth() + 1, 0).getDate(), everyone = [...U.values()].filter(u => u.role === "student"), lines = [];
    for (const u of ustazs) {
      const id = u.id + "_" + pYM;
      if ((await db.collection("reports").doc(id).get()).exists) continue;
      const mine = everyone.filter(s => s.ustazId === u.id && s.activeFrom && !s.testLessonPending);
      const pu = u.paidUntil && u.paidUntil >= ymd(pm) ? Number(u.paidUntil.slice(8)) + 1 : 1;
      const r = report(pm, mine, att, pu, dim);
      if (!r.rows.length) continue;
      await db.collection("reports").doc(id).set({ ustazId: u.id, ustazName: u.name, month: pYM, from: ymd(new Date(pm.getFullYear(), pm.getMonth(), pu)), to: ymd(new Date(pm.getFullYear(), pm.getMonth(), dim)), rows: r.rows, total: r.total, status: "unpaid", type: "auto", createdAt: FV.serverTimestamp() });
      lines.push(`${u.name}፦ ${r.total.toFixed(2)} ብር`); reports++;
    }
    if (lines.length) await note(U, "admin", `የ${pYM} ወር የኡስታዞች ደመወዝ ሪፖርት ተዘጋጅቷል።\n${lines.join("\n")}\nበPayments ገጽ ሪፖርቱን ከፍተው ክፍያውን ያስገቡ።`, "payments", "Payments");
  }
  return { ok: true, missedLessons: missed, removedUstaz, removedStudents, reports };
}

module.exports = async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== "Bearer " + process.env.CRON_SECRET) return res.status(401).end();
  try { return res.json(await run()); }
  catch (e) { return res.status(500).json({ ok: false, error: String(e && e.message || e) }); }
};
