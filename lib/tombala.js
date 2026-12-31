const {randomInt,randomBytes} = require("node:crypto");
const {check} = require("../game");
const {svg} = require("./actions");
const secret = () => randomBytes(16).toString("hex");
const range = n => Array.from({length:n},(_,i)=>i);
function shuffle(items) {
  for(let i=items.length-1;i>0;i--){
    const j=randomInt(i+1);
    [items[i],items[j]]=[items[j],items[i]];
  }
  return items;
}

// Three rows of five, each decade represented. Values increase down columns.
function ticket(players) {
  for(;;){
    const rows=range(3).map(()=>shuffle(range(9)).slice(0,5));
    if(new Set(rows.flat()).size!==9) continue;
    const card=rows.map(()=>Array(9).fill(null));
    for(const col of range(9)){
      const indices=range(3).filter(i=>rows[i].includes(col));
      const min=col===0?1:10*col;
      const max=col===8?90:10*col+9;
      const values=shuffle(range(max-min+1)).slice(0,indices.length).sort((a,b)=>a-b);
      indices.forEach((i,j)=>card[i][col]=min+values[j]);
    }
    const numbers=new Set(card.flat().filter(Boolean));
    if(!players.some(p=>p.card.flat().every(n=>!n||numbers.has(n)))) return card;
  }
}
function draw(g,number){
  check(g.players.length && !g.awards[2],"Çekiliş başlatılamıyor.");
  check(Number.isInteger(number)&&number>=1&&number<=90&&!g.picks.includes(number));
  g.picks.push(number);
  const hits=new Set(g.picks);
  for(const p of g.players)
    p.lines=p.card.filter(row=>row.every(n=>!n||hits.has(n))).length;
  for(let i=0;i<3;i++){
    if(g.awards[i]) continue;
    const names=g.players.filter(p=>p.lines>=i+1).map(p=>p.name);
    if(names.length) g.awards[i]={names,number};
  }
}
function view(g,player){
  const {room,seq,picks,awards,round}=g;
  return {room,seq,picks,awards,round,players:g.players.map(({name,lines})=>({name,lines})),
    me:player?{name:player.name,card:player.card,lines:player.lines}:null};
}
async function handle(b,{db,pin,origin}){
  const {action,room}=b;
  if(action==="create"||action==="resume"){
    check(pin && typeof b.pin==="string" && b.pin===pin,"Yönetici kodunu kontrol et.");
    if(action==="create"){
      for(let i=0;i<12;i++){
        const code=String(randomInt(1000,10000));
        const g={room:code,seq:0,round:1,invite:secret(),host:secret(),players:[],picks:[],awards:[null,null,null]};
        if((await db("T"+code,-1,g)).ok) return {room:code,host:g.host};
      }
      throw Error("Tekrar dene.");
    }
  }
  check(typeof room==="string"&&/^\d{4}$/.test(room),"Oda kodunu kontrol et.");
  for(let retry=0;retry<12;retry++){
    const {rev,game:g}=await db("T"+room);
    check(g,"Oda bulunamadı.");
    if(action==="resume") return {room,host:g.host};
    const host=b.host===g.host;
    check(host||b.invite===g.invite,"QR kodunu tekrar okut.");
    if(action==="invite"){
      check(host);
      const url=origin+"/tombala?room="+room+"&k="+g.invite;
      return {url,qr:svg(url)};
    }
    const player=g.players.find(p=>p.token===b.token);
    if(action==="state") return view(g,player);
    if(action==="join"){
      check(b.invite===g.invite && typeof b.token==="string" && /^[a-f0-9]{32}$/.test(b.token));
      if(player) return view(g,player);
      check(!g.picks.length,"Çekiliş başladı. Sonraki oyunu bekle.");
      check(g.players.length<10,"Oda dolu.");
      const name=typeof b.name==="string"?b.name.trim().normalize("NFC"):"";
      check(name && name.length<=18 && !/[\p{C}]/u.test(name),"1–18 karakterlik bir takma ad gir.");
      check(!g.players.some(p=>p.name.toLocaleLowerCase("tr")===name.toLocaleLowerCase("tr")),"Bu ad alınmış.");
      const p={token:b.token,name,card:ticket(g.players),lines:0};
      g.players.push(p);
      g.seq++;
      if((await db("T"+room,rev,g)).ok) return view(g,p);
      continue;
    }
    check(host,"Yalnızca sunucu yönetebilir.");
    check(g.seq===b.seq,"Oda güncellendi, tekrar dene.");
    if(action==="draw"){
      const left=range(90).map(n=>n+1).filter(n=>!g.picks.includes(n));
      draw(g,left[randomInt(left.length)]);
    }else if(action==="reset"){
      g.round++;
      g.picks=[];
      g.awards=[null,null,null];
      const dealt=[];
      for(const p of g.players){
        p.lines=0;
        p.card=ticket(dealt);
        dealt.push(p);
      }
    }else throw Error("Geçersiz işlem.");
    g.seq++;
    if((await db("T"+room,rev,g)).ok) return view(g);
  }
  throw Error("Tekrar dene.");
}
module.exports={handle,ticket,draw};
