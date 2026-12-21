export function push(auth, id) {
  const u = auth.currentUser;
  if (!u) return;
  u.getIdToken()
    .then(t => fetch("/api/notify", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify({ id }) }))
    .catch(() => {});
}
