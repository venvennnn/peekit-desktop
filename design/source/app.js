{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const app=$('#app'),calm=matchMedia('(prefers-reduced-motion: reduce)');
const lerp=(a,b,k)=>a+(b-a)*k,clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const fmt=s=>String(Math.floor(s/60)).padStart(2,'0')+':'+String(Math.floor(s%60)).padStart(2,'0');
const esc=s=>s.replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const ico=(id,c='i')=>`<svg class="${c}" aria-hidden="true"><use href="#${id}"/></svg>`;
const mac=/Mac|iPhone|iPad/.test(navigator.platform);
const src={};for(const k in ART)src[k]='data:image/svg+xml,'+encodeURIComponent(ART[k]);

/* ---------- Springs ----------
   Everything that moves uses one of these. Damping 1 never overshoots; response is
   how quickly it gets there, in seconds. A spring can be redirected at any time and
   keeps its speed, so no animation ever has to finish before you can act. */
const live=new Set();let last=0;
class Spring{
  constructor(x,draw,damp=1,resp=.34){Object.assign(this,{x,t:x,v:0,draw,damp,resp})}
  to(t,o={}){this.t=t;if(o.v!=null)this.v=o.v;this.damp=o.damp??this.damp;this.resp=o.resp??this.resp;this.done=o.done;this.wait=o.wait||0;
    if(calm.matches)return this.set(t);live.add(this);if(!last){last=performance.now();requestAnimationFrame(tick)}return this}
  kick(v){this.v+=v;return this.to(this.t)}
  set(x){this.x=this.t=x;this.v=0;live.delete(this);this.draw(x);const d=this.done;this.done=0;d&&d();return this}
  step(dt){if(this.wait>0){this.wait-=dt;return}const w=2*Math.PI/this.resp;for(let n=Math.ceil(dt/.004),h=dt/n;n--;){this.v+=(-w*w*(this.x-this.t)-2*this.damp*w*this.v)*h;this.x+=this.v*h}
    const e=Math.max(.0005,Math.abs(this.t)*.0004);if(Math.abs(this.x-this.t)<e&&Math.abs(this.v)<e*12){this.set(this.t)}else this.draw(this.x)}
}
function tick(now){const dt=clamp((now-last)/1000,.001,.04);last=now;for(const s of [...live])s.step(dt);if(live.size)requestAnimationFrame(tick);else last=0}

/* One-off moves that never need to be interrupted. SPRING is a sampled spring curve. */
const SPRING='linear(0,.09,.3,.54,.76,.92,1.02,1.07,1.08,1.06,1.03,1.01,1,.995,1)',SOFT='cubic-bezier(.2,.9,.25,1)';
const anim=(el,kf,o={})=>calm.matches||!el?null:el.animate(kf,{duration:420,easing:SPRING,fill:'backwards',...o});
function num(el,n){ // numbers roll like a counter, in the direction they changed
  const old=el.dataset.n;if(old===String(n))return;el.dataset.n=n;el.textContent=n;if(old==null||calm.matches)return;const d=n>+old?1:-1,g=document.createElement('i');g.textContent=old;el.append(g);
  el.animate([{clipPath:'inset(0 -4px)'},{clipPath:'inset(0 -4px)'}],420);const t=document.createElement('span');t.textContent=n;el.firstChild.replaceWith(t);
  anim(t,[{transform:`translateY(${d*100}%)`},{transform:'none'}]);const a=anim(g,[{transform:'none'},{transform:`translateY(${-d*110}%)`}],{duration:260,easing:SOFT,fill:'both'});a.onfinish=()=>{g.remove()}}
function burst(x,y){ // saved for one moment only: every video is ready
  if(calm.matches)return;for(let i=0;i<34;i++){const b=document.createElement('i'),a=-Math.PI/2+(Math.random()-.5)*2.4,v=180+Math.random()*300,h=12+Math.random()*30,r=Math.random()*720-360,k=[];b.className='bit';b.style.cssText=`left:${x}px;top:${y}px;height:${h}px;background:${['#1F4BFF','#FFD23F','#FF7A59','#8FE0C0'][i%4]}`;app.append(b);
    for(let s=0;s<=12;s++){const t=s/12*1.5;k.push({transform:`translate(${Math.cos(a)*v*t}px,${Math.sin(a)*v*t+420*t*t}px) rotate(${r*t}deg)`,opacity:s>9?(12-s)/3:1})}b.animate(k,{duration:1500,fill:'forwards'}).onfinish=()=>b.remove()}}

/* ---------- The character ----------
   Blip is the playhead. It only reacts to things that happen: typing, finding,
   not finding, working and waiting. */
const all=[];
function blip(host){
  host.innerHTML=`<svg class="blip" viewBox="0 0 100 112" width="100%" height="100%" data-mood="idle" aria-hidden="true"><path d="M18 6h64a14 14 0 0 1 14 14v42a14 14 0 0 1-5 10.500L59 103a14 14 0 0 1-18 0L9 72.500A14 14 0 0 1 4 62V20A14 14 0 0 1 18 6z" fill="#FFD23F"/><path d="M96 48v14a14 14 0 0 1-5 10.500L59 103a14 14 0 0 1-18 0L9 72.500A14 14 0 0 1 4 62V48c0 6 2 9 5 12l32 29a14 14 0 0 0 18 0l32-29c3-3 5-6 5-12z" fill="#F0B51F"/>
  <g class="e-open"><g class="lids"><circle cx="33" cy="42" r="13" fill="#fff"/><circle cx="67" cy="42" r="13" fill="#fff"/><g class="pup"><circle cx="33" cy="42" r="7.500" fill="#0C1B4D"/><circle cx="67" cy="42" r="7.500" fill="#0C1B4D"/><circle cx="35.500" cy="39.500" r="2.400" fill="#fff"/><circle cx="69.500" cy="39.500" r="2.400" fill="#fff"/></g></g></g>
  <g class="e-happy" fill="none" stroke="#0C1B4D" stroke-width="6" stroke-linecap="round"><path d="M22 45q11-15 22 0M56 45q11-15 22 0"/></g>
  <g class="e-shut" fill="none" stroke="#0C1B4D" stroke-width="5.500" stroke-linecap="round"><path d="M23 42q10 8 20 0M57 42q10 8 20 0"/></g>
  <g class="m-smile" fill="none" stroke="#0C1B4D" stroke-width="4.500" stroke-linecap="round"><path d="M43 63q7 6 14 0"/></g><g class="m-grin"><path d="M38 60h24c0 18-24 18-24 0z" fill="#0C1B4D"/><path d="M43 69c4-4 10-4 14 0-3 5-11 5-14 0z" fill="#FF7A59"/></g><g class="m-o"><ellipse cx="50" cy="65" rx="4.500" ry="5" fill="#0C1B4D"/></g><g class="m-flat" fill="none" stroke="#0C1B4D" stroke-width="4.500" stroke-linecap="round"><path d="M42 67q8-6 16 0"/></g>
  <g class="z" fill="none" stroke="#1F4BFF" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M88-6h13L88 9h13"/><path d="M106-28h9l-9 10h9"/></g></svg>`;
  const el=$('svg',host),pup=$('.pup',el),lids=$('.lids',el);let px=0,py=0,y=0,sq=0,rot=0;
  const eyes=()=>pup.setAttribute('transform',`translate(${px} ${py})`),body=()=>el.style.transform=`translateY(${y}px) rotate(${rot}deg) scale(${1+sq*.5},${1-sq})`;
  const X=new Spring(0,v=>{px=v;eyes()},1,.22),Y=new Spring(0,v=>{py=v;eyes()},1,.22),J=new Spring(0,v=>{y=Math.min(0,v);if(v>0&&J.v>60&&!hit){hit=1;S.kick(Math.min(9,J.v/90))}body()},.62,.42),S=new Spring(0,v=>{sq=v;body()},.42,.3),R=new Spring(0,v=>{rot=v;body()},.5,.4);let hit=0;
  const b={el,look(x,yy){const r=el.getBoundingClientRect();if(!r.width)return;const dx=x-r.left-r.width/2,dy=yy-r.top-r.height*.4,d=Math.hypot(dx,dy)||1,k=Math.min(1,d/160)*5.500;X.to(dx/d*k);Y.to(dy/d*k)},
    ahead(){X.to(0);Y.to(0)},mood(m){if(el.dataset.mood===m)return b;el.dataset.mood=m;R.to(m==='lost'?-11:m==='sleep'?5:0);return b},
    hop(p=1){hit=0;S.kick(1.5);J.kick(-520*p);return b},nod(){S.kick(2.600);return b},tilt(d){R.to(d)},R,S,
    blink(){lids.style.transform='scaleY(.08)';setTimeout(()=>lids.style.transform='',110)}};
  all.push(b);return b;
}
setInterval(()=>{if(!calm.matches)for(const b of all)if(b.el.isConnected&&Math.random()<.45)b.blink()},2300);

/* ---------- Sample content. The real app shows the person's own files. ---------- */
const FILES=[
 {id:'call',art:'call',span:2,ar:16/9,name:'Flat viewing call.mp4',len:756,home:138,
  s:[[31,'Okay, I’ve got the listing up. Can you see it?',2],[42,'Yes. So before anything else, the deposit is two months’ rent.',2],[55,'And that’s on top of the first month?',1],[124,'What happens when I move out?',1],[138,'You get the deposit back within 30 days of moving out.',2],[149,'Minus painting, if the walls need it.',2],[163,'Can we put that in writing?',1],[171,'Sure, I’ll add it to the lease draft.',2],[418,'Here’s the full breakdown on screen.',2]],
  x:[[28,'2 BHK, third floor'],[196,'Available from 1 February'],[425,'Security deposit ₹90,000'],[610,'House rules: pets allowed']]},
 {id:'pasta',art:'pasta',ar:1,name:'Pasta basics.mp4',len:612,home:215,s:[[12,'Start with the biggest pan you own.',0],[96,'Save a cup of the pasta water.',0],[215,'Basil goes in right at the end, off the heat.',0],[402,'If the sauce splits, add a splash of water.',0]],x:[[20,'Serves 2'],[330,'Simmer for 8 minutes']]},
 {id:'reel',art:'reel',ar:3/4,full:9/16,name:'Renting checklist.mp4',len:38,home:9,homek:'t',s:[[2,'Three things to do before you rent.',1],[24,'Never pay the deposit in cash.',1]],x:[[3,'Before you rent'],[9,'Photograph every room before you pay a deposit'],[17,'Test every tap']]},
 {id:'standup',art:'standup',ar:16/9,name:'Standup recording.mp4',len:1084,home:666,s:[[18,'Morning. Shall we start with the login bug?',1],[240,'I’m still seeing error 403 on the test server.',3],[666,'Let’s ship the fix on Thursday.',2],[902,'I’ll send notes after this.',4]],x:[[245,'403 Forbidden']]},
 {id:'lease',art:'lease',ar:4/5,name:'Screenshot_lease_p2.png',len:0,home:0,homek:'i',s:[],x:[[0,'Refundable deposit ₹90,000, payable on signing'],[0,'Lease agreement']]},
 {id:'paint',art:'paint',ar:4/3,name:'VID-WA0018.mp4',len:114,home:31,s:[[12,'This wall is nearly done.',0],[20,'One more coat by evening.',0],[31,'He said repainting comes out of the deposit.',0],[44,'Then let’s finish it ourselves.',0]],x:[]},
 {id:'router',art:'router',ar:16/9,name:'Router setup.mp4',len:228,home:52,s:[[8,'First, find the back of the router.',0],[52,'The password is on the sticker at the bottom.',0],[140,'Wait for all four lights.',0]],x:[[56,'Wi-Fi password: on label'],[190,'Connected']]},
 {id:'bank',art:'bank',ar:1,name:'Bank app walkthrough.mp4',len:260,home:192,homek:'t',s:[],x:[[40,'Savings account'],[192,'Fixed deposit ₹2,00,000, matures in March'],[230,'Download statement']]}
];
const KN={s:'Spoken',t:'On screen',i:'Image'},KI={s:'s',t:'t',i:'im'},KC={s:'#1F4BFF',t:'#FF7A59',i:'#8FE0C0'};
const kx=f=>f.len?'t':'i';
const hits=(f,q,k='all')=>!q?[]:[...f.s.map(l=>({t:l[0],x:l[1],k:'s'})),...f.x.map(l=>({t:l[0],x:l[1],k:kx(f)}))].filter(m=>m.x.toLowerCase().includes(q)&&(k==='all'||m.k===k)).sort((a,b)=>a.t-b.t);
const lit=(x,q)=>{const i=q?x.toLowerCase().indexOf(q):-1;return i<0?esc(x):esc(x.slice(0,i))+'<mark>'+esc(x.slice(i,i+q.length))+'</mark>'+esc(x.slice(i+q.length))};
const level=(f,j)=>.16+.7*Math.abs(Math.sin(j*1.7+f.len)*Math.cos(j*.43))*(.55+.45*Math.sin(j*.11+f.len)**2);
function fit(c){const d=Math.min(2,devicePixelRatio||1),w=c.clientWidth,h=c.clientHeight;if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}const g=c.getContext('2d');g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);return[g,w,h]}
function bar(g,x,mid,h,w,c){g.fillStyle=c;g.beginPath();g.roundRect?g.roundRect(x-w/2,mid-h/2,w,h,w/2):g.rect(x-w/2,mid-h/2,w,h);g.fill()}

/* ---------- Sliding selector used by tabs, filters and settings ---------- */
function seg(el,on){const i=document.createElement('i');el.prepend(i);let x=0,w=0;const draw=()=>{i.style.transform=`translateX(${x}px)`;i.style.width=w+'px'},A=new Spring(0,v=>{x=v;draw()},1,.26),B=new Spring(0,v=>{w=v;draw()},1,.26);
  const at=()=>$('[aria-pressed=true],[aria-selected=true],[aria-current=page]',el);
  const go=now=>{const b=at();if(!b||!b.offsetWidth)return;const f=now||!B.t?'set':'to';A[f](b.offsetLeft);B[f](b.offsetWidth)};
  el.addEventListener('click',e=>{const b=e.target.closest('button');if(b)on(b)});new ResizeObserver(()=>go(1)).observe(el);return go}

/* ---------- Search wall ---------- */
const search=$('#search'),wall=$('#wall'),form=$('#bar'),q=$('#q'),hero=$('#hero'),recent=$('#recent'),filters=$('#filters'),veil=$('#veil'),none=$('#none'),locked=$('#locked'),B=blip($('#blip'));
let ready=14,W=0,H=0,phone=false,kind='all',term='',view='search',colW=0,wallH=0,dip=0,pk=0,vs=1,begun=false;
const G={};
const mode=new Spring(0,place,1,.42),Dip=new Spring(0,v=>{dip=v;place()},.45,.34),Pk=new Spring(0,v=>{pk=v;place()},.55,.42),Vs=new Spring(1,v=>{vs=v;place()},1,.36),hands=$('#hands');
let uid=0;const inline=a=>{const p='u'+(++uid)+'-';return ART[a].replace(/\bid="/g,'id="'+p).replace(/url\(#/g,'url(#'+p).replace(/href="#/g,'href="#'+p)}; // own ids, so pictures never borrow each other's colours
const artAt=(f,t)=>f.id==='call'&&t>=415&&t<600?'costs':f.art;
const cards=FILES.map(f=>{
  const el=document.createElement('article');el.className='card';
  el.innerHTML=`<button class="pic" aria-label="Open ${esc(f.name)}"><img src="${src[f.art]}" alt="" draggable="false">${f.len?`<span class="scrub"><canvas></canvas></span><span class="head"><b></b></span><span class="dur">${fmt(f.len)}</span>`:''}</button><div class="cap"><p></p><small></small><div class="times"></div></div>`;
  wall.append(el);
  const c={f,el,pic:$('.pic',el),x:0,y:0,o:0,at:f.home};
  const d=()=>{el.style.transform=`translate(${c.x}px,${c.y}px) rotate(${c.X?clamp(c.X.v*.0035,-6,6):0}deg) scale(${.82+.18*c.o})`;el.style.opacity=clamp(c.o*1.3,0,1)}; // cards lean into the direction they travel
  c.X=new Spring(0,v=>{c.x=v;d()},.78,.46);c.Y=new Spring(0,v=>{c.y=v;d()},.78,.46);c.O=new Spring(0,v=>{c.o=v;d()},1,.26);
  c.pic.onclick=()=>open(f,c.at,c.pic);
  if(f.len){ // move across a picture to preview any second, then click to open there
    const cv=$('canvas',el),h=$('.head',el),lb=$('b',h);
    c.pic.addEventListener('pointermove',e=>{if(e.pointerType==='touch')return;const r=c.pic.getBoundingClientRect(),k=clamp((e.clientX-r.left)/r.width,0,1);let t=k*f.len;const ms=hits(f,term,kind);if(ms.length){const m=ms.reduce((a,m)=>Math.abs(m.t-t)<Math.abs(a.t-t)?m:a);t=m.t;if(c.at!==t)$('.cap p',el).innerHTML=lit(m.x,term)}c.at=t; // while searching, only matches count
      
      if(!c.pic.classList.contains('on')){c.pic.classList.add('on');c.S.x=k*r.width}
      const x=t/f.len*r.width;alive(t);c.S.to(x);lb.textContent=fmt(t)});
    // the picture wakes up under the pointer: people talk, and the sound swells around the line
    const box=document.createElement('span');box.className='alive';$('img',el).after(box);
    const alive=t=>{const a=artAt(f,t);if(box.dataset.a!==a){box.dataset.a=a;box.innerHTML=inline(a);$('svg',box).setAttribute('preserveAspectRatio','xMidYMid slice')}const l=f.s.filter(l=>l[0]<=t+2).pop();box.className='alive playing'+(l&&l[2]?' talk'+l[2]:'')};
    c.S=new Spring(0,x=>{const w=c.pic.clientWidth;h.style.transform=`translateX(${x}px)`;lb.style.marginLeft=clamp(x,30,w-30)-x+'px';const[g,cw,hh]=fit(cv);for(let j=0,n=Math.floor(cw/6);j<n;j++){const bx=(j+.5)*cw/n,near=Math.exp(-(((bx-x)/30)**2));bar(g,bx,hh/2,Math.min(1,level(f,j)*.55+near*.45*(.6+.4*Math.sin(j*2.3)))*hh,3.500,bx<x?'#fff':'rgba(255,255,255,.55)')}for(const m of hits(f,term))bar(g,clamp(m.t/f.len*cw,4,cw-4),hh/2,hh*.95,5,m.k==='s'?'#A9BFFF':KC[m.k])},1,.13);
    c.pic.addEventListener('pointerleave',()=>{c.pic.classList.remove('on');box.innerHTML='';delete box.dataset.a;c.at=c.best??f.home;if(c.words)$('.cap p',el).innerHTML=c.words});
  }
  return c;
});
function place(){ // the bar follows the scroll exactly; search mode springs it to the top
  if(!W)return;const s=clamp(mode.x,0,1),room=G.hy-G.dy,sc=clamp(Math.max(0,search.scrollTop),0,room),e=lerp(sc,room,s),k=room?e/room:1;
  const w=lerp(G.hw,G.dw,k),h=lerp(G.hh,G.dh,k),x=(W-w)/2,y=G.hy-e+dip,shown=vs>.02,off=(1-vs)*-120;
  form.style.cssText=`width:${w}px;height:${h}px;transform:translate(${x+off}px,${y}px);opacity:${clamp(vs*1.5-.5,0,1)};visibility:${shown?'visible':'hidden'};border-radius:${lerp(22,17,k)}px`;
  // Big, he peeks over the bar from behind it. As the bar docks he ducks, then pops up inside it.
  const peek=clamp(1-k*2.2,0,1)*pk*vs;
  if(k<.47){const vis=Math.max(0,79*peek),bx=x+w/2-50*G.bs,by=y-vis*G.bs;B.el.parentNode.style.cssText=`transform:translate(${bx+off}px,${by}px) scale(${G.bs});clip-path:inset(-300% -100% ${112-vis}px -100%);visibility:${shown&&vis>.5?'visible':'hidden'};pointer-events:auto`}
  else{const bs=(phone?.29:.3)*clamp((k-.47)/.4,0,1.0);B.el.parentNode.style.cssText=`transform:translate(${x+28-50*bs+off}px,${y+h/2-55*bs}px) scale(${bs});visibility:${shown?'visible':'hidden'};opacity:${vs}`}
  const grip=clamp(1-k*2.6,0,1)*clamp(pk*5,0,1)*vs;hands.style.cssText=`transform:translate(${x+w/2+off}px,${y}px) scale(${G.bs});visibility:${shown&&grip>.01?'visible':'hidden'};--g:${grip}`;
  q.style.paddingLeft=lerp(24,54,k)+'px';
  recent.style.opacity=clamp(1-s*2.5,0,1);hero.style.opacity=clamp(1-k*3,0,1);hero.style.transform=`translateY(${-s*40}px) scale(${1-s*.08})`;recent.inert=s>.5;
  filters.style.opacity=clamp(s*2-1,0,1)*vs;filters.style.transform=`translate(${off}px,${(1-s)*-18}px)`;filters.style.visibility=shown?'visible':'hidden';
  veil.style.opacity=view==='search'?clamp((search.scrollTop-(s>.5?0:room-30))/40,0,1):clamp(($('#'+view).scrollTop-10)/40,0,1);
  veil.style.height=(phone?66:68)+(s>.5&&view==='search'?(phone?86:58):0)*s+'px';
  wall.style.transform=`translate(${G.pad}px,${lerp(G.wy,G.wy2,s)}px)`;
  $('h2',wall).style.opacity=$('#sample').style.opacity=clamp(1-s*3,0,1);
}
function layout(now){ // each picture keeps its own shape; columns pack around it
  if(!W)return;const n=phone?2:W>1250?4:3,gap=phone?14:22,ww=W-G.pad*2;colW=(ww-gap*(n-1))/n;const ys=Array(n).fill(0);wall.style.width=ww+'px';
  const qk=term,list=cards.map(c=>({c,h:hits(c.f,qk,kind)})).filter(r=>!qk||r.h.length);
  if(qk)list.sort((a,b)=>b.h.length-a.h.length);const on=new Set(list.map(r=>r.c));
  for(const c of cards)if(!on.has(c)){c.O.to(0,{resp:.2,damp:1});c.el.inert=true;c.el.style.pointerEvents='none'}
  let nth=0;for(const{c,h}of list){
    const f=c.f,wide=qk&&list.length<3&&f.ar>=1&&!phone,sp=Math.min(wide?2:f.span||1,n),w=colW*sp+gap*(sp-1);c.el.style.width=w+'px';c.pic.style.height=Math.round(w/(wide?16/9:f.ar))+'px';
    const best=qk?(h.find(m=>m.t===f.home)||h[0]):{t:f.home,k:f.homek||'s',x:(f.homek?f.x:f.s).find(l=>l[0]===f.home)[1]};c.best=c.at=best.t;
    const sig=qk+kind+best.t;if(c.sig!==sig){const had=!!$('mark',c.el);c.sig=sig;const p=$('.cap p',c.el);p.classList.toggle('still',had);p.innerHTML=c.words=lit(best.x,qk);const pic=src[artAt(f,best.t)];if($('img',c.el).src!==pic)$('img',c.el).src=pic;$('small',c.el).textContent=f.name;
      const list=qk?h:[best];$('.times',c.el).innerHTML=f.len?list.map(m=>`<button class="k-${m.k}" data-t="${m.t}" aria-label="Play from ${fmt(m.t)}, ${KN[m.k].toLowerCase()}">${ico(KI[m.k])}${fmt(m.t)}</button>`).join(''):`<button class="k-i" data-t="0">${ico('im')}Image</button>`}
    let col=0,y=Infinity;for(let i=0;i+sp<=n;i++){const v=Math.max(...ys.slice(i,i+sp));if(v<y-1){y=v;col=i}}
    const x=col*(colW+gap);for(let i=0;i<sp;i++)ys[col+i]=y+c.el.offsetHeight+(phone?24:32);
    c.el.inert=false;c.el.style.pointerEvents='';
    const w8=now?0:nth++*.028; // one after another, best match first
    if(now){c.X.set(x);c.Y.set(y)}else{if(c.o<.05){c.X.set(x);c.Y.set(y+70)}c.X.to(x,{wait:w8});c.Y.to(y,{wait:w8})}
    if(now)c.O.set(begun?1:0);else{if(c.o<.05&&qk)$$('.times button',c.el).forEach((b,i)=>anim(b,[{transform:'scale(0)'},{transform:'none'}],{delay:w8*1000+170+i*60}));c.O.to(1,{resp:.38,damp:.7,wait:w8})}
  }
  const total=list.reduce((a,r)=>a+r.h.length,0),bot=Math.max(0,...ys);
  none.hidden=!(qk&&!list.length);if(!none.hidden)$('h2',none).textContent=`Nothing for “${q.value.trim()}” yet`;
  locked.hidden=!(qk==='deposit'&&kind==='all');locked.style.top=bot+4+'px';
  $('p',none).textContent=ready<20?`${20-ready} videos are still waiting. The moment you want may be in one of them.`:'Try another word, or check the spelling.';$('.btn',none).hidden=ready===20;
  const C=$('#count');if(!C.firstChild)C.innerHTML='<b class="n"></b><span></span><b class="n"></b><span></span>';C.style.visibility=list.length?'':'hidden';const[n1,s1,n2,s2]=C.children;num(n1,total);num(n2,list.length);s1.textContent=total===1?' match in ':' matches in ';s2.textContent=list.length===1?' file':' files';
  wall.style.height=bot+(qk?110:40)+'px';wallH=bot;search.style.setProperty('--h',0);wall.style.marginBottom='140px';
  for(const b of $$('button',$('#kinds'))){const k=b.dataset.k,c=FILES.reduce((a,f)=>a+hits(f,qk,k).length,0);b.disabled=!c&&k!=='all';b.style.opacity=b.disabled?.45:1}
  return list;
}
let hushed;const NB=blip($('#nblip')),cx=document.createElement('canvas').getContext('2d');
function caret(){const r=form.getBoundingClientRect();cx.font='650 19px Figtree';B.look(r.left+q.offsetLeft+60+cx.measureText(q.value).width,r.top+r.height*(term?.5:1))} // his eyes follow what you type
function find(v,fromUser){
  const was=term;term=v.trim().toLowerCase();if(fromUser){B.S.kick(.7);caret()}$('#clear').hidden=!v;if(term===was)return;
  if(term&&!was)kind='all',setKind();
  mode.to(term?1:0);filters.inert=!term;if(term||was)search.scrollTo({top:0});
  const list=layout()||[];
  clearTimeout(hushed);NB.mood('lost');clearInterval(NB.t);if(term&&!list.length){NB.hop(.25);let d=1;const scan=()=>{NB.look(...(r=>[r.left+r.width/2+(d*=-1)*300,r.top+90])(NB.el.getBoundingClientRect()))};setTimeout(scan,80);NB.t=setInterval(()=>none.hidden?clearInterval(NB.t):scan(),1100)}
  if(!term){B.mood('idle').ahead();return}
  B.mood('look');caret();
  hushed=setTimeout(()=>{if(list.length){B.mood('happy').hop(.32);hushed=setTimeout(()=>B.mood('look'),900)}else B.mood('lost')},220);
}
q.addEventListener('input',()=>find(q.value,1));
q.addEventListener('focus',()=>{if(!term){B.mood('look');const r=form.getBoundingClientRect();B.look(r.left+40,r.top+r.height)}});
q.addEventListener('blur',()=>{if(!term)B.mood('idle').ahead()});
form.onsubmit=e=>{e.preventDefault();const c=cards.filter(c=>!c.el.inert).sort((a,b)=>a.Y.t-b.Y.t||a.X.t-b.X.t)[0];if(term&&c&&none.hidden)open(c.f,c.best,c.pic)};
$('#clear').onclick=()=>{q.value='';find('');q.focus()};
recent.insertAdjacentHTML('beforeend',['deposit','password','basil','error'].map(w=>`<button>${w}</button>`).join(''));
recent.onclick=e=>{const b=e.target.closest('button');if(b){q.value=b.textContent;Dip.kick(120);find(q.value)}};
wall.addEventListener('click',e=>{const b=e.target.closest('.times button');if(b){const c=cards.find(c=>c.el.contains(b));open(c.f,+b.dataset.t,c.pic)}});
search.addEventListener('scroll',place,{passive:true});
$('#kinds').innerHTML=[['all','All'],['s','Spoken'],['t','On screen'],['i','Images']].map(([k,l])=>`<button data-k="${k}" aria-pressed="${k==='all'}">${l}</button>`).join('');
const kindGo=seg($('#kinds'),b=>{kind=b.dataset.k;setKind();search.scrollTo({top:0});layout()});
function setKind(){for(const b of $$('button',$('#kinds')))b.setAttribute('aria-pressed',b.dataset.k===kind);kindGo()}
app.addEventListener('pointermove',e=>{if(e.pointerType!=='touch'&&!term&&view==='search'&&!P.f)B.look(e.clientX,e.clientY)});

/* ---------- Moving between views ---------- */
const navGo=seg($('#nav'),()=>{});
function go(v){const tabs=['search','library','settings'],dir=Math.sign(tabs.indexOf(v)-tabs.indexOf(view)),was=view;if(v===view){$('#'+v).scrollTo({top:0,behavior:calm.matches?'auto':'smooth'});return}view=v;for(const x of ['search','library','settings'])$('#'+x).inert=x!==v;
  for(const b of $$('#nav button,#tabs button'))b.dataset.go===v?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current');navGo();filters.inert=v!=='search'||!term;Vs.to(v==='search'?1:0,{resp:v==='search'?.4:.22});
  anim($('#'+was),[{transform:'none'},{transform:`translateX(${-dir*70}px)`}],{duration:200,easing:SOFT});anim($('#'+v),[{transform:`translateX(${dir*110}px)`},{transform:'none'}],{duration:460,easing:SOFT});
  for(const b of $$(`[data-go=${v}] .i`))anim(b,[{transform:'scale(.6) rotate(-14deg)'},{transform:'none'}],{duration:500});
  if(v==='library'){status();LB.S.x=.5;LB.hop(.5);$$('#pips i').forEach((p,i)=>anim(p,[{transform:'scaleY(0)'},{transform:'none'}],{delay:80+i*18}))}if(v==='search'&&!term)peekaboo()}
for(const v of ['library','settings'])$('#'+v).addEventListener('scroll',place,{passive:true});
app.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b)go(b.dataset.go)});

/* ---------- Player ----------
   The picture you tap is the picture that plays: it grows from its card and returns
   to it. On a phone you can drag it away. */
const player=$('#player'),frame=$('#frame'),shade=$('#shade'),lines=$('#lines'),track=$('#track'),cv=$('canvas',track),PB=blip($('#pip'));
const P={f:null,t:0,p:0,drag:0,tab:'s',play:false,from:null,follow:true,lean:0};
const Open=new Spring(0,v=>{P.p=v;paint()},1,.4),Pull=new Spring(0,v=>{P.drag=v;paint()},.82,.34),Head=new Spring(0,v=>{P.t=v;drawTrack();sync()},1,.28),Scr=new Spring(0,v=>{lines.scrollTop=v},1,.5),Lean=new Spring(0,v=>{P.lean=v;pip()},.45,.4),Grow=new Spring(0,()=>drawTrack(),1,.8);
const pipEl=$('#pip'),rip=[];
function pip(){const L=P.leap;let y=0,r=P.lean;if(L){const k=clamp((P.t-L.a)/(L.b-L.a||1),0,1);y=-4*k*(1-k)*L.h;r=L.flip*360*k}pipEl.style.transformOrigin=L?'50% 48%':'50% 100%';pipEl.style.transform=`translateY(${y}px) rotate(${r}deg)`}
function ripple(t,p=1){if(calm.matches)return;rip.push({t,p,at:performance.now()});if(rip.length===1)requestAnimationFrame(function go(){const n=performance.now();while(rip.length&&n-rip[0].at>1500)rip.shift();drawTrack();if(rip.length)requestAnimationFrame(go)})}
const rel=r=>{const a=app.getBoundingClientRect();return{x:r.left-a.left,y:r.top-a.top,w:r.width,h:r.height}};
function slot(){const s=rel($('#slot').getBoundingClientRect()),ar=P.f.full||(P.f.ar&&16/9),w=Math.min(s.w,s.h*ar),h=w/ar;return{x:s.x+(s.w-w)/2,y:s.y+(s.h-h)/2,w,h}}
function paint(){
  if(!P.f)return;const a=P.from&&P.from.isConnected&&P.from.offsetWidth?rel(P.from.getBoundingClientRect()):{x:W/2-80,y:H,w:160,h:90},b=slot(),k=P.p,d=P.drag,z=1-clamp(d/900,0,.22);
  const cen=(b.x+b.w/2)-(a.x+a.w/2),arc=Math.sin(Math.PI*clamp(k,0,1)),x=lerp(a.x,b.x,k)+b.w*(1-z)/2*k,y=lerp(a.y,b.y,k)+d*k-arc*Math.min(46,Math.abs(cen)*.12),w=lerp(a.w,b.w,k)*lerp(1,z,k),h=lerp(a.h,b.h,k)*lerp(1,z,k);
  frame.style.width=w+'px';frame.style.height=h+'px';frame.style.transform=`translate(${x}px,${y}px) rotate(${clamp(cen*.012,-5,5)*arc}deg)`;search.style.transform=k>.001&&view==='search'?`scale(${1-.07*k*(1-clamp(d/420,0,1))})`:'';frame.style.borderRadius=(phone&&d<4?lerp(20,b.w<W-2?20:0,k):lerp(20,24,k))+'px';
  const o=clamp(k,0,1)*(1-clamp(d/420,0,.75));shade.style.opacity=o;
  for(const el of player.children)if(el.id!=='slot'){el.style.opacity=clamp(k*1.6-.6,0,1)*(1-clamp(d/160,0,1))}
  $('#side').style.transform=phone?`translateY(${(1-k)*50}px)`:`translateX(${(1-k)*60}px)`;$('#ctl').style.transform=`translateY(${(1-k)*30}px)`;
}
function scene(){const f=P.f,a=artAt(f,P.t);if(frame.dataset.a!==a){frame.dataset.a=a;frame.innerHTML=inline(a);$('svg',frame).setAttribute('preserveAspectRatio','xMidYMid slice');$('svg',frame).setAttribute('aria-hidden','true')}}
function open(f,t,from){
  if(P.from)P.from.style.visibility='';Object.assign(P,{f,from,tab:hits(f,term).find(m=>m.t===t)?.k==='s'||(!term&&f.s.some(l=>l[0]===t))?'s':f.s.some(l=>Math.abs(l[0]-t)<.5)?'s':f.x.some(l=>Math.abs(l[0]-t)<.5)||!f.s.length?'x':'s',follow:true});
  player.hidden=frame.hidden=shade.hidden=false;player.classList.toggle('still',!f.len);$('#ctl').hidden=!f.len;$('#phead h2').textContent=f.name;frame.dataset.a='';from.style.visibility='hidden';from.classList.remove('on');
  for(const b of $$('#ptabs button'))b.setAttribute('aria-selected',(b.textContent==='Spoken')===(P.tab==='s'));
  $('#ptabs').hidden=!f.len;Pull.set(0);P.t=t;Head.set(t);script();paint();
  for(const v of ['#search','#top','#tabs','#bar','#filters'])$(v).inert=true;
  P.leap=null;rip.length=0;search.classList.toggle('under',view==='search');Grow.set(0);cascade(120);Open.to(1,{damp:.8,resp:.46,done(){ptab(1)}});Grow.to(1,{wait:.12,done(){if(P.f)ripple(P.t)}});setTimeout(()=>{if(P.f===f&&f.len){PB.mood('happy').hop(.35);setTimeout(()=>P.f&&PB.mood('idle'),800)}},420);$$('#mid button').forEach((b,i)=>anim(b,[{transform:'scale(.4)'},{transform:'none'}],{delay:160+[1,0,1][i]*70}));playing(!!f.len);$('#close').focus({preventScroll:true});
}
function shut(v=0){if(!P.f)return;playing(false);const f=P.from;P.t=P.f.home;scene();Pull.to(0);Open.to(0,{damp:.86,resp:.36,v,done(){if(Open.t)return;search.style.transform='';search.classList.remove('under');anim(f,[{transform:'scale(1.025,.97)'},{transform:'none'}],{duration:380});f.style.visibility='';player.hidden=frame.hidden=shade.hidden=true;frame.innerHTML='';P.f=null;$('#search').inert=view!=='search';for(const v of ['#top','#tabs','#bar'])$(v).inert=false;filters.inert=!term;f.focus?.({preventScroll:true})}})}
let clock=0;
function playing(on){P.play=on;frame.classList.toggle('playing',on);const ic=on?'#pa':'#pl';if($('#play use').getAttribute('href')!==ic){$('#play use').setAttribute('href',ic);anim($('#play .i'),[{transform:`scale(.3) rotate(${on?90:-90}deg)`},{transform:'none'}],{duration:380})}$('#play').setAttribute('aria-label',on?'Pause':'Play');PB.mood(on?'idle':'idle');if(on&&!clock){clock=performance.now();requestAnimationFrame(run)}sync()}
function run(now){const dt=Math.max(0,(now-clock)/1000);if(!P.play||!P.f){clock=0;return}clock=now;if(!live.has(Head)&&!P.hold){P.t=Head.x=Head.t=Math.min(P.f.len,P.t+Math.min(dt,.1));if(P.t>=P.f.len)playing(false);drawTrack();sync()}requestAnimationFrame(run)}
const words=h=>h.split(/(<[^>]+>|\s+)/).map(w=>!w||/^[<\s]/.test(w)?w:`<span class="w">${w}</span>`).join('');
function cascade(d=0){const L=$$('button',lines);L.forEach((b,j)=>{const k=j-Math.max(0,cur);if(Math.abs(k)<9)anim(b,[{opacity:0,transform:`translateY(${k<0?-34:44}px)`},{opacity:1,transform:'none'}],{duration:560,easing:SOFT,delay:d+Math.abs(k)*45})})}
const src2=()=>P.tab==='s'?P.f.s:P.f.x;let cur=-2;
function script(){const f=P.f,L=src2();lines.innerHTML=(f.len?'':'<p style="padding-bottom:14px">Text found in this image</p>')+(L.length?L.map((l,i)=>`<button data-i="${i}">${f.len?`<small>${fmt(l[0])}</small>`:''}${words(lit(l[1],term))}</button>`).join(''):`<p>${P.tab==='s'?'Nobody speaks in this video.':'No text appears in this video.'}</p>`);cur=-2;sync(1)}
function sync(now){
  const f=P.f;if(!f)return;scene();$('#clock').innerHTML=`${fmt(P.t)} <span>/ ${fmt(f.len)}</span>`;track.setAttribute('aria-valuemin',0);track.setAttribute('aria-valuemax',f.len);track.setAttribute('aria-valuenow',Math.round(P.t));track.setAttribute('aria-valuetext',fmt(P.t));
  const sp=f.s.filter(l=>l[0]<=P.t+.05).pop(),talk=P.play&&sp&&P.t-sp[0]<Math.max(2.2,sp[1].length*.062)?sp[2]:0;for(let i=1;i<5;i++)frame.classList.toggle('talk'+i,talk===i);
  const L=src2();let i=-1;L.forEach((l,j)=>{if(l[0]<=P.t+.05)i=j});if(!f.len)i=term?Math.max(0,L.findIndex(l=>l[1].toLowerCase().includes(term))):0;
  if(i!==cur){cur=i;$$('button',lines).forEach((b,j)=>b.classList.toggle('now',j===i));if(P.follow)center(now)}
  if(i>=0&&f.len){const W=$$('.now .w',lines),l=L[i],k=P.tab==='s'&&P.play&&!P.hold?(P.t-l[0])/Math.max(1.2,l[1].length*.058):2;W.forEach((w,j)=>w.classList.toggle('on',j<=k*W.length))} // words light up as they are said
}
function center(now){const b=$('.now',lines)||$('button',lines);if(!b)return;const y=clamp(b.offsetTop-lines.offsetTop+b.offsetHeight/2-lines.clientHeight*.42,0,lines.scrollHeight);now?Scr.set(y):(Scr.x=lines.scrollTop,Scr.to(y))}
function follow(on){P.follow=on;$('#follow').hidden=on;if(on)center()}
for(const e of ['wheel','touchmove'])lines.addEventListener(e,()=>{live.delete(Scr);Scr.v=0;if(P.follow&&P.f?.len&&src2().length>2)follow(false)},{passive:true});
$('#follow').onclick=()=>follow(true);
lines.onclick=e=>{const b=e.target.closest('button');if(b&&P.f.len){seek(src2()[b.dataset.i][0],1);follow(true)}};
const ptab=seg($('#ptabs'),b=>{for(const x of $$('#ptabs button'))x.setAttribute('aria-selected',x===b);P.tab=b.textContent==='Spoken'?'s':'x';ptab();script();cascade();follow(true)});
function drawTrack(){ // bars near the playhead swell, matches stand tall in their own colour
  const f=P.f;if(!f||!f.len)return;const[g,w,h]=fit(cv);if(!w)return;const n=Math.floor(w/7),px=P.t/f.len*w,ms=hits(f,term),gr=Grow.x,now=performance.now(),wav=x=>{let s=0;for(const r of rip){const a=(now-r.at)/1000,d=Math.abs(x-r.t/f.len*w);s+=r.p*Math.exp(-(((d-a*620)/30)**2))*Math.exp(-a*2.2)}return s},up=x=>{const k=clamp(gr*2-Math.abs(x-px)/w*1.1,0,1);return k*k*(3-2*k)};
  for(let j=0;j<n;j++){const x=(j+.5)*w/n,near=Math.exp(-(((x-px)/34)**2)),l=Math.min(1,level(f,j)*.62+near*.3*(.6+.4*Math.sin(j*2.3))+wav(x)*.5)*up(x);if(ms.some(m=>Math.abs(m.t/f.len*w-x)<6))continue;bar(g,x,h/2,Math.max(5,l*h),3.500,x<=px?'#fff':'#4A5C9F')}
  for(const m of ms){const x=clamp(m.t/f.len*w,4,w-4);bar(g,x,h/2,Math.max(7,h*.94*up(x)),7+wav(x)*3,m.k==='s'?'#8FA8FF':KC[m.k])}
  $('#phd').style.transform=`translateX(${clamp(px,2,w-2)}px)`;if(P.leap)pip();
}
function seek(t,leap){ // he leaps from match to match; a long way earns a somersault
  t=clamp(t,0,P.f.len);const a=P.t,far=Math.abs(t-a)/P.f.len*track.clientWidth;Head.x=a;
  if(leap&&far>14&&!calm.matches){P.leap={a,b:t,h:clamp(far*.3,22,phone?34:52),flip:far>110?Math.sign(t-a):0};PB.S.kick(3);PB.mood('look');Head.v=0;Head.to(t,{damp:1,resp:clamp(.36+far/2600,.36,.6),done(){P.leap=null;P.lean=0;pip();PB.S.kick(7);PB.mood('happy');ripple(t,1.2);setTimeout(()=>P.f&&PB.mood('idle'),650)}})}
  else{P.leap=null;Head.to(t,{damp:1,resp:.28});Lean.kick((t-a)>0?-160:160)}}
{let id=null,lx=0;const at=e=>{const r=track.getBoundingClientRect(),k=clamp((e.clientX-r.left)/r.width,0,1);let t=k*P.f.len;const m=hits(P.f,term).find(m=>Math.abs(m.t/P.f.len-k)*r.width<8);return m?m.t:t};
 track.addEventListener('pointerdown',e=>{id=e.pointerId;track.setPointerCapture(id);P.hold=true;P.leap=null;lx=e.clientX;PB.mood('look');Head.x=P.t;Head.to(at(e),{resp:.16});P.follow=true;$('#follow').hidden=true;e.preventDefault();track.focus({preventScroll:true})});
 track.addEventListener('pointermove',e=>{if(e.pointerId!==id)return;const nt=at(e),hit=hits(P.f,term).some(m=>m.t===nt);if(hit&&P.t!==nt){ripple(nt,.8);PB.nod()}Head.set(nt);Lean.to(clamp((lx-e.clientX)*2,-22,22),{resp:.14,damp:1});lx=e.clientX});
 const up=e=>{if(e.pointerId!==id)return;id=null;P.hold=false;Lean.to(0,{resp:.4,damp:.42});PB.mood('idle').ahead();const m=hits(P.f,term).find(m=>m.t===P.t);if(m)PB.nod()};track.addEventListener('pointerup',up);track.addEventListener('pointercancel',up)}
track.addEventListener('keydown',e=>{const d={ArrowRight:5,ArrowLeft:-5}[e.key];if(d){e.preventDefault();e.stopPropagation();seek(Head.t+d)}});
const jump=d=>{const ms=hits(P.f,term).map(m=>m.t),L=[...new Set(ms.length?ms:src2().map(l=>l[0]))].sort((a,b)=>a-b);if(!L.length)return;const t=Head.t,n=d>0?L.find(x=>x>t+.6)??L[0]:[...L].reverse().find(x=>x<t-.6)??L[L.length-1];const k=hits(P.f,term).find(m=>m.t===n)?.k;const want=k==='t'?'x':k==='s'?'s':P.tab;if(want!==P.tab)$$('#ptabs button')[want==='s'?0:1].click();seek(n,1);follow(true)};
$('#next').onclick=()=>jump(1);$('#prev').onclick=()=>jump(-1);$('#play').onclick=()=>{if(P.t>=P.f.len)Head.set(0);playing(!P.play)};$('#close').onclick=()=>shut();
$('#copy').onclick=()=>{const l=src2()[Math.max(0,cur)];if(l)navigator.clipboard?.writeText(l[1]).catch(()=>{});toast('Line copied')};
$('#clip').onclick=()=>toast(`Clip ready: ${fmt(Math.max(0,P.t-5))} to ${fmt(Math.min(P.f.len,P.t+10))}`);$('#reveal').onclick=()=>toast('Opens the folder in the real app');
{let id=null,y0=0,ly=0,lt=0,v=0,moved=0; // drag the picture down to put it away
 frame.addEventListener('pointerdown',e=>{if(!P.f||Open.t<1)return;id=e.pointerId;frame.setPointerCapture(id);y0=e.clientY-Pull.x;ly=e.clientY;lt=e.timeStamp;v=0;moved=0});
 frame.addEventListener('pointermove',e=>{if(e.pointerId!==id)return;const d=e.clientY-y0;moved=Math.max(moved,Math.abs(d));if(moved<6)return;const dt=Math.max(1,e.timeStamp-lt);v=v*.6+(e.clientY-ly)/dt*1000*.4;ly=e.clientY;lt=e.timeStamp;Pull.set(d<0?-(1-1/(-d*.55/300+1))*300:d)});
 const up=e=>{if(e.pointerId!==id)return;id=null;if(moved<6){if(P.f.len)$('#play').click();return}if(Pull.x+v*.12>140)shut();else Pull.to(0,{v,damp:.82})};frame.addEventListener('pointerup',up);frame.addEventListener('pointercancel',up)}

/* ---------- Library ---------- */
const LB=blip($('#lblip')),jobs=[['Weekly review.mp4','standup',1104,.38],['Screen recording 0412.mp4','bank',382,0],['Pasta class.mp4','pasta',2470,0],['VID-WA0031.mp4','paint',167,0],['Lease walkthrough.mp4','costs',540,0],['Router reset.mp4','router',95,0]].map(([name,art,len,p])=>({name,art,len,p}));
let on=false,jt=0;
$('#queue').innerHTML=jobs.map(j=>`<div class="job"><div class="shot"><img class="g" src="${src[j.art]}" alt=""><img class="c" src="${src[j.art]}" alt=""><span class="ln"></span><span class="ok">${ico('ok')}</span></div><b>${esc(j.name)}</b><small></small></div>`).join('');
jobs.forEach((j,i)=>{j.el=$$('.job')[i];j.C=new Spring(0,v=>$('.ok',j.el).style.transform=`scale(${v})`,.55,.38)});
function showJob(j,k){const first=jobs.find(x=>x.p<1)===j;$('.c',j.el).style.clipPath=`inset(0 ${100-j.p*100}% 0 0)`;$('.ln',j.el).style.left=j.p*100+'%';j.el.classList.toggle('run',on&&first);$('small',j.el).textContent=j.p>=1?'Ready to search':first?(on?`Listening, ${fmt(j.p*j.len)} of ${fmt(j.len)}`:j.p?`Paused at ${fmt(j.p*j.len)} of ${fmt(j.len)}`:`Next, ${fmt(j.len)} long`):`${fmt(j.len)} long`}
$('#pips').innerHTML=Array.from({length:20},(_,i)=>`<i style="height:${Math.round(34+62*Math.abs(Math.sin(i*1.9+1)*Math.cos(i*.6)))}%"><b></b></i>`).join('');
const pips=()=>$$('#pips b').forEach((b,i)=>b.style.transform=`scaleY(${i<ready?1:i===ready?(jobs.find(j=>j.p<1)?.p||0):0})`);
function status(){const left=20-ready,h=$('#status h1');if(left){if(!$('.n',h))h.innerHTML='<b class="n"></b> of your 20 latest videos are ready';num($('.n',h),ready)}else h.textContent='Everything is ready to search';pips();
  $('#status p').textContent=!left?'New videos will join on their own.':on?'You can keep using your device.':'Paused on battery. Plug in, or start now.';
  $('#run').innerHTML=!left?'Search them':on?`${ico('pa')}Pause`:`Process now`;LB.mood(!left?'happy':on?'listen':'sleep');jobs.forEach(showJob)}
$('#run').onclick=()=>{if(ready===20)return go('search');on=!on;status();LB.hop(on?.55:.2);if(on){jt=performance.now();requestAnimationFrame(work)}};
let beat=0;
function work(now){if(!on)return;const dt=clamp((now-jt)/1000,0,.1);jt=now;const j=jobs.find(j=>j.p<1);if(!j)return;j.p=Math.min(1,j.p+dt/3.4);beat+=dt;if(beat>.52&&view==='library'){beat=0;LB.S.kick(.9)}
  if(j.p>=1){ready++;j.C.to(1);showJob(j);if(ready===20)on=false;status();LB.mood('happy').hop(ready===20?1:.5);if(ready<20)setTimeout(()=>on&&LB.mood('listen'),700);
    anim($('.shot',j.el),[{transform:'scale(1)'},{transform:'scale(1.05)',offset:.3},{transform:'none'}],{duration:480,easing:'ease-out'});anim($$('#pips i')[ready-1],[{transform:'translateY(0)'},{transform:'translateY(-12px)',offset:.35},{transform:'none'}],{duration:460,easing:'ease-out'});
    if(ready===20&&view==='library'){const r=rel(LB.el.getBoundingClientRect());burst(r.x+r.w/2,r.y+r.h/2)}}else{showJob(j);pips()}requestAnimationFrame(work)}
$('#folders').innerHTML=[['Screen Recordings','46 videos','bank'],['Videos','112 videos','pasta'],['Downloads','18 videos','paint'],['Screenshots','640 images','lease']].map(([n,c,a],i)=>`<label><img src="${src[a]}" alt=""><span><b>${n}</b><small>${c}</small></span><input class="sw" type="checkbox" id="f${i}" checked></label>`).join('');
$('#drop').onclick=()=>toast('Opens the folder picker in the real app');

/* ---------- Unlock sheet, quick search, toast ---------- */
const dim=$('#dim'),sheet=$('#sheet'),quick=$('#quick'),SB=blip($('#sblip')),fan=$('#fan');fan.innerHTML=['paint','pasta','router'].map(a=>`<img src="${src[a]}" alt="">`).join('');const Fan=new Spring(0,v=>$$('img',fan).forEach((m,i)=>{const s=i-1;m.style.transform=`translate(${s*v*104}px,${Math.abs(s)*v*16-(1-v)*-30}px) rotate(${s*v*11}deg) scale(${.7+.3*v})`;m.style.filter=`grayscale(${clamp(1-v,0,1)})`}),.58,.5);let sy=1,back=null;
const Sheet=new Spring(1,v=>{sy=v;sheet.style.transform=`translateY(${v*100}%)`;dim.style.opacity=clamp(1-v,0,1)},.86,.36);
function unlock(){back=document.activeElement;dim.hidden=sheet.hidden=false;Sheet.set(1);Fan.set(0);SB.mood('idle');Sheet.to(0);Fan.to(1,{wait:.2});setTimeout(()=>SB.mood('happy').hop(.6),330);$('#buy').focus({preventScroll:true})}
function closeSheet(v=0){Sheet.to(1,{v,damp:1,done(){if(Sheet.t){sheet.hidden=dim.hidden=true;back?.focus?.({preventScroll:true})}}})}
{let id=null,y0=0,v=0,ly=0,lt=0;sheet.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;id=e.pointerId;sheet.setPointerCapture(id);y0=e.clientY-Sheet.x*sheet.offsetHeight;ly=e.clientY;lt=e.timeStamp;v=0});sheet.addEventListener('pointermove',e=>{if(e.pointerId!==id)return;const h=sheet.offsetHeight,d=(e.clientY-y0)/h,dt=Math.max(1,e.timeStamp-lt);v=v*.6+(e.clientY-ly)/dt*1000/h*.4;ly=e.clientY;lt=e.timeStamp;Sheet.set(d<0?d*.18:d)});const up=e=>{if(e.pointerId!==id)return;id=null;Sheet.x+v*.15>.35?closeSheet(v):Sheet.to(0,{v,damp:.82})};sheet.addEventListener('pointerup',up);sheet.addEventListener('pointercancel',up)}
locked.onclick=unlock;$('#later').onclick=()=>closeSheet();$('#buy').onclick=()=>{closeSheet();toast('Opens the checkout in the real app')};
app.addEventListener('click',e=>{if(e.target.closest('[data-unlock]'))unlock();if(e.target.closest('[data-clear]'))toast('Asks you to confirm in the real app')});
const QB=blip($('#qblip')),qq=$('#qq'),ql=$('#ql');let qi=0,qr=[];
function qshow(){const t=qq.value.trim().toLowerCase();qr=FILES.flatMap(f=>hits(f,t).map(m=>({f,...m}))).slice(0,5);qi=clamp(qi,0,Math.max(0,qr.length-1));QB.mood(!t?'look':qr.length?'happy':'lost');
  ql.innerHTML=qr.length?qr.map((r,i)=>`<button role="option" aria-selected="${i===qi}" data-i="${i}" tabindex="-1"><img src="${src[r.f.id==='call'&&r.t===425?'costs':r.f.art]}" alt=""><span>${lit(r.x,t)}<small>${esc(r.f.name)}</small></span><em>${r.f.len?fmt(r.t):'Image'}</em></button>`).join(''):`<p>${t?'No matches yet. Try another word.':'Type a word. Press Enter to open that second.'}</p>`}
function quickOpen(){if(P.f||!quick.hidden)return;back=document.activeElement;dim.hidden=quick.hidden=false;dim.style.opacity=1;qi=0;qshow();qq.focus();qq.select()} // opens instantly: it's used too often to wait for
function quickShut(){quick.hidden=dim.hidden=true;back?.focus?.({preventScroll:true})}
function quickGo(i){const r=qr[i];if(!r)return;const im=$$('img',ql)[i],box=im.getBoundingClientRect(),ghost=document.createElement('div'),a=app.getBoundingClientRect();ghost.style.cssText=`position:absolute;left:${box.left-a.left}px;top:${box.top-a.top}px;width:${box.width}px;height:${box.height}px`;app.append(ghost);quickShut();if(q.value!==qq.value){go('search');q.value=qq.value;find(q.value)}open(r.f,r.t,ghost);setTimeout(()=>{const c=cards.find(c=>c.f===r.f);if(P.f===r.f){P.from=c.pic;c.pic.style.visibility='hidden'}ghost.remove()},700)}
qq.oninput=()=>{qi=0;qshow()};qq.onkeydown=e=>{const d={ArrowDown:1,ArrowUp:-1}[e.key];if(d){e.preventDefault();qi=clamp(qi+d,0,qr.length-1);qshow()}if(e.key==='Enter')quickGo(qi)};
ql.onclick=e=>{const b=e.target.closest('button');if(b)quickGo(+b.dataset.i)};
dim.onclick=()=>quick.hidden?closeSheet():quickShut();$('#openquick').onclick=quickOpen;$('#openquick').textContent=mac?'⌘ K':'Ctrl K';for(const k of $$('[data-key]'))k.textContent=(mac?'⌘ + ':'Ctrl + ')+k.dataset.key;
const te=$('#toast');let tt;const Toast=new Spring(0,v=>{te.style.opacity=clamp(v,0,1);te.style.transform=`translate(-50%,${(1-v)*24}px)`},.8,.34);function toast(m){te.textContent=m;Toast.to(1);clearTimeout(tt);tt=setTimeout(()=>Toast.to(0),2200)}
addEventListener('keydown',e=>{
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();quick.hidden?!phone&&quickOpen():quickShut();return}
  if(e.key==='Escape'){if(!quick.hidden)quickShut();else if(!sheet.hidden)closeSheet();else if(P.f)shut();else if(term){q.value='';find('')}return}
  if(P.f&&P.f.len&&quick.hidden){if(e.key===' '&&!e.target.closest('button')){e.preventDefault();$('#play').click()}if(e.key==='F3'){e.preventDefault();jump(e.shiftKey?-1:1)}}
  else if(e.key==='/'&&!/INPUT|SELECT/.test(e.target.tagName)&&view==='search'){e.preventDefault();q.focus()}
});

/* ---------- Welcome: a dark video becomes findable ---------- */
const wel=$('#welcome'),WB=blip($('#wblip')),wp=$('#wpic'),wc=$('#wwave'),ww=$('#wword');let wk=0,wy=0,wg={};
wp.innerHTML=`<img class="g" src="${src.call}" alt=""><img class="c" src="${src.call}" alt="">`;
function wdraw(){const g=wg;if(!g.w)return;const x=g.x+wk*g.w;$('.c',wp).style.clipPath=`inset(0 ${100-wk/.68*100}% 0 0)`;const hop=Math.abs(Math.sin(wk/.68*Math.PI*4))*34;$('#wblip').style.transform=`translate(${x-44}px,${g.wy-104-hop}px) rotate(${clamp(Wk.v*7,-9,9)}deg)`;ww.style.transform=`translate(${g.x+.68*g.w}px,${g.wy+g.wh+4}px) translateX(-50%) scale(${wy})`;
  const[c,w,h]=fit(wc),n=Math.floor(w/9);for(let j=0;j<n;j++){const p=(j+.5)/n,m=j===Math.round(.68*n-.5);bar(c,p*w,h/2,m?h:Math.max(6,level(FILES[0],j)*h*.8),m?8:4.500,m?'#FFD23F':p<=wk?'#fff':'#7F9CFF')}}
const Wk=new Spring(0,v=>{wk=v;wdraw()},1,1.5),Wy=new Spring(0,v=>{wy=Math.max(0,v);wdraw()},.6,.4),Wo=new Spring(0,v=>{ // the welcome opens and closes as a peephole
    const k=clamp(1-v,0,1);if(k<.002){wel.style.mask=wel.style.webkitMask='';return}const R=k*k*Math.hypot(W,H)*1.05,m=`radial-gradient(circle at ${W/2}px ${H*.42}px,transparent ${R}px,#000 ${R+1.5}px)`;wel.style.mask=wel.style.webkitMask=m},1,.75);let wt;
function wsize(){const s=$('#wstage'),w=s.clientWidth,h=s.clientHeight;if(!w)return;const pw=Math.min(w-(phone?40:80),(h-236)*16/9,760),ph=pw*9/16,x=(w-pw)/2,y=Math.max(20,(h-ph-226)/2);Object.assign(wp.style,{left:x+'px',top:y+'px',width:pw+'px',height:ph+'px'});wg={x,w:pw,wy:y+ph+(phone?92:112),wh:52};Object.assign(wc.style,{left:x+'px',top:wg.wy+'px',width:pw+'px',height:'52px'});wdraw()}
function welcome(){if(P.f)shut();wel.hidden=false;Wo.set(0);Wo.to(1,{resp:.55});Wk.set(0);Wy.set(0);wsize();WB.mood('look').ahead();clearTimeout(wt);wt=setTimeout(()=>{Wk.to(.68,{done(){WB.mood('happy').hop(.6);Wy.to(1)}})},350);$('#begin').focus({preventScroll:true})}
function leave(){clearTimeout(wt);WB.mood('happy');Wo.to(0,{resp:1,done(){if(!Wo.t)wel.hidden=true}});setTimeout(()=>LB.hop(.7),260)}
$('#begin').onclick=()=>{view==='library'||go('library');leave()};
addEventListener('click',e=>{if(e.target.closest('[data-welcome]'))welcome()});

/* ---------- Size, preview switch, first paint ---------- */
function size(){
  W=app.clientWidth;H=app.clientHeight;phone=W<860;
  Object.assign(G,phone?{hy:248,hw:W-32,hh:60,dy:8,dw:W-32,dh:50,bs:.86,pad:16,wy:424,wy2:164}:{hy:272,hw:Math.min(720,W-80),hh:70,dy:10,dw:clamp(W-760,300,560),dh:48,bs:1.2,pad:Math.max(28,(W-1480)/2),wy:458,wy2:142});
  recent.style.top=G.hy+G.hh+12+'px';q.placeholder=phone?'A word you heard or saw':'A word you heard, or text you saw';layout(1);place();if(P.f){paint();drawTrack();center(1)}if(!wel.hidden)wsize();
}
let pt=[];
function peekaboo(){ // fingers first, then eyes, a look each way, and up he comes
  pt.forEach(clearTimeout);pt=[];if(calm.matches){Pk.set(1);return}const at=(ms,f)=>pt.push(setTimeout(f,ms)),r=()=>form.getBoundingClientRect(),eye=s=>B.look(r().left+r().width/2+s*600,r().top-40);
  Pk.set(0);B.mood('look').ahead();Pk.to(.12,{damp:1,resp:.3});at(200,()=>Pk.to(.62,{damp:.8,resp:.4}));at(430,()=>eye(-1));at(760,()=>eye(1));at(1080,()=>{B.ahead();B.mood('happy');Pk.to(1,{damp:.42,resp:.42});Dip.kick(110)});at(1750,()=>{if(!term)B.mood('idle')})}
$('#blip').onclick=()=>{if(term)return;B.mood('happy');Pk.to(0,{damp:1,resp:.22,done:peekaboo})};
function land(){ // first launch only
  if(begun)return;begun=true;cards.filter(c=>!c.el.inert).sort((a,b)=>a.Y.t-b.Y.t||a.X.t-b.X.t).forEach((c,i)=>{const y=c.Y.t;c.Y.set(y+190);c.O.set(0);c.Y.to(y,{wait:.1+i*.06});c.O.to(1,{resp:.4,damp:.75,wait:.1+i*.06})});peekaboo()}
new ResizeObserver(size).observe(app);
for(const b of $$('[data-as]'))b.onclick=()=>{document.body.classList.toggle('as-phone',b.dataset.as==='phone');anim(app,[{transform:'scale(.93)',opacity:.4},{transform:'none',opacity:1}],{duration:480});for(const x of $$('[data-as]'))x.setAttribute('aria-pressed',x===b)};
const modelGo=seg($('#s-model'),b=>{for(const x of $$('#s-model button'))x.setAttribute('aria-pressed',x===b);modelGo()});
size();status();
setTimeout(land,700);
const hot=window.claude?.hot;hot?.snapshot?.(()=>({q:q.value}));hot?.ready?.(d=>{if(d?.q){q.value=d.q;find(d.q)}});document.fonts?.ready.then(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{layout(1);land()})));
}
