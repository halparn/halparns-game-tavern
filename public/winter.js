(()=>{
 const sky=document.createElement('div')
 sky.id='winter-sky'
 sky.setAttribute('aria-hidden','true')
 document.body.prepend(sky)
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 for(let i=0;i<(innerWidth<650?24:64);i++){
  const flake=document.createElement('i'),size=1+Math.random()**2*4,speed=14+Math.random()*21
  flake.style.cssText='width:'+size+'px;height:'+size+'px;left:'+Math.random()*100+'%;--alpha:'+(0.12+Math.random()*.46)+';--speed:'+speed+'s;animation-delay:-'+Math.random()*speed+'s'
  sky.append(flake)
 }
 window.burst=(x=innerWidth/2,y=innerHeight/2)=>{
  if(reduced.matches)return
  for(let i=0;i<30;i++){
   const spark=document.createElement('i')
   spark.className='win-spark'
   spark.style.left=x+'px';spark.style.top=y+'px'
   spark.style.background=['#ffdf81','#fffbe7','#f8af30','#c52a42','#79cca3'][i%5]
   document.body.append(spark)
   const vx=(Math.random()-.5)*340,vy=-60-Math.random()*300
   const frames=Array.from({length:20},(_,k)=>{
    const t=k/19
    return {transform:'translate('+vx*t+'px,'+(vy*t+300*t*t)+'px) rotate('+t*(Math.random()+i)*34+'deg)',opacity:Math.min(1,4-4*t)}
   })
   spark.animate(frames,{duration:800+Math.random()*400}).finished.finally(()=>spark.remove())
  }
 }
})()
