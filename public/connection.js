// Local Node uses SSE. Hosted games share a revisioned room in Supabase.
const cloud = location.protocol === "https:";
const params = new URLSearchParams(location.search);
let invite =
  params.get("k") ||
  sessionStorage.getItem("room-key:" + params.get("room")) ||
  "";
function saveInvite(code, key) {
  if (!cloud || !key) return;
  invite = key;
  sessionStorage.setItem("room-key:" + code, key);
}
if (invite) saveInvite(params.get("room"), invite);
const inviteQuery = () => (cloud ? "&k=" + encodeURIComponent(invite) : "");
const qrPath = () =>
  cloud
    ? "/api/game?op=qr&invite=" + encodeURIComponent(invite) + "&room="
    : "/qr?room=";
function gameFetch(path, opts) {
  if (!cloud) return fetch(path, opts);
  const b = JSON.parse(opts.body);
  return fetch("/api/game?op=" + path.slice(1), {
    ...opts,
    body: JSON.stringify({ ...b, invite }),
  });
}
class RoomUpdates {
  constructor(url) {
    if (!cloud) return new EventSource(url);
    this.body = Object.fromEntries(new URL(url, location.href).searchParams);
    this.refresh();
  }
  close() {
    this.closed = true;
    clearTimeout(this.timer);
    this.controller?.abort();
  }
  refresh() {
    clearTimeout(this.timer);
    this.controller?.abort();
    this.controller = new AbortController();
    this.timer = setTimeout(() => this.poll(this.controller.signal), 0);
  }
  async poll(signal) {
    let wait = 1700;
    const timeout = setTimeout(() => {
      if (!this.closed && !signal.aborted) {
        this.onerror?.();
        this.refresh();
      }
    }, 9500);
    try {
      const r = await gameFetch("/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(this.body),
        signal,
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      if (this.closed || signal.aborted) return;
      this.onmessage?.({ data: JSON.stringify(data) });
      wait =
        data.phase === "buzz"
          ? 240
          : data.phase === "lobby"
          ? 1050
          : data.phase === "finished"
          ? 3000
          : 520;
      if (document.hidden) wait = 2500;
    } catch (e) {
      if (!signal.aborted) this.onerror?.(e);
    } finally {
      clearTimeout(timeout);
      if (!signal.aborted && !this.closed)
        this.timer = setTimeout(() => this.poll(signal), wait);
    }
  }
}
