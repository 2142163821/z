(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const ui = Object.fromEntries('arena view radar flash clock heading reticle toast health hp hpbar remaining equipment ammo reserve overlay tag title brief tips start sound pause move-pad look-pad fire reload zone-label'.split(' ').map(id => [id, $(id)]));
  const ctx = ui.view.getContext('2d', {alpha:false});
  const map = ui.radar.getContext('2d');
  if (!ctx || !map) {
    ui.brief.textContent = '此浏览器无法创建游戏画面。请使用支持 Canvas 的现代浏览器。';
    ui.start.disabled = true;
    return;
  }
  const N = 34, TAU = Math.PI * 2, LIMIT = 210, CX = 17.5, CY = 16.5, MAG = 12;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mod = (x, n) => ((x % n) + n) % n;
  const grid = Array.from({length:N}, (_, y) => Array.from({length:N}, (_, x) => x*y === 0 || x === N-1 || y === N-1 ? 3 : 0));
  function rect(x,y,w,h,t) { for(let j=y;j<y+h;j++) for(let i=x;i<x+w;i++) grid[j][i]=t; }
  function hut(x,y,w,h,door,t) {
    rect(x,y,w,1,t); rect(x,y+h-1,w,1,t); rect(x,y,1,h,t); rect(x+w-1,y,1,h,t);
    if(door==='s') rect(x+2,y+h-1,2,1,0);
    else if(door==='n') rect(x+2,y,2,1,0);
    else if(door==='e') rect(x+w-1,y+2,1,2,0);
    else rect(x,y+2,1,2,0);
  }
  hut(8,19,6,6,'e',1); hut(20,21,6,5,'w',2); hut(7,7,6,6,'s',1);
  hut(22,6,6,6,'s',2); hut(16,12,5,4,'e',1); hut(24,16,5,4,'w',1);
  const cover = [[4,15,2,1,2],[5,26,2,2,2],[13,28,2,1,2],[19,25,1,2,2],[28,22,2,1,2],
    [15,19,1,2,2],[19,17,2,1,2],[19,6,1,2,2],[13,15,2,1,2],[26,27,2,1,2],
    [5,4,1,1,3],[16,5,1,1,3],[30,7,1,1,3],[30,14,1,1,3],[4,21,1,1,3],[8,29,1,1,3],[29,29,1,1,3],[30,25,1,1,3],[4,9,1,1,3],[21,29,1,1,3]];
  cover.forEach(v=>rect(...v));
  const spawns = [[16.5,22],[10.5,17],[23.5,17.5],[26.5,13.5],[18.5,8.5],[8.5,15.5],[28.5,24.5],[11.5,9.5]];
  const supplies = [[17.5,24,'energy'],[11,22.5,'kit'],[22.5,23.5,'energy'],[10,10,'kit'],[24.5,9,'energy'],[21.5,17,'kit'],[18,14,'energy']];
  const p = {};
  let enemies, items, pings, elapsed, radius, recoil, impact, hurt, toastTime, phase;
  let state='menu', previous=performance.now(), sound=false, audio, bob=0;
  let width=1,height=1,focal=1,horizon=0,sceneStep=2,depth=[];
  const keys=new Set();
  const input={joy:null,mx:0,my:0,look:null,lx:0,ly:0,shot:null,mouse:false,drag:null,dx:0,dy:0};
  const touch=matchMedia('(pointer: coarse)');
  function touchMode(){ui.arena.classList.toggle('touch',touch.matches);}
  touchMode(); touch.addEventListener?.('change',touchMode);

  function reset() {
    Object.assign(p,{x:17.5,y:29.2,a:-Math.PI/2,look:0,hp:100,ammo:MAG,reserve:36,fire:0,reload:0,travel:0});
    enemies=spawns.map(([x,y],i)=>({x,y,hp:i%3===0?3:2,cool:0.6+i*.24,seed:i*1.7}));
    items=supplies.map(([x,y,kind])=>({x,y,kind}));
    pings=[]; elapsed=0; radius=22; phase=0; recoil=impact=hurt=toastTime=bob=0; ui.toast.textContent='';
    updateHud();
  }
  function resize(){
    const r=ui.arena.getBoundingClientRect();
    const scale=Math.min(1,1080/Math.max(1,r.width),700/Math.max(1,r.height));
    width=ui.view.width=Math.max(1,Math.round(r.width*scale));
    height=ui.view.height=Math.max(1,Math.round(r.height*scale));
    focal=Math.min(width*.91,height*1.01); sceneStep=width>720?2:1;
  }
  addEventListener('resize',resize); resize();
  function cell(x,y){return grid[Math.floor(y)]?.[Math.floor(x)] ?? 3;}
  function clearAt(x,y,r){return !cell(x-r,y-r)&&!cell(x+r,y-r)&&!cell(x-r,y+r)&&!cell(x+r,y+r);}
  function move(o,dx,dy,r){if(clearAt(o.x+dx,o.y,r))o.x+=dx;if(clearAt(o.x,o.y+dy,r))o.y+=dy;}
  function ray(x,y,dx,dy){
    let ix=Math.floor(x),iy=Math.floor(y), side=0,d=0;
    const ax=Math.abs(1/dx),ay=Math.abs(1/dy),sx=dx<0?-1:1,sy=dy<0?-1:1;
    let xx=dx===0?Infinity:(dx<0?x-ix:ix+1-x)*ax;
    let yy=dy===0?Infinity:(dy<0?y-iy:iy+1-y)*ay;
    for(let i=0;i<80;i++){
      if(xx<yy){d=xx;xx+=ax;ix+=sx;side=0;}else{d=yy;yy+=ay;iy+=sy;side=1;}
      const t=grid[iy]?.[ix]??3;
      if(t) return {d,side,t,u:mod(side?x+dx*d:y+dy*d,1),ix,iy};
    }
    return {d:60,side:0,t:3,u:0,ix,iy};
  }
  function line(x,y,dx,dy,d){return ray(x,y,dx,dy).d>d-.08;}
  function outside(){return Math.hypot(p.x-CX,p.y-CY)>radius;}
  function say(text){ui.toast.textContent=text;toastTime=2.3;}
  function beep(freq,duration,volume,type='sine',end=freq){
    if(!sound||!audio||audio.state!=='running')return;
    const o=audio.createOscillator(),g=audio.createGain(),now=audio.currentTime;
    o.type=type;o.frequency.setValueAtTime(freq,now);o.frequency.exponentialRampToValueAtTime(end,now+duration);
    g.gain.setValueAtTime(volume,now);g.gain.exponentialRampToValueAtTime(.001,now+duration);
    o.connect(g);g.connect(audio.destination);o.start(now);o.stop(now+duration);
  }
  function reload(){
    if(state!=='playing'||p.reload||p.ammo===MAG||!p.reserve)return;
    p.reload=1.05;beep(210,.15,.035,'triangle',395);
  }
  function shoot(){
    if(p.fire||p.reload)return;
    if(!p.ammo){if(p.reserve)reload();else{p.fire=.35;say('能量耗尽 · 寻找蓝色补给');}return;}
    p.ammo--;p.fire=.19;recoil=1;
    beep(185,.15,.075,'sawtooth',48);
    const dx=Math.cos(p.a),dy=Math.sin(p.a), wall=ray(p.x,p.y,dx,dy).d;
    let hit=null,best=Math.min(wall,26);
    for(const e of enemies){
      const x=e.x-p.x,y=e.y-p.y,z=x*dx+y*dy,side=y*dx-x*dy;
      const alt=droneHeight(e)-(eye()+p.look*z/focal*height);
      if(e.hp>0&&z>.1&&z<best&&Math.abs(side)<.39&&Math.abs(alt)<.34){hit=e;best=z;}
    }
    if(hit){
      hit.hp--;impact=hit.hp?.13:.26;
      beep(hit.hp?530:740,.15,.05,'triangle',hit.hp?280:980);
      if(!hit.hp)say('无人机已击落');
    }
  }
  function damage(n){p.hp=Math.max(0,p.hp-n);hurt=Math.min(1,hurt+n*.055);}
  function update(dt){
    const turn=(keys.has('ArrowRight')?1:0)-(keys.has('ArrowLeft')?1:0);
    p.a=mod(p.a+turn*dt*1.85+Math.PI,TAU)-Math.PI;
    const f=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)-input.my;
    const s=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0)+input.mx;
    const c=Math.cos(p.a),sn=Math.sin(p.a),m=Math.hypot(f,s);
    const speed=(keys.has('ShiftLeft')||keys.has('ShiftRight')?4.8:3.65)*dt/Math.max(1,m);
    const oldX=p.x,oldY=p.y;
    move(p,(f*c-s*sn)*speed,(f*sn+s*c)*speed,.22);
    p.travel+=Math.hypot(p.x-oldX,p.y-oldY);bob+=(Math.min(1,m)-bob)*Math.min(1,dt*11);
    elapsed+=dt;
    const now=elapsed<35?0:elapsed<110?1:elapsed<160?2:3;
    if(phase!==now){phase=now;say('安全区正在收缩 · 查看小地图');}
    radius=elapsed<35?22:elapsed<110?22-(elapsed-35)*9/75:elapsed<160?13-(elapsed-110)*5/50:Math.max(3,8-(elapsed-160)*5/50);
    if(outside())damage((4+phase*1.6)*dt);
    p.fire=Math.max(0,p.fire-dt);
    if(p.reload){p.reload=Math.max(0,p.reload-dt);if(!p.reload){const n=Math.min(MAG-p.ammo,p.reserve);p.ammo+=n;p.reserve-=n;beep(405,.10,.045,'triangle',770);}}
    recoil=Math.max(0,recoil-dt*7);impact=Math.max(0,impact-dt);hurt=Math.max(0,hurt-dt*1.8);
    if(toastTime>0 && (toastTime-=dt)<=0)ui.toast.textContent='';
    if(input.mouse||input.shot!==null||keys.has('Space'))shoot();
    for(let i=items.length-1;i>=0;i--){
      const item=items[i];if(Math.hypot(item.x-p.x,item.y-p.y)>.75 || (item.kind==='kit'&&p.hp>95))continue;
      if(item.kind==='kit'){p.hp=Math.min(100,p.hp+35);say('护甲补给 +35');}
      else {p.reserve+=24;say('能量电池 +24');}
      items.splice(i,1);beep(370,.17,.045,'triangle',890);
    }
    for(let i=pings.length-1;i>=0;i--){const o=pings[i];o.t-=dt;if(o.t<0)pings.splice(i,1);}
    for(const e of enemies){
      if(!e.hp)continue;
      let x=p.x-e.x,y=p.y-e.y,d=Math.hypot(x,y)||1,dx=x/d,dy=y/d;
      const visible=d<13&&line(e.x,e.y,dx,dy,d);
      e.cool-=dt;
      if(visible && d>2.6){
        const wiggle=Math.sin(elapsed*1.7+e.seed)*.32;
        move(e,(dx-dy*wiggle)*dt*.92,(dy+dx*wiggle)*dt*.92,.28);
      }else if(!visible){
        const tx=CX-e.x,ty=CY-e.y,t=Math.hypot(tx,ty)||1;
        const a=Math.sin(elapsed*.9+e.seed)*.42;
        move(e,(tx/t+a)*dt*.40,(ty/t-a)*dt*.40,.28);
      }
      if(visible&&d<10.5&&e.cool<=0){
        e.cool=1.25+(Math.sin(e.seed+elapsed)+1)*.52;
        if(pings.length<24)pings.push({x:e.x,y:e.y,t:.16,kind:'spark'});
        damage(d<4?5:3.25);beep(77,.12,.028,'triangle',49);
      }
    }
    updateHud();
    if(p.hp<=0||elapsed>=LIMIT)finish(false);
    else if(enemies.every(e=>!e.hp))finish(true);
  }
  function updateHud(){
    const count=enemies.reduce((n,e)=>n+(e.hp>0),0), left=Math.max(0,Math.ceil(LIMIT-elapsed));
    ui.clock.textContent=`${String(Math.floor(left/60)).padStart(2,'0')}:${String(left%60).padStart(2,'0')}`;
    const angle=Math.round(mod(p.a*180/Math.PI+90,360))%360;
    ui.heading.textContent=`${['N','NE','E','SE','S','SW','W','NW'][Math.round(angle/45)%8]} · ${String(angle).padStart(3,'0')}°`;
    ui.remaining.textContent=String(count).padStart(2,'0');ui.hp.textContent=Math.ceil(p.hp);
    ui.hpbar.style.width=`${p.hp}%`;ui.hpbar.style.background=p.hp<32?'#f68c74':'';
    ui.equipment.textContent=p.reload?'充能中…':'脉冲发生器';ui.ammo.textContent=String(p.ammo).padStart(2,'0');ui.reserve.textContent=` / ${p.reserve}`;
    ui['zone-label'].textContent=outside()?'已离开安全区':phase?'缩圈中':'行动时间';
    ui.reticle.classList.toggle('hit',impact>0);ui.flash.style.opacity=Math.max(hurt,outside()?.24:0);
  }

  const eye=()=>.68+Math.sin(p.travel*8)*.026*bob;
  const droneHeight=e=>.69+Math.sin(elapsed*3.8+e.seed)*.065;
  const walls=[null,[135,151,134],[166,121,78],[72,104,86]];
  function background(){
    const top=clamp(horizon,0,height),sky=ctx.createLinearGradient(0,0,0,Math.max(1,top));
    sky.addColorStop(0,'#42636a');sky.addColorStop(.64,'#94aaa0');sky.addColorStop(1,'#e1c98f');
    ctx.fillStyle=sky;ctx.fillRect(0,0,width,top+1);
    const sunX=width*.5+Math.tan(clamp(-1.06-p.a,-1.45,1.45))*focal;
    ctx.fillStyle='#ffe0a2';ctx.beginPath();ctx.arc(sunX,top-height*.12,height*.036,0,TAU);ctx.fill();
    for(let layer=0;layer<3;layer++){
      ctx.beginPath();ctx.moveTo(0,top);
      for(let x=0;x<=width+14;x+=14){
        const a=p.a+Math.atan((x-width/2)/focal);
        const ridge=.036*Math.sin(a*(5+layer)+layer)+.018*Math.cos(a*13-layer)+.027;
        ctx.lineTo(x,top-height*(.032+ridge)*(1-layer*.23));
      }
      ctx.lineTo(width,top);ctx.fillStyle=['#7b9185','#637e73','#476359'][layer];ctx.fill();
    }
    const ground=ctx.createLinearGradient(0,top,0,height+1);ground.addColorStop(0,'#8e9a72');ground.addColorStop(.35,'#687552');ground.addColorStop(1,'#3b4b37');
    ctx.fillStyle=ground;ctx.fillRect(0,top,width,height-top);
    for(let yy=Math.max(top+3,0);yy<height;yy+=4){
      const z=eye()*focal/(yy-horizon), cx=Math.cos(p.a),cy=Math.sin(p.a);
      if(z>38)continue;
      for(let xx=0;xx<width;xx+=8){
        const off=(xx-width/2)*z/focal, x=p.x+cx*z-cy*off,y=p.y+cy*z+cx*off;
        const noise=mod(Math.floor(x*1.8)*37^Math.floor(y*1.8)*73,23);
        const road=(Math.abs(x-17.5)<1.17&&y>16)||(Math.abs(y-15)<.75&&x>5);
        if(road){ctx.fillStyle=`rgba(190,164,109,${.17+noise*.007})`;ctx.fillRect(xx,yy,8,4);}
        else if(noise<8){ctx.fillStyle=`rgba(215,198,130,${noise*.011})`;ctx.fillRect(xx,yy,8,4);}
        if(Math.abs(Math.hypot(x-CX,y-CY)-radius)<.12){ctx.fillStyle='#e2efa5';ctx.fillRect(xx,yy,8,4);}
      }
    }
  }
  function render(){
    // Positive pitch raises the view; projected world objects move down the screen.
    horizon=height/2+p.look*height;
    background();
    const ca=Math.cos(p.a),sa=Math.sin(p.a), ey=eye();
    for(let x=0;x<width;x+=sceneStep){
      const k=(x+sceneStep*.5-width/2)/focal,r=ray(p.x,p.y,ca-sa*k,sa+ca*k),z=Math.max(.035,r.d);
      depth[x]=z;
      const wt=r.t===3?1.13:1.55,top=horizon+(ey-wt)*focal/z,bottom=horizon+ey*focal/z;
      const rgb=walls[r.t],mist=clamp(z/42,0,.62), seam=r.u<.045||r.u>.965;
      const light=(r.side?.78:.97)*(seam?.76:1)*(.94+mod(r.ix*17+r.iy*11,9)*.015);
      ctx.fillStyle=`rgb(${rgb.map((v,i)=>Math.round(v*light*(1-mist)+[137,155,132][i]*mist)).join(',')})`;
      ctx.fillRect(x,top,sceneStep,bottom-top+.5);
      ctx.fillStyle='#172c284f';ctx.fillRect(x,top+(bottom-top)*.77,sceneStep,(bottom-top)*.23);
      ctx.fillStyle='#f0e2b23e';ctx.fillRect(x,top,sceneStep,Math.max(1,(bottom-top)*.045));
      if(r.t!==3&&r.u>.19&&r.u<.79&&mod(r.ix+r.iy,3)===0){ctx.fillStyle=r.t===1?'#293f3a':'#5c4335';ctx.fillRect(x,top+(bottom-top)*.23,sceneStep,(bottom-top)*.25);}
    }
    const sprites=[...items,...enemies.filter(e=>e.hp>0).map(e=>({...e,kind:'drone'})),...pings];
    const projected=[];
    for(const o of sprites){
      const dx=o.x-p.x,dy=o.y-p.y,z=dx*ca+dy*sa;if(z<.13||z>38)continue;
      const x=width/2+(dy*ca-dx*sa)*focal/z, y=horizon+(ey-(o.kind==='drone'||o.kind==='spark'?droneHeight(o.kind==='spark'?{seed:0}:o):.24))*focal/z;
      const s=focal/z*(o.kind==='drone'?.82:o.kind==='spark'?1.04:.46);
      if(x+s<0||x-s>width)continue;
      projected.push({o,z,x,y,s});
    }
    projected.sort((a,b)=>b.z-a.z);
    for(const {o,z,x,y,s} of projected){
      let visible=false;ctx.save();ctx.beginPath();
      for(let q=Math.max(0,Math.floor((x-s)/sceneStep)*sceneStep);q<Math.min(width,x+s);q+=sceneStep){if(depth[q]>z-.045){ctx.rect(q,0,sceneStep,height);visible=true;}}
      if(visible){ctx.clip();ctx.translate(x,y);ctx.scale(s,s);sprite(o);}
      ctx.restore();
    }
    gear();
  }
  function shape(pts,color){ctx.fillStyle=color;ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();}
  function sprite(o){
    if(o.kind==='spark'){
      ctx.globalAlpha=clamp(o.t*6,0,1);shape([[-.65,0],[-.08,-.09],[0,-.55],[.08,-.09],[.65,0],[.08,.09],[0,.55],[-.08,.09]],'#ff9557');return;
    }
    if(o.kind==='drone'){
      ctx.fillStyle='#252f29';ctx.fillRect(-.51,-.08,1.02,.16);
      ctx.fillStyle='#111f20';ctx.fillRect(-.52,-.19,.25,.13);ctx.fillRect(.27,-.19,.25,.13);
      shape([[-.36,-.16],[-.18,-.30],[.21,-.30],[.37,-.12],[.27,.20],[-.25,.20]],'#26302b');
      shape([[-.36,-.16],[-.18,-.30],[.21,-.30],[.37,-.12],[.18,-.07],[-.24,-.07]],'#a1a48a');
      ctx.fillStyle='#ff936a';ctx.fillRect(-.19,-.02,.38,.085);ctx.fillStyle='#fff0b1';ctx.fillRect(-.04,-.026,.08,.102);
      ctx.fillStyle='#ffe4b6';ctx.fillRect(-.48,.06,.10,.038);ctx.fillRect(.38,.06,.10,.038);
    }else{
      const kit=o.kind==='kit';ctx.fillStyle=kit?'#b8e369':'#71d9ff';ctx.globalAlpha=.72;ctx.fillRect(-.035,-1,.07,.8);ctx.globalAlpha=1;
      shape([[-.49,-.25],[-.18,-.43],[.52,-.32],[.49,.31],[.22,.47],[-.49,.36]],kit?'#6a8d44':'#397c8a');
      shape([[-.49,-.25],[-.18,-.43],[.52,-.32],[.22,-.13]],kit?'#c9eb80':'#90dcf3');
      ctx.fillStyle='#f1ffe5';ctx.fillRect(-.30,.015,.29,.085);if(kit)ctx.fillRect(-.20,-.08,.085,.29);
    }
  }
  function gear(){
    const scale=Math.min(width,height)*.32;
    ctx.save();ctx.translate(width*.64+Math.sin(p.travel*4)*6*bob,height+recoil*scale*.075+(p.reload?scale*.28:0));ctx.scale(scale,scale);
    shape([[-.19,.11],[-.05,-.27],[.18,-.30],[.63,-.04],[.87,.15]],'#293a33');
    shape([[-.59,-.60],[-.41,-.70],[-.13,-.65],[.72,-.09],[.77,.10],[.45,.16],[-.45,-.47]],'#182626');
    shape([[-.59,-.60],[-.41,-.70],[-.13,-.65],[.65,-.13],[.37,-.03],[-.43,-.54]],'#566758');
    shape([[-.55,-.61],[-.29,-.61],[.38,-.16],[.27,-.13]],'#9cc9aa');
    shape([[-.33,-.60],[-.19,-.60],[.35,-.24],[.24,-.24]],'#cef879');
    shape([[.21,-.14],[.44,-.16],[.58,-.06],[.35,-.05]],'#0e2220');
    ctx.fillStyle=p.ammo?'#e7ff83':'#ff936a';ctx.font='.105px monospace';ctx.fillText(String(p.ammo).padStart(2,'0'),.35,-.075);
    if(recoil>.48){ctx.globalAlpha=recoil;shape([[-.97,-.90],[-.68,-.77],[-.65,-.98],[-.54,-.74],[-.35,-.85],[-.46,-.62],[-.63,-.58]],'#dfffae');}
    ctx.restore();
  }
  function radar(){
    const k=180/N;map.clearRect(0,0,180,180);map.fillStyle='#172921';map.fillRect(0,0,180,180);
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){if(grid[y][x]){map.fillStyle=grid[y][x]===2?'#8f774b':'#597660';map.fillRect(x*k,y*k,k-.5,k-.5);}}
    map.strokeStyle='#e1f68b';map.lineWidth=1.5;map.beginPath();map.arc(CX*k,CY*k,radius*k,0,TAU);map.stroke();
    for(const o of items){map.fillStyle=o.kind==='kit'?'#a9ea94':'#78ceff';map.fillRect(o.x*k-1.6,o.y*k-1.6,3.2,3.2);}
    for(const e of enemies){if(!e.hp||Math.hypot(e.x-p.x,e.y-p.y)>7)continue;map.fillStyle='#ff8863';map.beginPath();map.arc(e.x*k,e.y*k,2.4,0,TAU);map.fill();}
    map.save();map.translate(p.x*k,p.y*k);map.rotate(p.a);map.fillStyle='#fff9d3';map.beginPath();map.moveTo(6,0);map.lineTo(-3,-3.6);map.lineTo(-3,3.6);map.closePath();map.fill();map.restore();
  }

  function clearInput(){
    keys.clear();Object.assign(input,{joy:null,mx:0,my:0,look:null,shot:null,mouse:false,drag:null});
    ui['move-pad'].firstElementChild.style.transform='';
  }
  function setState(next){state=next;ui.arena.dataset.state=next;clearInput();}
  function unlock(){if(document.pointerLockElement===ui.view)try{document.exitPointerLock();}catch{}}
  function pause(){
    if(state!=='playing')return;
    setState('paused');unlock();ui.title.textContent='行动暂停';ui.tag.textContent='通讯保持 / PAUSED';
    ui.brief.textContent='行动时间和安全区均已暂停。准备好后，继续探索中继站。';
    ui.tips.hidden=false;ui.start.innerHTML='继续行动 <span>↗</span>';ui.start.focus({preventScroll:true});
  }
  function finish(win){
    setState('end');unlock();ui.title.textContent=win?'信号重连':'行动中断';ui.tag.textContent=win?'任务完成 / VICTORY':'撤离失败 / LOST';
    const kills=enemies.filter(e=>!e.hp).length;
    ui.brief.textContent=win?`全部 8 架无人机已击落。耗时 ${Math.ceil(elapsed)} 秒，剩余护甲 ${Math.ceil(p.hp)}。`:`${p.hp<=0?'护甲耗尽':'行动时间已到'}。本次击落 ${kills} / 8 架无人机。`;
    ui.tips.hidden=true;ui.start.innerHTML='再玩一局 <span>↗</span>';ui.start.focus({preventScroll:true});
  }
  function captureMouse(){
    if(touch.matches||!ui.view.requestPointerLock||document.pointerLockElement)return;
    try {const req=ui.view.requestPointerLock();if(req?.catch)req.catch(()=>{if(state==='playing')say('拖动鼠标转向 · 空格发射');});}catch{say('拖动鼠标转向 · 空格发射');}
  }
  ui.start.addEventListener('click',()=>{
    if(state!=='paused')reset();setState('playing');ui.start.blur();previous=performance.now();
    if(!touch.matches)captureMouse();else say('左侧摇杆移动 · 右侧拖动转向');
  });
  ui.pause.addEventListener('click',pause);
  ui.sound.addEventListener('click',()=>{
    sound=!sound;
    if(sound){
      try {const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Error();audio??=new Audio();audio.resume().catch(()=>{});}catch{sound=false;say('当前浏览器无法播放音效');}
    }
    ui.sound.textContent=sound?'音效开':'音效关';ui.sound.setAttribute('aria-pressed',String(sound));
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  addEventListener('blur',pause);
  document.addEventListener('pointerlockchange',()=>{if(state==='playing'&&document.pointerLockElement!==ui.view){input.mouse=false;say('鼠标锁定已释放 · 拖动转向或按 P 暂停');}});
  document.addEventListener('pointerlockerror',()=>{if(state==='playing')say('拖动鼠标转向 · 空格发射');});
  const accepted=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','Space','KeyR','KeyP','Escape']);
  addEventListener('keydown',e=>{
    if(state!=='playing'||!accepted.has(e.code)||(e.target instanceof HTMLButtonElement&&e.code==='Space'))return;
    e.preventDefault();
    if(e.code==='Escape'||e.code==='KeyP'){if(!e.repeat)pause();return;}
    if(e.code==='KeyR'){if(!e.repeat)reload();return;}
    keys.add(e.code);
  });
  addEventListener('keyup',e=>keys.delete(e.code));
  function look(x,y){p.a=mod(p.a+x*.0031+Math.PI,TAU)-Math.PI;p.look=clamp(p.look+y*.0026,-.38,.38);}
  document.addEventListener('mousemove',e=>{if(state==='playing'&&document.pointerLockElement===ui.view)look(e.movementX,e.movementY);});
  function hold(el,id){try{el.setPointerCapture(id);}catch{}}
  ui.view.addEventListener('pointerdown',e=>{
    if(state!=='playing'||e.pointerType==='touch'||e.button!==0)return;
    if(document.pointerLockElement===ui.view){input.mouse=true;shoot();return;}
    input.drag=e.pointerId;input.dx=e.clientX;input.dy=e.clientY;input.dragDistance=0;hold(ui.view,e.pointerId);
  });
  ui.view.addEventListener('pointermove',e=>{
    if(state!=='playing'||document.pointerLockElement===ui.view||input.drag!==e.pointerId)return;
    const dx=e.clientX-input.dx,dy=e.clientY-input.dy;
    input.dragDistance+=Math.hypot(dx,dy);look(dx,dy);input.dx=e.clientX;input.dy=e.clientY;
  });
  ui.view.addEventListener('lostpointercapture',e=>{if(input.drag===e.pointerId){input.drag=null;input.mouse=false;}});
  addEventListener('pointerup',e=>{if(e.pointerType==='mouse'&&e.button===0){
    if(state==='playing'&&input.drag===e.pointerId&&input.dragDistance<6)shoot();
    input.mouse=false;input.drag=null;
  }});
  addEventListener('pointercancel',e=>{if(input.drag===e.pointerId){input.drag=null;input.mouse=false;}});
  ui.view.addEventListener('contextmenu',e=>e.preventDefault());
  const pad=ui['move-pad'],lookPad=ui['look-pad'];
  function joy(e){
    const r=pad.getBoundingClientRect(),size=r.width*.34,x=(e.clientX-r.left-r.width/2)/size,y=(e.clientY-r.top-r.height/2)/size;
    const m=Math.hypot(x,y), intensity=m<.12?0:Math.min(1,(m-.12)/.88);
    input.mx=m?x/m*intensity:0;input.my=m?y/m*intensity:0;
    pad.firstElementChild.style.transform=`translate(${input.mx*size}px,${input.my*size}px)`;
  }
  function bindPointer(el,key,begin,drag,release){
    el.addEventListener('pointerdown',e=>{
      if(state!=='playing'||input[key]!==null||e.button!==0)return;
      e.preventDefault();input[key]=e.pointerId;hold(el,e.pointerId);begin?.(e);
    });
    if(drag)el.addEventListener('pointermove',e=>{if(state==='playing'&&input[key]===e.pointerId)drag(e);});
    for(const type of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(type,e=>{
      if(input[key]===e.pointerId){input[key]=null;release?.();}
    });
  }
  bindPointer(pad,'joy',joy,joy,()=>{input.mx=input.my=0;pad.firstElementChild.style.transform='';});
  bindPointer(lookPad,'look',e=>{input.lx=e.clientX;input.ly=e.clientY;},e=>{look((e.clientX-input.lx)*1.45,(e.clientY-input.ly)*1.05);input.lx=e.clientX;input.ly=e.clientY;});
  bindPointer(ui.fire,'shot',shoot);
  ui.fire.addEventListener('click',e=>{if(state==='playing'&&e.detail===0)shoot();});
  ui.reload.addEventListener('click',reload);
  reset();
  function frame(now){
    const dt=clamp((now-previous)/1000,0,.045);previous=now;
    if(state==='playing'){update(dt);radar();}
    render();requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
