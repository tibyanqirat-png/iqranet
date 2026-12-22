// Fingerprint (passkey) login. Registration needs a logged-in user; login is public and ends with a Firebase custom token.
const L = require("../lib/server");
const sw = require("@simplewebauthn/server");
const { admin, db, FV } = L;

const EMAIL_DOMAIN = "iqranet.app";
const host = req => String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
const site = req => ({ rpID: host(req).split(":")[0], origin: "https://" + host(req) });
const b64 = u8 => Buffer.from(u8).toString("base64url");

const uidOfCode = async code => {
  const c = String(code || "").trim().toLowerCase();
  return (await admin.auth().getUserByEmail(c.includes("@") ? c : c + "@" + EMAIL_DOMAIN)).uid;
};
const activeUser = async uid => { const u = await db.collection("users").doc(uid).get(); return u.exists && u.data().status !== "removed"; };
const saveChallenge = (uid, type, challenge) => db.collection("passkeyChallenges").doc(uid).set({ type, challenge, exp: Date.now() + 5 * 60 * 1000 });
async function takeChallenge(uid, type) {
  const ref = db.collection("passkeyChallenges").doc(uid), s = await ref.get();
  await ref.delete().catch(() => {});
  const d = s.exists ? s.data() : null;
  return d && d.type === type && d.exp > Date.now() ? d.challenge : null;
}
const credsOf = async uid => (await db.collection("passkeys").where("uid", "==", uid).get()).docs.map(d => ({ id: d.id, ...d.data() }));
const allow = creds => creds.map(c => ({ id: c.id, transports: c.transports && c.transports.length ? c.transports : undefined }));
async function loggedIn(req) { return admin.auth().verifyIdToken((req.headers.authorization || "").replace("Bearer ", "")); }

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).end();
  const action = String(req.query.action || "");
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  const { rpID, origin } = site(req);
  try {
    if (action === "reg-options") {
      const me = await loggedIn(req), creds = await credsOf(me.uid);
      const options = await sw.generateRegistrationOptions({
        rpName: "IqraNET", rpID, userID: new TextEncoder().encode(me.uid), userName: me.email || me.uid, attestationType: "none",
        excludeCredentials: allow(creds),
        authenticatorSelection: { residentKey: "preferred", userVerification: "required", authenticatorAttachment: "platform" }
      });
      await saveChallenge(me.uid, "reg", options.challenge);
      return res.json({ options });
    }

    if (action === "reg-verify") {
      const me = await loggedIn(req), challenge = await takeChallenge(me.uid, "reg");
      if (!challenge) return res.status(400).json({ ok: false });
      const v = await sw.verifyRegistrationResponse({ response: body.response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
      if (!v.verified) return res.status(400).json({ ok: false });
      const info = v.registrationInfo;
      await db.collection("passkeys").doc(info.credentialID).set({ uid: me.uid, publicKey: b64(info.credentialPublicKey), counter: info.counter, transports: (body.response.response && body.response.response.transports) || [], createdAt: FV.serverTimestamp() });
      return res.json({ ok: true, credId: info.credentialID });
    }

    if (action === "auth-options") {
      let uid; try { uid = await uidOfCode(body.code); } catch (e) { return res.json({ none: true }); }
      const creds = await credsOf(uid);
      if (!creds.length || !(await activeUser(uid))) return res.json({ none: true });
      const options = await sw.generateAuthenticationOptions({ rpID, allowCredentials: allow(creds), userVerification: "required" });
      await saveChallenge(uid, "auth", options.challenge);
      return res.json({ options });
    }

    if (action === "auth-verify") {
      const uid = await uidOfCode(body.code), challenge = await takeChallenge(uid, "auth");
      const snap = await db.collection("passkeys").doc(String(body.response && body.response.id)).get();
      if (!challenge || !snap.exists || snap.data().uid !== uid || !(await activeUser(uid))) return res.status(400).json({ ok: false });
      const c = snap.data();
      const v = await sw.verifyAuthenticationResponse({
        response: body.response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
        authenticator: { credentialID: snap.id, credentialPublicKey: Buffer.from(c.publicKey, "base64url"), counter: c.counter, transports: c.transports && c.transports.length ? c.transports : undefined }
      });
      if (!v.verified) return res.status(400).json({ ok: false });
      await snap.ref.update({ counter: v.authenticationInfo.newCounter });
      return res.json({ ok: true, token: await admin.auth().createCustomToken(uid) });
    }

    if (action === "remove") {
      const me = await loggedIn(req), snap = await db.collection("passkeys").doc(String(body.credId)).get();
      if (snap.exists && snap.data().uid === me.uid) await snap.ref.delete();
      return res.json({ ok: true });
    }
    return res.status(400).json({ ok: false });
  } catch (e) {
    return res.status(400).json({ ok: false });
  }
};
