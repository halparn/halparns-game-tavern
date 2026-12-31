const assert=require("node:assert/strict");
const {handle,ticket,draw}=require("./lib/tombala");
const {randomBytes}=require("node:crypto");
async function test(){
  for(let i=0;i<1000;i++){
    const card=ticket([]);
    assert.equal(new Set(card.flat().filter(Boolean)).size,15);
    for(const row of card)assert.equal(row.filter(Boolean).length,5);
    for(let j=0;j<9;j++){
      const nums=card.map(row=>row[j]).filter(Boolean);
      assert(nums.length&&nums.every(n=>n>=1&&n<=90&&Math.min(8,Math.floor(n/10))===j));
      assert.deepEqual(nums,[...nums].sort((a,b)=>a-b));
    }
  }
  const tie={awards:[null,null,null],players:["A","B"].map((name,id)=>({name,card:[[1,2,3,4,5],[6,7,8,9,10],[11+id,13,14,15,16]]})),picks:[]};
  for(let i=1;i<=16;i++)draw(tie,i);
  assert.deepEqual(tie.awards.map(a=>a.number),[5,10,16]);
  assert(tie.awards.every(a=>a.names.join("")==="AB"));
  const rooms=new Map(), pin=randomBytes(6).toString("hex");
  const db=(key,expected,payload)=>{
    const row=rooms.get(key);
    if(!payload)return structuredClone(row||{});
    if((row?.rev??-1)!==expected)return {ok:false};
    rooms.set(key,{rev:expected+1,game:structuredClone(payload)});
    return {ok:true};
  };
  const run=b=>handle(b,{db,pin,origin:"https://example.org"});
  await assert.rejects(run({action:"create",pin:"bad"}));
  const host=await run({action:"create",pin});
  const manage=(action,seq)=>run({...host,action,seq});
  const {url,qr}=await manage("invite");
  assert(qr.startsWith("<svg"));
  const guest={room:host.room,invite:new URL(url).searchParams.get("k")};
  const second=await run({action:"create",pin});
  const invite2=new URL((await run({...second,action:"invite"})).url).searchParams.get("k");
  const single={room:second.room,invite:invite2,action:"join",token:"a".repeat(32),name:"Ada"};
  const first=await run(single);
  await assert.rejects(run({...single,name:"ada",token:"b".repeat(32)}));
  await run({...second,action:"draw",seq:first.seq});
  await assert.rejects(run({...single,name:"Efe",token:"c".repeat(32)}));
  assert.deepEqual((await run(single)).me.card,first.me.card);
  await assert.rejects(run({...single,room:guest.room,action:"state"}));
  assert.deepEqual(await run({action:"resume",room:second.room,pin}),second);
  const users=Array.from({length:10},(_,i)=>({...guest,name:"Oyuncu "+i,token:randomBytes(16).toString("hex")}));
  const cards=await Promise.all(users.map(u=>run({...u,action:"join"})));
  assert.equal(new Set(cards.map(s=>s.me.card.flat().filter(Boolean).sort().join())).size,10);
  await assert.rejects(run({...guest,token:"1".repeat(32),action:"join",name:"Fazla"}));
  const status=()=>run({...guest,action:"state"});
  let s=await status();
  assert(!s.me && !/host|token|card|invite/.test(JSON.stringify(s)));
  await assert.rejects(run({...guest,action:"draw",seq:s.seq}));
  await assert.rejects(run({room:host.room,action:"state"}));
  const double=await Promise.allSettled([manage("draw",s.seq),manage("draw",s.seq)]);
  assert.equal(double.filter(r=>r.status==="fulfilled").length,1);
  s=await status();
  assert.equal(s.picks.length,1);
  do{
    s=await manage("draw",s.seq);
    const lines=cards.map(c=>c.me.card.filter(row=>row.every(n=>!n||s.picks.includes(n))).length);
    assert.deepEqual(s.players.map(p=>p.lines),lines);
    for(const [i,a] of s.awards.entries()){
      assert.equal(!!a,lines.some(n=>n>i));
      if(a?.number===s.picks.at(-1))
        assert.deepEqual(a.names.sort(),users.filter((u,j)=>lines[j]>i).map(u=>u.name).sort());
    }
  }while(!s.awards[2]);
  assert.equal(s.picks.length,new Set(s.picks).size);
  await assert.rejects(manage("draw",s.seq));
  const resume=await run({...users[0],action:"state"});
  assert.deepEqual(resume.me.card,cards[0].me.card);
  s=await manage("reset",s.seq);
  assert.equal(s.picks.length,0);
  assert.equal(s.players.length,10);
  assert(!s.awards.some(Boolean));
  assert.notDeepEqual((await run({...users[0],action:"state"})).me.card,resume.me.card);
  console.log("PASS • Tombala • 1000 cards, 10 players, ties, permissions, draw race, awards, reconnect, rematch");
}
test().catch(e=>{console.error(e);process.exitCode=1});
