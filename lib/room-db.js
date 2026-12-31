const { TAVERN_SECRET, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env;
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
module.exports = db;
