import { collection, query, where, getDocs, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const DESC = {
  ustazHeart: "ከላይ ያሉት የልብ ቅርጽ ምልክቶች አንድ ኡስታዝ በአንድ ወር ውስጥ ያለ ፍቃድ መቅረት የሚችልበትን የእድል መጠን የሚገልፁ ሲሆን፣ ያለምንም ፍቃድ አንድ ቀን የቀረ ኡስታዝ ከአምስቱ ልብ ቅርሶች አንዱን የሚያጣ ይሆናል፣ በዚህ መልኩ አምስቱንም የልብ ቅርፆች የጨረሰ ከሆነ ከመድረሳው የሚባረር መሆኑን እናሳውቃለን። (ቅጣቱ የደርስ ስዓት ከመድረሱ በፊት ፍቃድ የጠየቁ ኡስታዞችን አይመለከትም)",
  studentHeart: "ከላይ ያሉት የልብ ቅርጽ ምልክቶች አንድ ተማሪ በአንድ ወር ውስጥ ያለ ፍቃድ መቅረት የሚችልበትን የእድል መጠን የሚገልፁ ሲሆን፣ ያለምንም ፍቃድ አንድ ቀን የቀረ ተማሪ ከአምስቱ ልብ ቅርሶች አንዱን የሚያጣ ይሆናል፣ በዚህ መልኩ አምስቱንም የልብ ቅርፆች የጨረሰ ተማሪ መድረሳው ላይ ያለው ቀሪ ብር ተመልሶለት ከመድረሳው የሚባረር መሆኑን እናሳውቃለን። (ቅጣቱ የደርስ ስዓት ከመድረሱ በፊት ፍቃድ የጠየቁ ተማሪዎችን አይመለከትም)",
  ustazMoney: "ይህ የ💰 ምልክት በዚህ ወር ውስጥ ከተማሪዎችዎ ትምህርት የሰሩትን የገንዘብ መጠን ያሳያል። የየቀኑን ደርስ በጨረሱ ቁጥር (ተማሪው ያለ ፈቃድ ከቀረም ጭምር) የዚያን ቀን ክፍያ ያገኛሉ። እርስዎ ወይም ተማሪው ፈቃድ ከወሰዱ፣ እርስዎ ከቀሩ፣ ተማሪው ከታገደ፣ ወይም የሙከራ ትምህርት ከሆነ ግን ምንም አይነት የክፍያ ጭምሪ አይኖረውም። ገንዘቡ በወሩ መጨረሻ ተደምሮ በደመወዝ መልኩ ገቢ ይሆንሎታል፣ በሚቀጥለው ወር መጀመሪያም ወደ 0 ይመለሳል።",
  studentMoney: "ይህ የ💰 ምልክት መድረሳው ዘንድ ያለዎትን ቀሪ ሂሳብ ያሳያል። በየቀኑ በተመጣጣኝ መጠን (በትምህርት ቀናትም በእረፍት ቀናትም፣ ያለ ፈቃድ በቀሩበት ቀንም ጭምር) ይቀንሳል። እርስዎ ወይም ኡስታዙ ፈቃድ በወሰዱበት ወይም ኡስታዙ በቀረበት ቀን ግን ምንም አይቀንስም። ሂሳብዎ የ5 ቀን እድሜ ሲቀረው ቀይ ሆኖ ያበራል፣ ክፍያውን ካልፈፀሙ እና ወደ 0 ከደረሰ ግን ከመድረሳው ይታገዳሉ፣ ክፍያ ሲከፍሉ መልሰው ይቀጥላሉ።"
};

export const ym = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); };

export const logHistory = (db, userId, kind, text) => addDoc(collection(db, "history"), { userId, kind, text, createdAt: serverTimestamp() });

export function heartMsg(role, ustazName, studentName, date, left) {
  if (role === "ustaz") return left > 1
    ? `ውድ ${ustazName} የተማሪ ${studentName} ቂርኣት በቀን ${date} መገኘት ስላልቻሉ ያሎት እድል ወደ ${left} ዝቅ ብሏል`
    : `ውድ ${ustazName} የተማሪ ${studentName} ቂርኣትን በቀን ${date} መገኘት ስላልቻሉ ያሎት እድል ወደ 1 ዝቅ ብሏል፣ ከዚህ በኋላ ያለ ፈቃድ አንድ ቀን ከቀሩ እስካሁን የሰሩት ገንዘብ ተከፍሎት ከመድረሳው የሚባረሩ ይሆናል`;
  return left > 1
    ? `ውድ ${studentName} የቀን ${date} ቂርኣትን በሰዓቱ መገኘት ስላልቻሉ ያሎት እድል ወደ ${left} ዝቅ ብሏል`
    : `ውድ ${studentName} የቀን ${date} ቂርኣትን በሰዓቱ መገኘት ስላልቻሉ ያሎት እድል ወደ 1 ዝቅ ብሏል፣ ከዚህ በኋላ ያለ ፈቃድ አንድ ቀን ከቀሩ ቀሪ ገንዘብዎ ተመላሽ ተደርጎ ከመድረሳው የሚባረሩ ይሆናል`;
}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export async function showBar(db, uid, kind, desc) {
  let d = document.getElementById("bardlg");
  if (!d) {
    d = document.createElement("dialog"); d.id = "bardlg"; document.body.appendChild(d);
    d.addEventListener("click", e => { if (e.target === d || e.target.dataset.x) d.close(); });
  }
  d.innerHTML = `<p style="margin:0 0 12px;line-height:1.7">${esc(desc)}</p><h3 style="margin:12px 0 8px;font-size:16px">History</h3><div id="bh">Loading…</div><div style="text-align:right;margin-top:12px"><button class="btn g" data-x="1">Close</button></div>`;
  d.showModal();
  const h = (await getDocs(query(collection(db, "history"), where("userId", "==", uid), where("kind", "==", kind)))).docs.map(x => x.data()).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  d.querySelector("#bh").innerHTML = h.map(x => `<p style="margin:0 0 8px;font-size:14px">${esc(x.text)}</p>`).join("") || '<p style="color:var(--muted)">No history yet.</p>';
}

export function showProfile(title, rows) {
  let d = document.getElementById("profdlg");
  if (!d) {
    d = document.createElement("dialog"); d.id = "profdlg"; document.body.appendChild(d);
    d.addEventListener("click", e => { if (e.target === d || e.target.dataset.x) d.close(); });
  }
  d.innerHTML = `<h3 style="margin:0 0 12px;font-size:18px">${esc(title)}</h3>${rows.map(([k, v]) => `<p style="margin:0 0 8px;display:flex;justify-content:space-between;gap:12px"><span style="color:var(--muted)">${esc(k)}</span><b style="text-align:right">${esc(v || "—")}</b></p>`).join("")}<div style="text-align:right;margin-top:12px"><button class="btn g" data-x="1">Close</button></div>`;
  d.showModal();
}
