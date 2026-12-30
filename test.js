const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path");
const { once } = require("node:events");
const { spawn } = require("node:child_process");
const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "alti-"));
for (const f of ["game.js", "server.js", "qr", "public", "lib", "practice.js"])
  fs.cpSync(f, path.join(dir, f), { recursive: true });
fs.mkdirSync(path.join(dir, "private"));
const bank = [1, 2, 3].map((i) => ({
  question: "Demo " + i,
  answers: ["a", "b", "c", "d", "e", "f"].map((x) => [x]),
}));
fs.writeFileSync(
  path.join(dir, "private/questions.json"),
  JSON.stringify(bank)
);
const url = "http://127.0.0.1:31974";
let child,
  pin,
  room,
  seq = 0;
async function start() {
  child = spawn(process.execPath, ["server.js"], {
    cwd: dir,
    env: { ...process.env, PORT: 31974 },
  });
  child.stderr.pipe(process.stderr);
  pin = (await once(child.stdout, "data"))[0].toString().match(/\d{6}/)[0];
}
async function post(route, body) {
  const res = await fetch(url + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room, ...body }),
  });
  return res.json();
}
async function state() {
  const res = await fetch(url + "/events?room=" + room, {
    signal: AbortSignal.timeout(3000),
  });
  const reader = res.body.getReader();
  const data = JSON.parse(
    Buffer.from((await reader.read()).value)
      .toString()
      .split("\n")[0]
      .slice(6)
  );
  await reader.cancel();
  seq = data.seq;
  return data;
}
async function host(action, value) {
  const res = await post("/host", { action, pin, seq, value });
  assert.ok(res.ok, res.error);
  return state();
}
async function test() {
  await start();
  room = (await post("/host", { pin, action: "create", capacity: 6 })).room;
  assert.ok(room);
  assert.match(await (await fetch(url + "/qr?room=" + room)).text(), /^<svg/);
  const players = await Promise.all(
    Array.from({ length: 6 }, (_, i) => post("/join", { name: "Test " + i }))
  );
  assert.ok((await post("/join", { name: "extra" })).error);
  assert.equal(
    (await post("/join", { token: players[0].token })).id,
    players[0].id
  );
  let s = await host("next");
  assert.equal(s.players.filter((p) => p.team === "blue").length, 3);
  assert.ok(s.answers.every((x) => x === null));
  assert.ok(!JSON.stringify(s).includes("token"));
  async function race() {
    const results = await Promise.all(
      players.map((p) => post("/buzz", { token: p.token, round: s.round, seq }))
    );
    assert.equal(results.filter((r) => r.ok).length, 1);
    s = await state();
  }
  await race();
  assert.ok(s.canReset && !s.awaitingReply);
  assert.ok((await post("/host", {pin,seq,action:"reveal"})).error);
  const a = s.active;
  assert.equal((await host("start")).timer, 20);
  await host("pause");
  await host("clear");
  s = await host("answer", "f");
  assert.ok(s.awaitingReply && !s.canReset);
  const b = s.active;
  assert.notEqual(a, b);
  s = await host("answer", "b");
  assert.equal(s.active, b);
  assert.equal(s.scores[b], 15);
  assert.equal(s.scores[a], 35);
  assert.deepEqual(s.duelResult, { [a]:6, [b]:2, winner:b });
  assert.deepEqual(s.roundScores, s.scores);
  s = await host("undo");
  assert.ok(s.awaitingReply && !s.duelResult && !s.answers[1]);
  s = await host("answer","b");
  assert.ok(
    (await post("/host", { pin, seq, action: "answer", value: "b" })).error
  );
  s = await host("wrong");
  assert.equal(s.active, a);
  s = await host("undo");
  assert.equal(s.active, b);
  assert.equal(s.errors[b], 0);
  for (let i = 0; i < 4; i++) s = await host("wrong");
  assert.equal(s.phase, "review");
  assert.equal(s.answers.filter(Boolean).length, 2);
  assert.ok(s.canUndo);
  s = await host("undo");
  assert.equal(s.phase, "play");
  assert.equal(s.errors[a], 1);
  s = await host("wrong");
  s = await host("reveal");
  assert.equal(s.phase, "end");
  assert.ok(!s.canUndo && s.answers.every(Boolean));
  assert.ok((await post("/host",{pin,seq,action:"undo"})).error);
  const first = s.question;
  s = await host("next");
  assert.deepEqual(s.roundScores,{red:0,blue:0});
  assert.equal(s.duelResult,null);
  s = await host("end");
  assert.ok(s.phase==="review" && s.answers.every(x=>x===null));
  s = await host("undo");
  assert.equal(s.phase,"buzz");
  assert.notEqual(s.question, first);
  await race();
  await host("wrong");
  s = await host("wrong");
  assert.equal(s.phase, "buzz");
  await race();
  assert.ok(!s.canUndo && s.canReset);
  s = await host("answer", "a");
  assert.equal(s.duelResult[s.active],1);
  assert.equal(s.phase, "play");
  await host("wrong");
  s = await host("answer", "c");
  s = await host("wrong");
  assert.equal(s.phase,"review");
  s = await host("reveal");
  assert.equal(s.phase, "end");
  await host("finish");
  await host("again");
  child.kill();
  await once(child, "exit");
  await start();
  s = await host("next");
  assert.notEqual(s.question, first);
  await race();
  for (const x of "abcdef") s = await host("answer", x);
  assert.equal(s.phase, "end");
  assert.equal(s.scores.red + s.scores.blue, 135);
  assert.ok((await post("/host", { action: "next", pin, seq })).error);
  console.log(
    "PASS • QR, join, capacity, privacy, concurrent buzz, timer, duel ranks, inverse scores, duplicate, undo, review, reveal lock, round totals, strikes, rematch, restart, exhaustion"
  );
}
test().finally(() => child?.kill());
