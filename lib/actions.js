const QR = require("../qr");
const game = require("../game");
const { check } = game;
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

function control(g, b, bank, practice) {
  check(b.seq === g.seq, "Ekran güncellendi. Tekrar deneyin.");
  if (practice) {
    if (b.action === "remove")
      check(!g.players.find((p) => p.id === b.id)?.bot, "Prova botları sabit.");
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
      const { phase, active, first, scores, opened, errors, notice, winner } =
        g;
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
    } else if (!["start", "pause", "clear"].includes(b.action)) g.undo = null;
    game.control(g, b, bank);
  }
}
module.exports = { control, svg };
