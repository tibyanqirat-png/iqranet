// Runs once every night (Vercel cron). Covers finished days, the 3-day payment rule, and the month-end salary reports.
const L = require("../lib/server");
const { db, FV } = L;

async function run() {
  const now = L.eat(), ms = new Date(now.getFullYear(), now.getMonth(), 1), t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [us, at, ls, pay] = await Promise.all([db.collection("users").get(), db.collection("attendance").get(), db.collection("lessons").get(), db.collection("payments").get()]);
  const U = new Map(us.docs.map(d => [d.id, { id: d.id, ...d.data() }]));
  const ustazs = [...U.values()].filter(u => u.role === "ustaz" && u.status !== "removed");
  const students = [...U.values()].filter(u => u.role === "student" && u.status !== "removed");
  const att = new Map(at.docs.map(d => [d.data().studentId + "|" + d.data().date, d.data()]));
  const have = new Set([...att.keys(), ...ls.docs.map(d => d.data().studentId + "|" + d.data().date)]);
  const lost = {}; let missed = 0, removedStudents = 0;

  for (const s of students) {
    if (!s.activeFrom || s.testLessonPending || s.needsUstaz || !s.ustazId || s.blocked || !(Number(s.balance) > 0)) continue;
    const from = new Date(Math.max(ms, new Date(s.activeFrom + "T00:00:00"), new Date((s.ustazSince || s.activeFrom) + "T00:00:00"), new Date(L.COUNT_FROM + "T00:00:00")));
    for (const d = new Date(from); d < t0; d.setDate(d.getDate() + 1)) {
      const k = L.ymd(d), key = s.id + "|" + k;
      if (!(s.days || []).includes((d.getDay() + 6) % 7) || have.has(key)) continue;
      await db.collection("attendance").doc(s.id + "_" + k).set({ date: k, studentId: s.id, ustazId: s.ustazId, ustaz: "absent", student: "" });
      att.set(key, { ustaz: "absent", student: "" }); have.add(key); missed++;
      (lost[s.ustazId] = lost[s.ustazId] || []).push({ s, k });
    }
  }
  const removedUstaz = await L.applyLost(lost, async () => att);

  const paid = new Set(pay.docs.filter(d => d.data().status !== "rejected").map(d => d.data().studentId));
  for (const s of students) {
    if (!s.continueAt || s.activeFrom || paid.has(s.id) || Date.now() - s.continueAt < 3 * 86400000) continue;
    await db.collection("users").doc(s.id).update({ status: "removed", removedAt: FV.serverTimestamp(), removedBy: "system", removeReason: "No payment within 3 days" });
    removedStudents++;
    await L.note(s.id, `ውድ ${s.name} በ3 ቀናት ውስጥ የክፍያ ስክሪንሾት ስላልላኩ ከመድረሳው ተቀንሰዋል። በድጋሚ ለመቀጠል እንደ አዲስ መመዝገብ ይኖርብዎታል።`);
    await L.note("admin", `ተማሪ ${s.name} (${s.code}) በ3 ቀናት ውስጥ ክፍያ ስላልላከ ከመድረሳው ተቀንሷል።`);
  }

  let reports = 0;
  if (now.getDate() === 1) {
    const pm = new Date(now.getFullYear(), now.getMonth() - 1, 1), pYM = pm.getFullYear() + "-" + String(pm.getMonth() + 1).padStart(2, "0");
    const dim = new Date(pm.getFullYear(), pm.getMonth() + 1, 0).getDate(), everyone = [...U.values()].filter(u => u.role === "student"), lines = [];
    for (const u of ustazs) {
      const id = u.id + "_" + pYM;
      if ((await db.collection("reports").doc(id).get()).exists) continue;
      const mine = everyone.filter(s => s.ustazId === u.id && s.activeFrom && !s.testLessonPending);
      const pu = u.paidUntil && u.paidUntil >= L.ymd(pm) ? Number(u.paidUntil.slice(8)) + 1 : 1;
      const r = L.report(pm, mine, att, pu, dim);
      if (!r.rows.length) continue;
      await db.collection("reports").doc(id).set({ ustazId: u.id, ustazName: u.name, month: pYM, from: L.ymd(new Date(pm.getFullYear(), pm.getMonth(), pu)), to: L.ymd(new Date(pm.getFullYear(), pm.getMonth(), dim)), rows: r.rows, total: r.total, status: "unpaid", type: "auto", createdAt: FV.serverTimestamp() });
      lines.push(`${u.name}፦ ${r.total.toFixed(2)} ብር`); reports++;
    }
    if (lines.length) await L.note("admin", `የ${pYM} ወር የኡስታዞች ደመወዝ ሪፖርት ተዘጋጅቷል።\n${lines.join("\n")}\nበPayments ገጽ ሪፖርቱን ከፍተው ክፍያውን ያስገቡ።`, "payments", "Payments");
  }
  return { ok: true, missedLessons: missed, removedUstaz, removedStudents, reports };
}

module.exports = async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== "Bearer " + process.env.CRON_SECRET) return res.status(401).end();
  try { return res.json(await run()); }
  catch (e) { return res.status(500).json({ ok: false, error: String((e && e.message) || e) }); }
};
