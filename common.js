(function () {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function () {});
  var tg = document.createElement("a");
  tg.className = "tg";
  tg.href = "https://t.me/quran_astemari";
  tg.target = "_blank";
  tg.rel = "noopener";
  tg.setAttribute("aria-label", "Talk to the admins on Telegram");
  tg.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="#fff" d="M3 11.5L21 4l-3.2 16-5.3-4-3 3v-5l8.5-7.5L7.5 13z"/></svg>';
  document.body.appendChild(tg);

  var bar = document.querySelector(".topbar"), nav = document.getElementById("nav");
  if (!bar || !nav) return;
  var btn = document.createElement("button");
  btn.className = "icon-btn menu-btn";
  btn.setAttribute("aria-label", "Menu");
  btn.setAttribute("aria-expanded", "false");
  btn.textContent = "☰";
  bar.insertBefore(btn, bar.firstChild);
  var ov = document.createElement("div");
  ov.className = "ov";
  document.body.appendChild(ov);
  function set(open) {
    nav.classList.toggle("open", open);
    ov.classList.toggle("on", open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  }
  btn.onclick = function () { set(!nav.classList.contains("open")); };
  ov.onclick = function () { set(false); };
  nav.addEventListener("click", function (e) { if (e.target.closest("button")) set(false); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") set(false); });
})();
