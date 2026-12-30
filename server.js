const http = require("node:http"),
  os = require("node:os"),
  fs = require("node:fs");
const { randomInt } = require("node:crypto");
const QR = require("./qr"),
  game = require("./game"),
  { check } = game;
process.chdir(__dirname);
const practice = process.argv.includes("--practice")
  ? require("./practice")
  : null;
const port = Number(process.env.PORT || (practice ? 3001 : 3000));
const pin = String(randomInt(100000, 1000000));
const file = "private/rooms.json";
const rooms = practice
  ? { 5555: practice.create("5555") }
  : fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file))
  : {};
// A fresh clone uses the public demo bank until the host adds a private one.
if (!practice) fs.mkdirSync("private", { recursive: true });
const bank = practice ? practice.bank
  : fs.existsSync("private/questions.json") ? require("./private/questions.json")
  : require("./practice").bank;
const clients = new Set();
const lastArrival = new Map();
function localIP() {
  const list = Object.entries(os.networkInterfaces()).flatMap(([name, items]) =>
    items.map((x) => ({ ...x, name }))
  );
  const v4 = list.filter(
    (x) =>
      x.family === "IPv4" && !x.internal && !x.address.startsWith("169.254.")
  );
  return (
    process.env.LAN_IP ||
    v4.find((x) => x.name === "en0")?.address ||
    v4.find((x) => /^en|^eth|^wl/.test(x.name))?.address ||
    "127.0.0.1"
  );
}
let ip = localIP();
const link = (room) => "http://" + ip + ":" + port + "/join?room=" + room;
const hostname = os.hostname();
const bonjour = room => /^[a-z0-9-]+\.local$/i.test(hostname)
  ? "http://" + hostname + ":" + port + "/join?room=" + room
  : null;
function svg(url) {
  const qr = new QR(-1, 0);
  qr.addData(url);
  qr.make();
  const size = qr.modules.length + 8;
  let d = "";
  qr.modules.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) d += "M" + (x + 4) + " " + (y + 4) + "h1v1h-1z";
    })
  );
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    size +
    " " +
    size +
    '" width="540" height="540" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="' +
    d +
    '"/></svg>'
  );
}
function send(res, data, type = "application/json", status = 200) {
  res.writeHead(status, {
    "Content-Type": type + "; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(typeof data === "object" ? JSON.stringify(data) : data);
}
function publish(room) {
  const list = [...clients].filter((c) => c.room === room);
  const state = game.view(
    rooms[room],
    new Set(list.map((c) => c.id)),
    bank,
    link(room)
  );
  state.bonjourUrl = bonjour(room);
  state.arrival = lastArrival.get(room) || null;
  if (practice) {
    const g = rooms[room];
    state.practice = true;
    state.botTurn = practice.responder(g)?.name || null;
    state.botNote = g.botNote || "";
    for (const p of state.players)
      if (g.players.some((x) => x.bot && x.id === p.id))
        p.online = p.bot = true;
  }
  const msg = "data: " + JSON.stringify(state) + "\n\n";
  for (const c of list) c.res.write(msg);
}
function commit(g) {
  if (practice) {
    rooms[g.room] = g;
    practice.schedule(g, commit);
    publish(g.room);
    return;
  }
  fs.writeFileSync(file + ".tmp", JSON.stringify({ ...rooms, [g.room]: g }), {
    mode: 0o600,
  });
  fs.renameSync(file + ".tmp", file);
  rooms[g.room] = g;
  publish(g.room);
}
const pages = { "/": "host", "/tv": "tv", "/join": "join" };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost"),
      path = url.pathname;
    const admin =
      req.socket.remoteAddress === "127.0.0.1" &&
      ["localhost:" + port, "127.0.0.1:" + port].includes(req.headers.host);
    if (req.method === "GET") {
      if (Object.hasOwn(pages, path)) {
        const code = url.searchParams.get("room");
        if (path === "/join" && rooms[code] && /^\d{4}$/.test(code) &&
            !["127.0.0.1", ip].includes(req.socket.remoteAddress)) {
          lastArrival.set(code, new Date().toLocaleTimeString("tr-TR"));
          console.log("Oda " + code + " · Katılım sayfası istendi · " + lastArrival.get(code));
          publish(code);
        }
        if (path === "/" && !admin)
          return send(
            res,
            "Telefonla katılım için TV’deki QR kodunu okutun.",
            "text/plain"
          );
        return send(
          res,
          fs.readFileSync("public/" + pages[path] + ".html", "utf8"),
          "text/html"
        );
      }
      const room = url.searchParams.get("room");
      check(/^\d{4}$/.test(room) && rooms[room], "Oda bulunamadı.");
      if (path === "/qr") {
        const alternate = url.searchParams.has("bonjour") && bonjour(room);
        return send(res, svg(alternate || link(room)), "image/svg+xml");
      }
      if (path === "/events") {
        const id = rooms[room].players.find(
          (p) => p.token === url.searchParams.get("token")
        )?.id;
        const c = { room, id, res };
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-store",
          Connection: "keep-alive",
        });
        clients.add(c);
        publish(room);
        res.on("close", () => {
          clients.delete(c);
          publish(room);
        });
        return;
      }
      return send(res, {}, "application/json", 404);
    }
    check(
      req.method === "POST" &&
        req.headers["content-type"]?.startsWith("application/json")
    );
    let data = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      data += chunk;
      check(data.length < 4096);
    }
    const b = JSON.parse(data);
    if (path === "/host") {
      check(
        admin && b.pin === pin,
        "Terminaldeki yönetici kodunu kontrol edin."
      );
      if (b.action === "create") {
        let room;
        do {
          room = String(randomInt(1000, 10000));
        } while (rooms[room]);
        commit(
          practice ? practice.create(room) : game.create(room, b.capacity)
        );
        return send(res, { room });
      }
    }
    check(/^\d{4}$/.test(b.room) && rooms[b.room], "Oda bulunamadı.");
    const g = structuredClone(rooms[b.room]);
    if (path === "/join") {
      const { token, id } = game.join(g, b);
      commit(g);
      return send(res, { token, id });
    }
    if (practice) g.botNote = null;
    if (path === "/buzz") game.buzz(g, b);
    else if (path === "/host") {
      if (b.action === "resume") return send(res, { room: g.room });
      check(b.seq === g.seq, "Ekran güncellendi. Tekrar deneyin.");
      if (practice) {
        if (b.action === "remove")
          check(
            !g.players.find((p) => p.id === b.id)?.bot,
            "Prova botları sabit."
          );
        if (["answer", "wrong", "start", "pause", "clear"].includes(b.action))
          check(!practice.responder(g), "Bot cevap veriyor.");
      }
      if (b.action === "undo") {
        check(g.undo && g.phase !== "end", "Geri alınacak cevap yok.");
        Object.assign(g, g.undo, {
          undo: null,
          effect: "none",
          deadline: null,
          remaining: null,
        });
      } else {
        if (["answer", "wrong", "end"].includes(b.action)) {
          const {
            phase,
            active,
            first,
            scores,
            opened,
            errors,
            notice,
            winner,
          } = g;
          g.undo = structuredClone({
            duelResult: g.duelResult ?? null,
            phase,
            active,
            first,
            scores,
            opened,
            errors,
            notice,
            winner,
          });
        } else if (!["start", "pause", "clear"].includes(b.action))
          g.undo = null;
        game.control(g, b, bank);
      }
    } else check(false);
    g.seq++;
    commit(g);
    send(res, { ok: true });
  } catch (e) {
    send(res, { error: e.message }, "application/json", 400);
  }
});
const last = new Map();
// A laptop may switch from home Wi-Fi to a hotspot while the lobby is open.
setInterval(() => {
  const nextIP = localIP();
  if (nextIP === ip) return;
  ip = nextIP;
  lastArrival.clear();
  console.log("Güncel ağ adresi:", ip);
  for (const room of new Set([...clients].map((c) => c.room))) publish(room);
}, 2500).unref();
setInterval(() => {
  for (const room of new Set([...clients].map((c) => c.room))) {
    const n = game.seconds(rooms[room]);
    if (last.get(room) !== n) {
      last.set(room, n);
      publish(room);
    }
  }
}, 200).unref();
setInterval(() => {
  for (const c of clients) c.res.write(": ping\n\n");
}, 12000).unref();
server.on("error", (e) => {
  console.error(
    e.code === "EADDRINUSE"
      ? "Bu port kullanımda. Önceki oyun penceresini kontrol edin."
      : e.message
  );
  process.exit(1);
});
server.listen(port, "0.0.0.0", () => {
  if (practice) console.log("PROVA • Oda 5555 • 5 bot");
  console.log(
    "\n  ALTI CEVAP   •   Yönetici kodu  " +
      pin +
      "\n  http://127.0.0.1:" +
      port +
      "   •   Ağ adresi " +
      ip +
      "\n  Oyun boyunca bu pencere açık kalsın. Durdurmak için Ctrl+C.\n"
  );
  if (ip === "127.0.0.1")
    console.log(
      "Yerel ağ bulunamadı. Wi-Fi bağlandığında QR kod güncellenecek."
    );
  if (process.argv.includes("--open"))
    require("node:child_process").spawn("/usr/bin/open", [
      "http://127.0.0.1:" + port + (practice ? "/?prova=5555" : ""),
    ]);
});
