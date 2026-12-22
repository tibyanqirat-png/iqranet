// Runs every 5 minutes (from cron-job.org).
// 1) When a lesson time arrives, reminds the ustaz to start it.
// 2) 10 minutes after the lesson time, if the ustaz has not started, marks him absent.
const L = require("../lib/server");

async function run() {
  const now = L.eat(), tk = L.ymd(now), ti = (now.getDay() + 6) % 7;
  if (tk < L.COUNT_FROM) return { ok: true, skipped: true };
  const [ss, at, ls] = await Promise.all([
    L.db.collection("users").where("days", "array-contains", ti).get(),
    L.db.collection("attendance").where("date", "==", tk).get(),
    L.db.collection("lessons").where("date", "==", tk).get()
  ]);
  const have = new Set([...at.docs, ...ls.docs].map(d => d.data().studentId + "|" + d.data().date));
  const base = new Date(now); base.setHours(5, 0, 0, 0);
  const names = {}, lost = {}; let marked = 0, reminded = 0;
  const ustazName = async id => {
    if (!(id in names)) { const u = await L.db.collection("users").doc(id).get(); names[id] = u.exists ? (u.data().type === "Ustaza" ? "ኡስታዛ " : "ኡስታዝ ") + u.data().name : ""; }
    return names[id];
  };

  for (const d of ss.docs) {
    const s = { id: d.id, ...d.data() };
    if (s.role !== "student" || s.status === "removed" || s.needsUstaz || !s.ustazId || !s.time24) continue;
    const test = !!s.testLessonPending, paid = s.activeFrom && s.activeFrom <= tk && !s.blocked && Number(s.balance) > 0;
    if (!test && !paid) continue;
    const [h, m] = s.time24.split(":").map(Number), start = base.getTime() + (((h * 60 + m) - 300 + 1440) % 1440) * 60000;
    if (have.has(s.id + "|" + tk) || now.getTime() < start) continue;

    if (now.getTime() < start + 600000) {
      const tt = await ustazName(s.ustazId);
      if (tt && await L.noteOnce("remind_" + s.id + "_" + tk, s.ustazId, `ውድ ${tt} የተማሪ ${s.name} የደርስ ሰዓት ስለደረሰ በቶሎ ያስጀምሩ፣ በ10 ደቂቃ ውስጥ ካላስጀመሩ እንደ ቀሪ ተቆጥሮ ሲስተሙ ይዘጋል።`, "today", "Today's Lessons")) reminded++;
      continue;
    }

    if (test || (s.ustazSince || "") >= tk) continue;
    await L.db.collection("attendance").doc(s.id + "_" + tk).set({ date: tk, studentId: s.id, ustazId: s.ustazId, ustaz: "absent", student: "" });
    have.add(s.id + "|" + tk); marked++;
    (lost[s.ustazId] = lost[s.ustazId] || []).push({ s, k: tk });
    await L.note(s.id, `ውድ ${s.name} ኡስታዝዎ ያለምንም ፈቃድ በሰዓቱ መገኘት ስላልቻለ የዛሬው ደርስ ተዘግቷል፣ ለተፈጠረው ክፍተት ይቅርታ እየጠየቅን ከገንዘብዎ ለዛሬ ምንም አይነት ተቀናሽ የማይኖር መሆኑን እንገልፃለን።`);
  }

  const monthStart = tk.slice(0, 8) + "01";
  const removed = await L.applyLost(lost, async () => {
    const q = await L.db.collection("attendance").where("date", ">=", monthStart).get();
    return new Map(q.docs.map(x => [x.data().studentId + "|" + x.data().date, x.data()]));
  });
  return { ok: true, reminded, markedAbsent: marked, removedUstaz: removed };
}

module.exports = async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== "Bearer " + process.env.CRON_SECRET) return res.status(401).end();
  try { return res.json(await run()); }
  catch (e) { return res.status(500).json({ ok: false, error: String((e && e.message) || e) }); }
};
