// A stateless Vercel function. Supabase checks revisions atomically.
const { randomInt, randomBytes } = require("node:crypto");
const game = require("../game"),
  bots = require("../practice"),
  actions = require("../lib/actions");
const { check } = game;
const {
  TAVERN_SECRET,
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  TAVERN_PIN,
  PRACTICE_INVITE,
} = process.env;
const demo = "5555";
async function db(code, expected, payload) {
  const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/tavern_room", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({
      secret: TAVERN_SECRET,
      room_code: code,
      expected,
      payload,
    }),
    signal: AbortSignal.timeout(5500),
  });
  if (!r.ok) throw Error("Veritabanı yanıt vermedi.");
  return r.json();
}
function fresh(room) {
  const g = room === demo ? bots.create(room) : game.create(room, 6);
  g.invite = room === demo ? PRACTICE_INVITE : randomBytes(16).toString("hex");
  return g;
}
function schedule(g) {
  const task = bots.plan(g);
  g.due = task ? { at: Date.now() + task.delay, id: task.bot.id } : null;
}
async function handle(op, b, origin) {
  const host = op === "host";
  if (host)
    check(
      TAVERN_PIN && typeof b.pin === "string" && b.pin === TAVERN_PIN,
      "Yönetici kodunu kontrol et."
    );
  if (host && b.action === "create") {
    for (let i = 0; i < 10; i++) {
      const code = String(randomInt(1000, 10000));
      if (code === demo) continue;
      const g = fresh(code);
      Object.assign(g, game.create(code, b.capacity));
      if ((await db(code, -1, g)).ok) return { room: code, invite: g.invite };
    }
    throw Error("Oda oluşturulamadı.");
  }
  const code = b.room;
  check(typeof code === "string" && /^\d{4}$/.test(code), "Oda kodu geçersiz.");
  const practice = code === demo ? bots : null;
  if (!host)
    check(
      typeof b.invite === "string" && b.invite.length === 32,
      "TV ekranındaki QR kodunu okut."
    );
  for (let retry = 0; retry < 6; retry++) {
    let { rev, game: g } = await db(code);
    if (!g && practice && (host || b.invite === PRACTICE_INVITE)) {
      await db(code, -1, fresh(code));
      continue;
    }
    check(
      g && g.invite && (host || g.invite === b.invite),
      "Oda bulunamadı. Yeni QR kodunu okut."
    );
    if (host && b.action === "resume") return { room: code, invite: g.invite };
    const link = origin + "/join?room=" + code + "&k=" + g.invite;
    if (op === "qr") return actions.svg(link);
    if (practice && g.due && Date.now() >= g.due.at) {
      const bot = g.players.find((x) => x.id === g.due.id && x.bot);
      if (bot && g.players.length === 6) g = bots.move(g, bot);
      schedule(g);
      await db(code, rev, g);
      continue;
    }
    if (op === "state") {
      const now = Date.now();
      const player = g.players.find((p) => p.token === b.token && !p.bot);
      if (player && now - (player.seen || 0) > 7000) {
        player.seen = now;
        if (!(await db(code, rev, g)).ok) continue;
      }
      const online = new Set(
        g.players.filter((p) => p.bot || now - p.seen < 24000).map((p) => p.id)
      );
      const s = game.view(g, online, bots.bank, link);
      if (practice) {
        s.practice = true;
        s.botTurn = bots.responder(g)?.name || null;
        s.botNote = g.botNote || "";
        s.players.forEach((p, i) => (p.bot = !!g.players[i].bot));
      }
      return s;
    }
    if (op === "join") {
      const p = game.join(g, b);
      check(!p.bot, "Oyuncu kaydı gerekli.");
      p.seen = Date.now();
      if ((await db(code, rev, g)).ok) return { id: p.id, token: p.token };
      continue;
    }
    g.botNote = null;
    if (op === "buzz") game.buzz(g, b);
    else if (host && b.action === "restart" && practice) {
      const seq = g.seq;
      g = fresh(code);
      g.seq = seq;
    } else if (host) {
      if (practice && b.action === "next" && g.used.length === bots.bank.length)
        g.used = [];
      actions.control(g, b, bots.bank, practice);
    } else throw Error("Geçersiz işlem.");
    g.seq++;
    if (practice) schedule(g);
    if ((await db(code, rev, g)).ok) return { ok: true };
  }
  throw Error("Oda güncellendi. Tekrar dene.");
}
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const op = req.query.op;
    check(
      op === "qr" ? req.method === "GET" : req.method === "POST",
      "Geçersiz istek."
    );
    const body = op === "qr" ? req.query : req.body;
    check(body && JSON.stringify(body).length < 4096, "İstek geçersiz.");
    const origin =
      "https://" +
      (process.env.VERCEL_PROJECT_PRODUCTION_URL || req.headers.host);
    const result = await handle(op, body, origin);
    if (op === "qr") {
      res.setHeader("Content-Type", "image/svg+xml");
      return res.end(result);
    }
    res.status(200).json(result);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};
