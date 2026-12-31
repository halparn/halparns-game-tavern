const db=require("../lib/room-db");
const {handle}=require("../lib/tombala");
module.exports=async(req,res)=>{
  res.setHeader("Cache-Control","private, no-store");
  try{
    if(req.method!=="POST" || !req.headers["content-type"]?.startsWith("application/json") ||
       !req.body || JSON.stringify(req.body).length>2048) throw Error("Geçersiz istek.");
    const origin="https://"+(process.env.VERCEL_PROJECT_PRODUCTION_URL||req.headers.host);
    res.status(200).json(await handle(req.body,{db,pin:process.env.TAVERN_PIN,origin}));
  }catch(e){res.status(400).json({error:e.message});}
};
