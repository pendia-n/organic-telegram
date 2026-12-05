import { begin,step,DT,EDGE,CELL,GRID,NORTH,SOUTH,WEST,EAST,GALLOP,JUMP,ROCKET } from '../game-public/ride-rules.js';
import { createCityView } from './city-view.js';
import { score } from './music.js';

const root = document.querySelector('main');
const canvas = document.querySelector('#city');
const map = document.querySelector('#map');
const mapCtx = map.getContext('2d');
const dialog = document.querySelector('#dispatch');
const status = document.querySelector('#status');
const endButton = document.querySelector('#stop');
const result = document.querySelector('#result');
const latest = document.querySelector('#result-detail');
const recover = document.querySelector('#recover');
const timer = document.querySelector('#timer');
const delivery = document.querySelector('#delivery');
const distance = document.querySelector('#distance');
const stamina = document.querySelector('#stamina');
const direction = document.querySelector('#direction');
const endless = document.querySelector('#endless');
const hint = document.querySelector('#traffic-warning');
const inputs = { ArrowUp:NORTH,KeyW:NORTH,ArrowDown:SOUTH,KeyS:SOUTH,ArrowLeft:WEST,KeyA:WEST,ArrowRight:EAST,KeyD:EAST,ShiftLeft:GALLOP,ShiftRight:GALLOP,Space:JUMP,KeyR:ROCKET };
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];

let adRun=0, wasActiveForAds=false;
let city;
try { city=createCityView(canvas); }
catch { status.textContent='This browser could not start 3D. Try a browser with WebGL enabled.'; }

let preview=begin(58426), state=preview, signed=false, active=false, paid=false;
let server=null, pending=[], sending=false, held=new Map(), last=performance.now(), elapsed=0, lastFlush=0, lastRender=0, recentHit=0, recentDelivery=0;
let course=0, firstPerson=false;
const label=(element,key)=>{element.dataset.l10n=key;element.textContent=window.balaganText?.(key)??key;};
const music=score('ride'),musicButton=document.querySelector('#music');
let audioStarted=false;
function beginMusic(){if(audioStarted)return;audioStarted=true;music.start();label(musicButton,'Mute music');}
document.addEventListener('pointerdown',event=>{if(!musicButton.contains(event.target))beginMusic();},{capture:true,once:true});
document.addEventListener('keydown',beginMusic,{capture:true,once:true});
musicButton.addEventListener('click',()=>{
  if(!audioStarted){beginMusic();return;}
  label(musicButton,music.toggle()?'Mute music':'Play music');
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)music.pause();
  else if(audioStarted)music.start();
});
const halt=document.querySelector('#halt');
const cameraMode=document.querySelector('#camera-mode');
cameraMode.hidden=true;
function steer(mask){
  course=mask;
  document.querySelectorAll('[data-input]').forEach(button=>{if(Number(button.dataset.input)<16)button.setAttribute('aria-pressed', String(Number(button.dataset.input)===course));});
}
halt.addEventListener('click',()=>steer(0));
let confirmedCrashes=0, confirmedDeliveries=0, outage=false;

async function request(path, body){
  const response=await fetch('/api/'+path, body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)} : {signal:AbortSignal.timeout(8000)});
  if(!response.ok) throw new Error((await response.json().catch(()=>({}))).error || 'Could not reach dispatch. Try again.');
  return response.json();
}
function readInput(){
  let mask=course;
  for(const input of held.values())mask|=input;
  return mask;
}
function inputBit(name, mask){
  if(mask)held.set(name,mask);
  else held.delete(name);
}
function logoStatus(message){status.textContent=message;}
function beginPlay(next, isPaid){
  state=next;
  steer(0);
  confirmedCrashes=next.crashes;
  confirmedDeliveries=next.deliveries;
  recentHit=0;recentDelivery=0;held.clear();
  paid=isPaid;active=!state.done;outage=false;elapsed=0;pending=[];
  dialog.hidden=true;
  result.hidden=true;
  document.querySelector('#play-again').hidden=false;recover.hidden=true;
  root.dataset.playing='true';
  endButton.hidden=false;
  logoStatus('');
  if(state.done)complete();
  document.querySelector('#game').focus({preventScroll:true});
}
function complete(){
  if(!active&&result.hidden===false)return;
  active=false;held.clear();steer(0);
  endButton.hidden=true;
  result.hidden=false;
  label(document.querySelector('#result-title'),state.won?'Package delivered':state.endReason==='stamina'?'Horse exhausted':server?.retired&&paid?'Run ended':'Time ran out');
  const count=state.deliveries===1?'1 delivery':state.deliveries+' deliveries';
  latest.textContent=paid?count+' · '+(server?.earned??0)+' tokens earned':state.won?'One delivery completed.':'Try timing your jump at the next crossing.';
  label(document.querySelector('#play-again'),paid?'Back to dispatch':'Ride again');
}
function returnToDispatch(){
  active=false;state=preview;held.clear();steer(0);result.hidden=true;endButton.hidden=true;
  root.dataset.playing='false';dialog.hidden=false;
  label(endless,!signed?'Sign in to ride endless':server?.state&&!server.state.done?'Resume endless run':'Ride endless · 10 tokens');
  document.querySelector('#single').focus({preventScroll:true});
}
document.querySelector('#single').addEventListener('click',()=>{
  if(!city)return;
  if(server)label(endless,server.state.done?'Ride endless · 10 tokens':'Resume endless run');
  beginPlay(begin(seed(),'practice'),false);
});
endless.addEventListener('click',async()=>{
  if(!city)return;
  if(!signed){location.href='/auth/start';return;}
  endless.disabled=true;
  try {
    const {ride}=await request('start',{previous:server?.id,launch:!server?.state||server.state.done});
    server=ride;beginPlay(structuredClone(ride.state),true);
  } catch(error){logoStatus(error.message);}
  finally {endless.disabled=false;}
});
endButton.addEventListener('click',()=>{
  returnToDispatch();
});
recover.addEventListener('click',()=>{if(!outage&&active){try{city=createCityView(canvas);recover.hidden=true;logoStatus('');}catch{logoStatus('Could not reload scenery. Return to dispatch and retry.');}}else returnToDispatch();});
document.querySelector('#play-again').addEventListener('click',()=>{
  if(paid)returnToDispatch();
  else beginPlay(begin(seed(),'practice'),false);
});
document.querySelector('#exit').addEventListener('click',returnToDispatch);

async function detectSession(){
  try {
    const session=await request('session');
    signed=Boolean(session.username);
    if(!signed){label(endless,'Sign in to ride endless');return;}
    document.querySelector('#rider').textContent=session.username;
    const data=await request('status');
    server=data.ride;
    if(server&&!server.state.done)label(endless,'Resume endless run');
  }catch(error){logoStatus(error.message);}
}
detectSession();
window.addEventListener('keydown',event=>{
  if(active && event.code==='KeyX'){steer(0);return;}
  if(!active||!inputs[event.code] || (event.code==='Space' && event.target.closest('button')))return;
  event.preventDefault();
  if(inputs[event.code]<16){steer(0);inputBit('keyboard:'+event.code,inputs[event.code]);}
  else inputBit(event.code,inputs[event.code]);
});
window.addEventListener('keyup',event=>{inputBit(event.code,0);inputBit('keyboard:'+event.code,0);});
window.addEventListener('blur',()=>held.clear());
document.querySelectorAll('[data-input]').forEach(button=>{
  const mask=Number(button.dataset.input);
  button.addEventListener('pointerdown',event=>{
    event.preventDefault();
    if(!active)return;
    if(mask<16){steer(mask);return;}
    button.setPointerCapture(event.pointerId);
    inputBit(event.pointerId,mask);
    button.dataset.held='true';
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(name,event=>{
    inputBit(event.pointerId,0);
    button.dataset.held='false';
  });
});

async function flush(now){
  if(sending||!paid||!pending.length||outage)return;
  sending=true;lastFlush=now;
  const sentId=server.id;
  const from=pending[0].tick,frames=pending.slice(0,24).map(action=>action.mask);
  try {
    const {ride}=await request('input',{id:sentId,from,frames});
    if(!paid||server?.id!==sentId||!active&&dialog.hidden===false)return;
    server=ride;
    pending=pending.filter(action=>action.tick>=ride.state.tick);
    state=structuredClone(ride.state);
    for(const action of pending)step(state,action.mask);
    if(ride.state.done)complete();
  } catch(error){
    if(server?.id!==sentId||!paid||!active)return;
    outage=true;held.clear();
    result.hidden=false;
    document.querySelector('#result-title').textContent='Connection interrupted';
    latest.textContent='Dispatch saved your last confirmed position. The delivery timer keeps running.';
    document.querySelector('#play-again').hidden=true;
    recover.hidden=false;
  } finally {sending=false;if(active&&paid&&!outage&&pending.length>=24)void flush(performance.now());}
}

function drawMap(){
  const size=map.width, grid=state.expanded?GRID:9, edge=state.expanded?EDGE:CELL*8, zoom=(size-16)/edge;
  const endlessMap=state.mode==='endless';
  const originX=endlessMap?Math.round(state.x/CELL)*CELL-edge/2:0;
  const originZ=endlessMap?Math.round(state.z/CELL)*CELL-edge/2:0;
  const x=value=>8+value*zoom;
  const marker=(value,origin)=>Math.max(8,Math.min(size-8,x(value-origin)));
  mapCtx.clearRect(0,0,size,size);
  mapCtx.strokeStyle='#746661';mapCtx.lineWidth=1;
  mapCtx.beginPath();
  for(let i=0;i<grid;i++){
    mapCtx.moveTo(x(i*CELL),8);mapCtx.lineTo(x(i*CELL),size-8);
    mapCtx.moveTo(8,x(i*CELL));mapCtx.lineTo(size-8,x(i*CELL));
  }
  mapCtx.stroke();
  const supplies={copper:'#b76b48',silver:'#cad4dc',gold:'#ffca54',wood:'#805231'};
  for(const item of state.supplies??[]){
    if(!supplies[item.type]||Math.hypot(item.x-state.x,item.z-state.z)>CELL*5)continue;
    mapCtx.fillStyle=supplies[item.type];
    mapCtx.beginPath();mapCtx.arc(marker(item.x,originX),marker(item.z,originZ),2.6,0,Math.PI*2);mapCtx.fill();
  }
  mapCtx.fillStyle='#09090b';
  mapCtx.beginPath();mapCtx.arc(marker(state.dx,originX),marker(state.dz,originZ),3.8,0,Math.PI*2);mapCtx.fill();
  mapCtx.fillStyle='#f1f6fa';
  mapCtx.beginPath();mapCtx.arc(marker(state.x,originX),marker(state.z,originZ),2.8,0,Math.PI*2);mapCtx.fill();
}
function hud(now){
  const seconds = Math.max(0,Math.ceil(state.time));
  timer.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  timer.classList.toggle('urgent',seconds<=8);
  delivery.textContent=state.mode!=='endless'?state.deliveries+'/1':state.deliveries+' · next '+(Math.floor(state.deliveries/30)+1)*30;
  distance.textContent=Math.ceil(Math.hypot(state.x-state.dx,state.z-state.dz))+' m';
  stamina.value=state.stamina;
  const translate=key=>window.balaganText?.(key)??key;
  document.querySelector('#rocket-status').textContent=translate('Rockets')+' '+(state.rockets||0)+' · '+translate('Slips')+' '+(state.slips||0);
  const angle=Math.atan2(state.dx-state.x,-(state.dz-state.z))+(firstPerson&&active?state.heading-Math.PI:0);
  direction.style.transform='rotate('+angle+'rad)';
  if(state.crashes>confirmedCrashes){confirmedCrashes=state.crashes;recentHit=now;}
  if(state.deliveries>confirmedDeliveries){confirmedDeliveries=state.deliveries;recentDelivery=now;}
  hint.textContent=state.handoff>0?'Picking up the next passenger…':recentHit&&now-recentHit<1500?'Collision · 4 seconds lost':recentDelivery&&now-recentDelivery<1800?'Passenger aboard · next stop marked':'';
  drawMap();
}
function render(now){
  requestAnimationFrame(render);
  const dt=Math.min(.25,Math.max(0,(now-last)/1000));last=now;
  if(active&&!outage){
    elapsed+=dt;
    while(elapsed>=DT){
      elapsed-=DT;
      if(state.done||pending.length>=120){elapsed=0;break;}
      const mask=readInput();
      if(paid)pending.push({tick:state.tick,mask});
      step(state,mask);
    }
    if(!paid&&state.done)complete();
    if(paid&&(now-lastFlush>=450||state.done))void flush(now);
  } else if(!active&&dialog.hidden===false){
    elapsed+=dt;
    while(elapsed>=DT){elapsed-=DT;step(preview,0);if(preview.done)preview=begin(58426);}
    state=preview;
  }

  if(active&&!wasActiveForAds)adRun++;
  wasActiveForAds=Boolean(active);
  if(city&&!document.hidden){
    try{city.draw(state,dt,!active&&dialog.hidden===false,active&&firstPerson,Boolean(active),adRun);}
    catch(error){console.error('Courier scenery error',error);logoStatus('Scenery interrupted. Use Reload scenery to continue.');recover.hidden=false;recover.textContent='Reload scenery';}
  }
  if(now-lastRender>100){lastRender=now;hud(now);}
}
recover.hidden = true;
endButton.hidden = true;
requestAnimationFrame(render);
