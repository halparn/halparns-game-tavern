(()=>{
  const query=new URLSearchParams(location.search);
  let room=query.get("room");
  if(!room&&query.get("solo")==="1") return;
  const $=id=>document.getElementById(id);
  const main=document.querySelector("main"), play=document.querySelector(".play");
  const invite=query.get("k"), labels=["1. Çinko","2. Çinko","Tombala"];
  const hostKey=()=> "tombala:host:"+room;
  const tokenKey="tombala:player:"+room+":"+invite;
  let host=!invite&&room?sessionStorage.getItem(hostKey()):null;
  let token=invite?localStorage.getItem(tokenKey):null;
  let current,busy=false,timer,toastTimer;
  const node=(tag,text)=>{
    const el=document.createElement(tag);
    el.textContent=text;
    return el;
  };
  function error(message){
    $("error").textContent=message||"";
    $("error").hidden=!message;
  }
  async function request(action,extra={}){
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),9500);
    try{
      const response=await fetch("/api/tombala",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action,room,host,invite,token,...extra}),signal:controller.signal
      });
      const data=await response.json();
      if(!response.ok) throw Error(data.error||"Oda açılamadı.");
      return data;
    }finally{clearTimeout(timeout)}
  }
  const message=e=>e.name==="AbortError"||e instanceof TypeError||e instanceof SyntaxError
    ?"Bağlantı kesildi. Tekrar dene.":e.message;
  function screen(id){
    for(const key of ["setup","join","waiting","lobby","phone"]) $(key).hidden=key!==id;
    play.hidden=id!=="play";
    main.className=id==="play"?"live":id==="lobby"?"":"compact";
    $("reset").hidden=id!=="play";
    $("awards").hidden=id!=="play"&&id!=="phone";
  }
  function login(resume){
    screen("setup");
    $("roomLabel").hidden=!resume;
    $("code").required=resume;
    $("code").value=resume?room||"":"";
    $("create").textContent=resume?"Odayı aç":"Oda oluştur";
    $("resume").textContent=resume?"Yeni oda oluştur":"Mevcut odayı aç";
  }
  $("resume").onclick=()=>login($("roomLabel").hidden);
  $("setup").onsubmit=async e=>{
    e.preventDefault();
    if(busy) return;
    busy=$("create").disabled=true;
    try{
      const result=await request($("roomLabel").hidden?"create":"resume",{pin:$("pin").value,room:$("code").value});
      room=result.room;
      host=result.host;
      $("pin").value="";
      sessionStorage.setItem(hostKey(),host);
      history.replaceState(null,"","/tombala?room="+room);
      screen("waiting");
      error();
      busy=false;
      start();
    }catch(e){error(message(e))}
    finally{busy=$("create").disabled=false}
  };
  $("join").onsubmit=async e=>{
    e.preventDefault();
    if(busy) return;
    const button=$("join").querySelector("button");
    busy=button.disabled=true;
    try{
      token=token||Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,"0")).join("");
      localStorage.setItem(tokenKey,token);
      const s=await request("join",{name:$("name").value});
      error();
      render(s);
      schedule();
    }catch(e){error(message(e))}
    finally{busy=button.disabled=false}
  };
  function celebrate(index,award){
    $("toast").replaceChildren(labels[index]+"!",node("strong",award.names.join(" · ")));
    $("toast").hidden=false;
    window.burst?.(innerWidth*.28,innerHeight*.6);
    window.burst?.(innerWidth*.72,innerHeight*.6);
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>{$("toast").hidden=true},index===2?3200:2100);
  }
  function phone(s,latest){
    const hits=new Set(s.picks);
    $("nickname").textContent=s.me.name;
    const total=s.me.card.flat().filter(n=>hits.has(n)).length;
    $("progress").textContent=total+" / 15 · "+s.me.lines+" satır";
    $("ticket").replaceChildren(...s.me.card.map(row=>{
      const line=node("div","");
      line.className="line"+(row.every(n=>!n||hits.has(n))?" complete":"");
      for(const n of row){
        const cell=node("b",n||"");
        if(hits.has(n)){
          cell.className=n===latest?"hit new":"hit";
          cell.setAttribute("aria-label",n+" işaretlendi");
        }
        line.append(cell);
      }
      return line;
    }));
    $("hint").textContent=s.awards[2]?"Oyun bitti · "+s.awards[2].names.join(", ")+" tombala yaptı!"
      :latest?"Son taş "+latest+" · "+(s.me.card.flat().includes(latest)?"Kartında işaretlendi":"Kartında yok")
      :"Kartın hazır. Taşlar otomatik işaretlenecek.";
    $("trail").replaceChildren(...s.picks.slice(-6).reverse().map(n=>node("b",n)));
    $("trail").hidden=!latest;
  }
  function board(s,latest){
    const count=s.picks.length;
    $("last").textContent=latest;
    $("drawn").textContent=count;
    $("left").textContent=(90-count)+" kaldı";
    $("take").textContent=s.awards[2]?"Yeni oyun":"Taş Çek";
    $("recent").replaceChildren(...Array.from({length:5},(_,i)=>node("span",s.picks[count-2-i]||"")));
    $("grid").replaceChildren(...Array.from({length:90},(_,i)=>{
      const n=i+1,cell=node("b",n);
      cell.className=n===latest?"latest":s.picks.includes(n)?"drawn":"";
      return cell;
    }));
    $("ball").classList.remove("arrived");
    void $("ball").offsetWidth;
    $("ball").classList.add("arrived");
  }
  function render(s){
    if(current&&current.seq>=s.seq)return;
    const previous=current;
    current=s;
    const latest=s.picks.at(-1);
    if(invite&&!s.me){
      screen("join");
      $("roomTitle").textContent="ODA "+room+" · "+s.players.length+"/10";
      if(latest||s.players.length>=10){
        $("join").querySelector("button").disabled=true;
        error(latest?"Çekiliş başladı. Sonraki oyunu bekle.":"Oda dolu.");
      }else{
        if(previous?.picks.length)error();
        $("join").querySelector("button").disabled=false;
      }
      return;
    }
    if(invite){
      screen("phone");
      phone(s,latest);
    }else if(!latest){
      screen("lobby");
      $("number").textContent="ODA "+room+" · "+s.round+". OYUN";
      $("roster").replaceChildren(...s.players.map(p=>node("span",p.name)));
      $("count").textContent=s.players.length+" / 10 oyuncu";
      $("start").disabled=!s.players.length;
    }else{
      screen("play");
      board(s,latest);
    }
    $("awards").replaceChildren(...s.awards.map((award,i)=>{
      const box=node("div","");
      box.append(node("b",labels[i]),award?award.names.join(", "):"—");
      if(award)box.className="won";
      return box;
    }));
    if(previous&&previous.round===s.round){
      const index=s.awards.findLastIndex((a,i)=>a&&!previous.awards[i]);
      if(index>=0) celebrate(index,s.awards[index]);
    }
  }
  function schedule(){
    clearTimeout(timer);
    timer=setTimeout(start,document.hidden?6000:current?.awards[2]?3000:1200);
  }
  let polling=false,disconnected=false;
  async function start(){
    if(polling||busy){schedule();return}
    polling=true;
    try{
      if(host&&!$("direct").hasAttribute("href")){
        const {url,qr}=await request("invite");
        $("qr").src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(qr);
        $("direct").href=url;
        $("direct").target="_blank";
        $("direct").rel="noopener";
      }
      const s=await request("state");
      if(disconnected){error();disconnected=false}
      render(s);
    }catch(e){
      disconnected=true;
      error(message(e));
      if(!current&&host&&/Oda bulunamadı|QR kodunu tekrar/.test(e.message)){
        login(true);
        return;
      }
    }finally{polling=false}
    schedule();
  }
  async function control(action){
    if(!host||busy||!current||!$("toast").hidden)return;
    if(action==="reset"&&!confirm("Aynı oyunculara yeni kartlar dağıtılsın mı?"))return;
    busy=true;
    $("take").disabled=$("start").disabled=true;
    error();
    try{
      const s=await request(action,{seq:current.seq});
      render(s);
    }catch(e){error(message(e))}
    finally{
      setTimeout(()=>{
        busy=false;
        $("take").disabled=false;
        $("start").disabled=!current.players.length;
      },450);
      schedule();
    }
  }
  $("take").onclick=()=>control(current?.awards[2]?"reset":"draw");
  $("start").onclick=()=>control("draw");
  $("reset").onclick=()=>control("reset");
  $("full").hidden=!document.fullscreenEnabled;
  $("full").onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
  document.addEventListener("keydown",e=>{
    if(e.code==="Space"&&e.target===document.body&&host&&current&&!current.awards[2]){
      e.preventDefault();
      if(!e.repeat&&current.players.length)control("draw");
    }
  });
  document.addEventListener("visibilitychange",()=>{
    if(!document.hidden&&current)start();
  });
  if(room&&(invite||host)){
    screen("waiting");
    start();
  }else login(!!room);
})();
