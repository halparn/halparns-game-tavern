// This module is loaded only by the separate --practice server.
const game = require("./game");
const { randomInt } = require("node:crypto");
const bank = [
  ["Bir renk söyleyin.", "Kırmızı", "Mavi", "Sarı", "Yeşil", "Mor", "Turuncu"],
  [
    "Bir meyve söyleyin.",
    "Elma",
    "Muz",
    "Çilek",
    "Portakal",
    "Karpuz",
    "Armut",
  ],
  [
    "Bir müzik aleti söyleyin.",
    "Gitar",
    "Piyano",
    "Keman",
    "Davul",
    "Flüt",
    "Bağlama|Saz",
  ],
  [
    "Bir gezegen söyleyin.",
    "Dünya",
    "Mars",
    "Venüs",
    "Jüpiter",
    "Satürn",
    "Merkür",
  ],
  [
    "Bir spor dalı söyleyin.",
    "Futbol",
    "Basketbol",
    "Voleybol",
    "Tenis",
    "Yüzme",
    "Boks",
  ],
  [
    "Bir geometrik şekil söyleyin.",
    "Kare",
    "Üçgen",
    "Daire|Çember",
    "Dikdörtgen",
    "Altıgen",
    "Beşgen",
  ],
].map(([question, ...answers]) => ({
  question,
  answers: answers.map((x) => x.split("|")),
}));

function create(room) {
  const g = game.create(room, 6);
  for (const name of ["Ada", "Efe", "Can", "İpek", "Mert"]) {
    game.join(g, { name: name + " · Bot" }).bot = true;
  }
  return g;
}
function responder(g) {
  if (!["duel", "play"].includes(g.phase)) return null;
  const humans = g.players.filter((p) => !p.bot);
  if (!humans.length) return null;
  if (g.phase === "duel" && g.first === null)
    return g.players.find((p) => p.id === g.winner && p.bot);
  if (humans.some((p) => p.team === g.active)) return null;
  const bots = g.players.filter((p) => p.bot && p.team === g.active);
  return bots[
    (g.round + g.opened.filter(Boolean).length + g.errors[g.active]) %
      bots.length
  ];
}
const pending = new Map();
function schedule(g, commit) {
  clearTimeout(pending.get(g.room));
  pending.delete(g.room);
  if (g.players.length !== 6) return;
  const turn = plan(g);
  if (!turn) return;
  pending.set(
    g.room,
    setTimeout(() => commit(move(g, turn.bot)), turn.delay)
  );
}
function plan(g) {
  if (g.players.length !== 6) return null;
  const race = g.phase === "buzz";
  const bot = race
    ? g.players.filter((p) => p.bot)[randomInt(5)]
    : responder(g);
  if (!bot) return;
  return { bot, delay: race ? randomInt(5000, 7501) : randomInt(2800, 4001) };
}
function move(g, bot) {
  const race = g.phase === "buzz";
  const next = structuredClone(g);
  if (race) game.buzz(next, { token: bot.token, seq: g.seq, round: g.round });
  else {
    const options = bank[g.index].answers.filter((a, i) => !g.opened[i]);
    const miss = randomInt(100) < (g.phase === "duel" ? 18 : 42);
    const value = options[randomInt(options.length)][0];
    game.control(
      next,
      miss ? { action: "wrong" } : { action: "answer", value },
      bank
    );
    next.undo = null;
    next.botNote = bot.name + (miss ? " yanlış cevap verdi." : " → " + value);
  }
  next.seq++;
  return next;
}
module.exports = { bank, create, responder, schedule, plan, move };
