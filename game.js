const { randomInt, randomUUID } = require("node:crypto");
const pair = () => ({ red: 0, blue: 0 });
const other = (t) => (t === "red" ? "blue" : "red");
const label = (t) => (t === "red" ? "Kırmızı" : "Mavi");
const points = [10, 15, 20, 25, 30, 35];
function check(condition, msg = "Bu işlem şu anda yapılamaz.") {
  if (!condition) throw Error(msg);
}
function normalize(s) {
  return String(s ?? "")
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("ı", "i")
    .replace(/[^a-z0-9]/g, "");
}
function near(a, b) {
  if (a.length > b.length) return near(b, a);
  if (a.length < 5 || b.length - a.length > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + (a.length === b.length ? 1 : 0)) === b.slice(i + 1);
}
function match(answers, s) {
  const key = normalize(s);
  check(key, "Bir cevap yazın.");
  const aliases = answers.map((a) => a.map(normalize));
  const exact = aliases.findIndex((a) => a.includes(key));
  if (exact >= 0) return exact;
  const hits = aliases.map((a) => a.some((b) => near(key, b)));
  return hits.filter(Boolean).length === 1 ? hits.indexOf(true) : -1;
}
function create(room, capacity) {
  check(
    Number.isInteger(capacity) && capacity >= 2 && capacity <= 10,
    "2 ile 10 kişi seçin."
  );
  return {
    room,
    capacity,
    players: [],
    phase: "lobby",
    round: 0,
    used: [],
    scores: pair(),
    errors: pair(),
    active: null,
    winner: null,
    opened: [],
    notice: "Oyuncular bekleniyor",
    effect: "none",
    seq: 0,
    limit: randomInt(2) ? Math.ceil(capacity / 2) : Math.floor(capacity / 2),
  };
}
function assign(g) {
  const red = g.limit - g.players.filter((p) => p.team === "red").length;
  return randomInt(g.capacity - g.players.length) < red ? "red" : "blue";
}
function join(g, { name, token }) {
  const old = g.players.find((p) => p.token === token);
  if (old) return old;
  check(g.players.length < g.capacity, "Oda dolu.");
  name = String(name || "")
    .trim()
    .replace(/\s+/g, " ");
  check(
    name.length && name.length <= 20 && !/[<>]/.test(name),
    "1–20 karakterlik bir isim girin."
  );
  check(
    !g.players.some(
      (p) => p.name.toLocaleLowerCase("tr") === name.toLocaleLowerCase("tr")
    ),
    "Bu isim kullanımda."
  );
  const p = { id: randomUUID(), token: randomUUID(), name, team: assign(g) };
  g.players.push(p);
  return p;
}
function resetBuzz(g) {
  Object.assign(g, {
    phase: "buzz",
    active: null,
    winner: null,
    first: null,
    duelResult: null,
    notice: "Butona bas!",
    effect: "round",
    deadline: null,
    remaining: null,
  });
}
function buzz(g, b) {
  check(
    g.phase === "buzz" && b.round === g.round && b.seq === g.seq,
    "Buton kapandı."
  );
  const p = g.players.find((p) => p.token === b.token);
  check(p, "Oyuncu bulunamadı.");
  Object.assign(g, {
    phase: "duel",
    winner: p.id,
    active: p.team,
    notice: p.name + " ilk bastı!",
    effect: "buzz",
    undo: null,
  });
}
// Keep unopened answers secret until the host confirms the last ruling.
function review(g) {
  Object.assign(g, {
    phase: "review",
    active: null,
    notice: "Son kararı kontrol et. Cevaplar hâlâ gizli.",
    effect: "none",
    remaining: null,
    deadline: null,
  });
}
function end(g) {
  Object.assign(g, {
    phase: "end",
    active: null,
    notice: "Tur bitti",
    effect: "end",
    undo: null,
    remaining: null,
    deadline: null,
  });
}
function answer(g, b, q) {
  check(["duel", "play"].includes(g.phase));
  const t = g.active,
    opp = other(t);
  const rank = b.action === "wrong" ? -1 : match(q.answers, b.value);
  check(!g.opened[rank], "Bu cevap zaten açıldı. Tekrar deneyin.");
  g.deadline = g.remaining = null;
  if (rank < 0) {
    g.errors[t]++;
    g.effect = "wrong";
  } else {
    g.opened[rank] = t;
    g.scores[t] += points[rank];
    g.effect = "correct";
  }
  if (g.opened.filter(Boolean).length === q.answers.length) return end(g);
  if (Object.values(g.errors).every((n) => n >= 2)) return review(g);
  if (g.phase === "duel") {
    if (g.first === null && rank !== 0) {
      g.first = rank;
      g.active = opp;
      g.notice = label(opp) + " takımın karşılık hakkı";
      return;
    }
    if (g.first === -1 && rank === -1) return resetBuzz(g);
    if (g.first !== null && g.first >= 0 && (rank < 0 || rank > g.first))
      g.active = opp;
    // Compare popularity ranks independently of the points awarded.
    g.duelResult = {
      [t]: rank < 0 ? null : rank + 1,
      [opp]: g.first === null || g.first < 0 ? null : g.first + 1,
      winner: g.active,
    };
    g.phase = "play";
  } else if (rank < 0 && g.errors[opp] < 2) g.active = opp;
  g.notice = label(g.active) + " takım oynuyor";
}
function control(g, b, bank) {
  const id = b.id;
  switch (b.action) {
    case "remove":
      check(g.players.some((p) => p.id === id));
      g.players = g.players.filter((p) => p.id !== id);
      break;
    case "shuffle": {
      check(g.phase === "lobby");
      const all = g.players;
      g.players = [];
      for (const p of all) {
        p.team = assign(g);
        g.players.push(p);
      }
      break;
    }
    case "next": {
      check(["lobby", "end"].includes(g.phase));
      check(g.players.length === g.capacity, "Önce oda dolmalı.");
      const available = bank
        .map((_, i) => i)
        .filter((i) => !g.used.includes(bank[i].question));
      check(available.length, "Odadaki tüm sorular oynandı.");
      g.index = available[randomInt(available.length)];
      g.used.push(bank[g.index].question);
      g.errors = pair();
      g.opened = [];
      g.round++;
      resetBuzz(g);
      break;
    }
    case "reset":
      check(g.phase === "buzz" || (g.phase === "duel" && g.first === null));
      resetBuzz(g);
      break;
    case "answer":
    case "wrong":
      answer(g, b, bank[g.index]);
      break;
    case "end":
      check(["buzz", "duel", "play"].includes(g.phase));
      review(g);
      break;
    case "reveal":
      check(g.phase === "review");
      end(g);
      break;
    case "finish":
      check(g.phase === "end");
      g.phase = "finished";
      g.effect = "finished";
      g.notice = "Maç bitti";
      break;
    case "again":
      check(g.phase === "finished");
      Object.assign(g, {
        scores: pair(),
        round: 0,
        phase: "lobby",
        winner: null,
        duelResult: null,
        errors: pair(),
        index: null,
        opened: [],
        notice: "Rövanş",
        effect: "none",
      });
      break;
    case "start":
    case "pause":
    case "clear":
      check(["duel", "play"].includes(g.phase));
      if (b.action === "start")
        g.deadline = Date.now() + (g.remaining || 20) * 1000;
      if (b.action === "pause" && g.deadline) {
        g.remaining = seconds(g);
        g.deadline = null;
      }
      if (b.action === "clear") g.deadline = g.remaining = null;
      g.effect = "none";
      break;
    default:
      check(false);
  }
}
function seconds(g) {
  return g.deadline
    ? Math.max(0, Math.ceil((g.deadline - Date.now()) / 1000))
    : g.remaining ?? null;
}
function view(g, online, bank, joinUrl) {
  const {
    room,
    capacity,
    phase,
    round,
    scores,
    errors,
    active,
    notice,
    effect,
    seq,
  } = g;
  const players = g.players.map(({ name, id, team }) => ({
    name,
    id,
    team,
    online: online.has(id),
  }));
  const q = bank[g.index];
  const roundScores = pair();
  g.opened.forEach((team, i) => {
    if (team) roundScores[team] += points[i];
  });
  return {
    room,
    capacity,
    phase,
    round,
    scores,
    errors,
    active,
    notice,
    effect,
    seq,
    players,
    joinUrl,
    timer: seconds(g),
    running: seconds(g) > 0 && !!g.deadline,
    winner: players.find((p) => p.id === g.winner) || null,
    question: q?.question || "",
    roundScores,
    duelResult: g.duelResult ?? null,
    awaitingReply: phase === "duel" && g.first !== null,
    canReset: phase === "buzz" || (phase === "duel" && g.first === null),
    canUndo: !!g.undo && phase !== "end",
    answers: q
      ? q.answers.map(([text], i) =>
          g.opened[i] || ["end", "finished"].includes(phase)
            ? { text, team: g.opened[i] || null, points: points[i] }
            : null
        )
      : [],
  };
}
module.exports = { create, join, buzz, view, control, check, seconds, match };
