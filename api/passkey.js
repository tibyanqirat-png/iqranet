const BR = "https://cdn.jsdelivr.net/npm/@simplewebauthn/browser@10.0.0/+esm";
const post = async (action, body, token) => (await fetch("/api/passkey?action=" + action, {
  method: "POST",
  headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
  body: JSON.stringify(body || {})
})).json();

export const codeOf = email => (email.endsWith("@iqranet.app") ? email.split("@")[0] : email);
export const getPk = () => { try { return JSON.parse(localStorage.getItem("iqranet-pk") || "null"); } catch (e) { return null; } };

export async function passkeyLogin(code) {
  const o = await post("auth-options", { code });
  if (!o.options) throw new Error("none");
  const { startAuthentication } = await import(BR);
  const resp = await startAuthentication(o.options);
  const v = await post("auth-verify", { code, response: resp });
  if (!v.token) throw new Error("fail");
  return v.token;
}

export async function renderSettings(view, auth) {
  const user = auth.currentUser;
  const supported = !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false);
  const cur = getPk(), on = !!(cur && cur.uid === user.uid);
  view.innerHTML = `<h2>Settings</h2><div class="card"><b>Fingerprint login</b><p style="margin:8px 0;color:var(--muted)">${!supported ? "This phone or browser doesn't support fingerprint login." : on ? "Fingerprint login is ON for this phone. Next time, just enter your code and use your fingerprint." : "Log in with your fingerprint on this phone instead of typing your password."}</p>${supported ? `<button class="btn" id="pkb">${on ? "Turn off" : "Enable fingerprint on this phone"}</button>` : ""}<p style="color:var(--danger);margin:8px 0 0" id="pke" role="alert"></p></div>`;
  const b = view.querySelector("#pkb"); if (!b) return;
  b.onclick = async () => {
    b.disabled = true; view.querySelector("#pke").textContent = "";
    try {
      const token = await user.getIdToken();
      if (on) { await post("remove", { credId: cur.credId }, token); localStorage.removeItem("iqranet-pk"); }
      else {
        const o = await post("reg-options", {}, token); if (!o.options) throw new Error("opt");
        const { startRegistration } = await import(BR);
        const r = await startRegistration(o.options);
        const v = await post("reg-verify", { response: r }, token); if (!v.ok) throw new Error("verify");
        localStorage.setItem("iqranet-pk", JSON.stringify({ uid: user.uid, code: codeOf(user.email), credId: v.credId }));
        localStorage.setItem("iqranet-last", codeOf(user.email));
      }
      renderSettings(view, auth);
    } catch (e) {
      view.querySelector("#pke").textContent = e && e.name === "NotAllowedError" ? "Cancelled." : "Couldn't set up the fingerprint. Please try again.";
      b.disabled = false;
    }
  };
}
