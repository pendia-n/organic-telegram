export const GRID=15, CELL=21, EDGE=(GRID-1)*CELL, DT=.05, ROAD=4.2;
export const NORTH=1,SOUTH=2,WEST=4,EAST=8,GALLOP=16,JUMP=32,ROCKET=64;
export const milestones=30;
const legacyColumns=[0,2,4,6,8], legacyRows=[1,2,4,5,7];
export const CAR_COLUMNS=[...legacyColumns,10,12,14], CAR_ROWS=[...legacyRows,9,10,12,14];
const carLength=2.8, legacyEdge=8*CELL;
const edgeFor=s=>s.expanded?EDGE:legacyEdge;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const wrap=(x,limit)=>((x+10)%limit+limit)%limit-10;
const nearGrid=n=>Math.abs(n-Math.round(n/CELL)*CELL);
const isAccessible=(x,z)=>nearGrid(x)<ROAD+1.15||nearGrid(z)<ROAD+1.15;
function field(seed,x,z,salt=0){const n=Math.sin(seed*.00031+x*127.1+z*311.7+salt*74.7)*43758.5453;return n-Math.floor(n);}
function random(s){
 let n=s.rng>>>0;n^=n<<13;n^=n>>>17;n^=n<<5;s.rng=n>>>0;
 return s.rng/4294967296;
}
function route(s){
 const x0=Math.round(s.x/CELL),z0=Math.round(s.z/CELL);
 if(s.mode==='practice'){s.dx=(x0+11)*CELL;s.dz=(z0+10)*CELL;return 21;}
 const edge=edgeFor(s),grid=edge/CELL+1;
 for(let i=0;i<60;i++){
  const xi=s.mode==='endless'?x0+Math.floor(random(s)*11)-5:Math.floor(random(s)*grid),zi=s.mode==='endless'?z0+Math.floor(random(s)*11)-5:Math.floor(random(s)*grid), length=Math.abs(xi-x0)+Math.abs(zi-z0);
  if(length>=3&&length<(s.expanded?11:8)){s.dx=xi*CELL;s.dz=zi*CELL;return length;}
 }
 // Endless destinations must stay local to the rider at every route count.
 if(s.mode==='endless'){s.dx=(x0+5)*CELL;s.dz=z0*CELL;return 5;}
 s.dx=x0>grid/2?CELL:edge-CELL;s.dz=z0*CELL;
 return Math.abs(s.dx-s.x)/CELL;
}
function supplies(s){
 const cx=Math.floor(s.x/CELL),cz=Math.floor(s.z/CELL),kept=(s.supplies||[]).filter(item=>Math.abs(item.cx-cx)<=8&&Math.abs(item.cz-cz)<=8);
 const seen=new Set(kept.map(item=>item.id));
 for(let x=cx-7;x<=cx+7;x++)for(let z=cz-7;z<=cz+7;z++){
  const id=x+':'+z;if(seen.has(id)||field(s.seed,x,z)<.88)continue;
  const axis=field(s.seed,x,z,1)<.5,side=field(s.seed,x,z,2)<.5?-1:1;
  const along=(field(s.seed,x,z,3)-.5)*6.8;
  const roll=field(s.seed,x,z,4);
  const type=roll<.45?'copper':roll<.72?'silver':roll<.90?'gold':roll<.99?'wood':'rocket';
  kept.push({id,cx:x,cz:z,x:axis?x*CELL+side*1.72:x*CELL+along,z:axis?z*CELL+along:z*CELL+side*1.72,type});seen.add(id);
 }
 s.supplies=kept;
}
function walkers(s){
 const people=[],cx=Math.floor(s.x/CELL),cz=Math.floor(s.z/CELL),rows=s.expanded?CAR_ROWS:legacyRows;
 for(let cell=cx-6;cell<=cx+6;cell++)for(const road of rows){
  const row=road+cz-7;if(field(s.seed,cell,row,11)>.045)continue;
  const direction=field(s.seed,cell,row,12)<.5?-1:1;
  people.push({id:cell+':'+row,x:cell*CELL-direction*7,z:row*CELL+1.72,startX:cell*CELL-direction*7,
   direction,count:2+Math.floor(field(s.seed,cell,row,13)*3),phase:field(s.seed,cell,row,14)*Math.PI*2});
 }
 return people;
}
function traffic(s){
 const lanes=[], limit=EDGE+20;
 const originX=s.mode!=='single'?Math.floor(s.x/CELL)-7:0,originZ=s.mode!=='single'?Math.floor(s.z/CELL)-7:0;
 s.trafficX=originX;s.trafficZ=originZ;
 for(const [axis,rows] of [['x',CAR_ROWS],['z',CAR_COLUMNS]]){
  for(const row of rows)for(const direction of [-1,1]){
   const count=laneTraffic(s);
   const cars=Array.from({length:count},(_,i)=>({
    d:wrap(i*limit/count+random(s)*9,limit),speed:0,base:7.3+random(s)*4.5+Math.min(3,(s.challengeLevel??s.deliveries)*.035),hue:Math.floor(random(s)*8),
   }));
   lanes.push({axis,row:row+(axis==='x'?originZ:originX),direction,cars,edge:EDGE,origin:(axis==='x'?originX:originZ)*CELL});
  }
 }
 supplies(s);s.walkers=walkers(s);
 return lanes;
}
function laneTraffic(s){return s.mode==='practice'?10+Math.floor(random(s)*3):6+Math.floor(random(s)*4);}
export function begin(seed,mode='single'){
 const s={expanded:true,seed:seed>>>0||1,rng:seed>>>0||1,mode,tick:0,x:CELL*4,z:CELL*4,h:0,vy:0,heading:Math.PI,jumpHeld:false,rocketHeld:false,
  stamina:100,rockets:0,supplyVersion:2,supplies:[],walkers:[],hole:null,holeUsed:false,trappedHole:false,rocketDistance:0,
  deliveries:0,challengeLevel:mode==='practice'?50:null,passenger:seed>>>0&7,handoff:0,crashes:0,slips:0,time:0,stun:0,done:false,won:false,dx:0,dz:0,lanes:[]};
 s.lanes=traffic(s);s.time=timer(s,route(s));
 if(mode==='practice')s.hole={x:s.x+CELL*4+1.72,z:s.z};
 return s;
}
function timer(s,distance){
 if(s.mode==='practice')return 180;
 if(s.mode==='endless'&&s.deliveries>=60)return Math.min(49,31+distance*1.65);
 if(s.mode==='endless'&&s.deliveries>=30)return Math.min(59,38+distance*1.85);
 const density=s.mode==='endless'?Math.min(11,s.deliveries*.15):0;
 return s.expanded?45+distance*CELL/5.15-density:Math.max(25,25+distance*CELL/5.6-density);
}
function nextHole(s){
 s.hole=null;s.holeUsed=false;s.trappedHole=false;
 if(s.mode!=='endless'||s.deliveries<45||random(s)>.38)return;
 const x0=Math.round(s.x/CELL),z0=Math.round(s.z/CELL),x1=Math.round(s.dx/CELL),z1=Math.round(s.dz/CELL);
 if(Math.abs(x1-x0)>=2){const dir=Math.sign(x1-x0),step=1+Math.floor(random(s)*(Math.abs(x1-x0)-1));s.hole={x:(x0+dir*step)*CELL+1.72,z:z0*CELL};}
 else if(Math.abs(z1-z0)>=2){const dir=Math.sign(z1-z0),step=1+Math.floor(random(s)*(Math.abs(z1-z0)-1));s.hole={x:x0*CELL,z:(z0+dir*step)*CELL+1.72};}
}
function progress(lane,car){
 return lane.direction===1?car.d:(lane.edge??legacyEdge)-car.d;
}
export function carPose(lane,car){
 const p=progress(lane,car)+(lane.origin??0),fixed=lane.row*CELL+lane.direction*1.72;
 return lane.axis==='x'?{x:p,z:fixed,heading:lane.direction*Math.PI/2}:{x:fixed,z:p,heading:lane.direction===1?0:Math.PI};
}
export function lightOpen(row,col,axis,tick){
 const phase=((tick*DT+row*2.31+col*1.79)%12+12)%12;
 return axis==='x'?phase<5.25:phase>6&&phase<11.25;
}
function advanceTraffic(s){
 const roads={x:new Map(),z:new Map()};
 for(const lane of s.lanes){
  const lanes=roads[lane.axis].get(lane.row)??[];
  lanes.push(lane);
  roads[lane.axis].set(lane.row,lanes);
 }
 for(const lane of s.lanes){
  const limit=(lane.edge??legacyEdge)+20;
  const sorted=[...lane.cars].sort((a,b)=>a.d-b.d);
  for(let i=0;i<sorted.length;i++){
   const car=sorted[i], ahead=sorted[(i+1)%sorted.length];
   const gap=(ahead.d-car.d+limit)%limit;
   const direction=lane.direction,actual=progress(lane,car)+(lane.origin??0);
   const nearing=direction===1?Math.ceil((actual+.05)/CELL):Math.floor((actual-.05)/CELL);
   const lightDistance=(nearing*CELL-actual)*direction;
   const sharedRoad=lane.axis==='x'?(s.expanded?CAR_COLUMNS:legacyColumns):(s.expanded?CAR_ROWS:legacyRows);
   const [row,col]=lane.axis==='x'?[lane.row,nearing]:[nearing,lane.row];
   const roadOrigin=lane.axis==='x'?(s.trafficX??0):(s.trafficZ??0);
   const red=sharedRoad.includes(nearing-roadOrigin)&&!lightOpen(row,col,lane.axis,s.tick)&&lightDistance>2.7&&lightDistance<9;
   const desired=Math.min(car.base,Math.max(0,(gap-carLength-1.1)*1.8),red?Math.max(0,(lightDistance-3.2)*2.4):40);
   car.speed+=clamp(desired-car.speed,-18*DT,5.5*DT);
  }
  for(const car of lane.cars){
   const next=wrap(car.d+car.speed*DT,limit);
   const pose=carPose(lane,car), proposed=carPose(lane,{d:next});
   const along=lane.axis==='x'?'x':'z', across=along==='x'?'z':'x';
   const crossRoad=Math.round(proposed[along]/CELL);
   const crossingLanes=roads[across].get(crossRoad)??[];
   const crossesCar=crossingLanes.some(other=>other.cars.some(vehicle=>{
    const crossing=carPose(other,vehicle);
    return Math.abs(crossing[across]-proposed[across])<2.8
     && Math.abs(crossing[along]-proposed[along])<2.8
     && Math.abs(crossing[along]-proposed[along])<Math.abs(crossing[along]-pose[along]);
   }));
   const meetsWalkers=s.walkers.some(group=>Math.abs(group.x-proposed.x)<3.3&&Math.abs(group.z-proposed.z)<2.8);
   const approachesHorse=s.h<=.94&&Math.abs(proposed[across]-s[across])<1.4
    && Math.abs(proposed[along]-s[along])<3
    && Math.abs(proposed[along]-s[along])<Math.abs(pose[along]-s[along]);
   if(crossesCar||meetsWalkers||approachesHorse)car.speed=0;
   else car.d=next;
  }
 }
}
function collisionDepth(s){
 let depth=0;
 for(const group of s.walkers){
  const x=2.5-Math.abs(s.x-group.x),z=2.5-Math.abs(s.z-group.z);
  if(x>0&&z>0)depth+=Math.min(x,z);
 }
 if(s.h>.94)return depth;
 for(const lane of s.lanes)for(const car of lane.cars){
  const pose=carPose(lane,car),x=Math.abs(s.x-pose.x),z=Math.abs(s.z-pose.z);
  const along=lane.axis==='x'?2.0:1.25,across=lane.axis==='x'?1.25:2.0;
  if(along-x>0&&across-z>0)depth+=Math.min(along-x,across-z);
 }
 return depth;
}
const collision=s=>collisionDepth(s)>0;
function collectSupply(s){
 for(const item of s.supplies){
  if(Math.hypot(s.x-item.x,s.z-item.z)>2.1||s.h>14)continue;
  if(item.type==='rocket')s.rockets=Math.min(3,s.rockets+1);
  else s.stamina=clamp(s.stamina+({copper:5,silver:15,gold:30,wood:50}[item.type]||0),0,100);
  item.collected=true;
 }
 s.supplies=s.supplies.filter(item=>!item.collected);
}
function advanceWalkers(s){for(const group of s.walkers){group.x+=group.direction*1.35*DT;if(Math.abs(group.x-group.startX)>14)group.direction*=-1;}}
export function step(s,input=0){
 if(s.done)return;
 if(s.stamina<=0){s.stamina=0;s.done=true;s.won=false;s.endReason='stamina';return;}
 // Upgrade rides created before supplies, crossing pedestrians and stamina were added.
 s.seed=(s.seed??s.rng??1)>>>0||1;s.supplies??=[];if(s.supplyVersion!==2){s.supplies=s.supplies.filter(item=>field(s.seed,item.cx,item.cz)>=.88);s.supplyVersion=2;}s.walkers??=[];s.rockets??=0;s.slips??=0;
 s.hole??=null;s.holeUsed??=false;s.trappedHole??=false;s.rocketDistance??=0;s.rocketHeld??=false;s.carContact??=false;
 s.tick++;
 if(s.handoff>0){
  s.handoff=Math.max(0,s.handoff-DT);
  advanceTraffic(s);advanceWalkers(s);
  if(s.handoff===0){
   s.passenger=Math.floor(random(s)*8);
   s.time=timer(s,route(s));nextHole(s);
  }
  return;
 }
 s.time-=DT;
 if(s.time<=0){s.time=0;s.done=true;return;}
 const launching=Boolean(input&ROCKET)&&!s.rocketHeld;
 s.rocketHeld=Boolean(input&ROCKET);
 if(launching&&s.rockets>0){s.rockets--;s.trappedHole=false;s.stun=0;s.rocketDistance=7*CELL;s.rocketStartX=s.x;s.rocketStartZ=s.z;s.rocketHeading=s.heading;}
 if(s.trappedHole&&s.stun>0){s.stun=Math.max(0,s.stun-DT);advanceTraffic(s);advanceWalkers(s);return;}
 if(s.trappedHole&&s.stun===0)s.trappedHole=false;
 s.stun=Math.max(0,s.stun-DT);
 if(s.rocketDistance>0){
  const total=7*CELL,move=Math.min(s.rocketDistance,total*DT/2.8);s.rocketDistance-=move;
  s.x+=Math.sin(s.rocketHeading)*move;s.z+=Math.cos(s.rocketHeading)*move;
  const progress=1-s.rocketDistance/total;s.h=Math.sin(progress*Math.PI)*13;
  s.heading=s.rocketHeading;
  if(s.rocketDistance<=0)s.h=0;
  if(Math.abs(Math.floor(s.x/CELL)-(s.trafficX??0)-7)>5||Math.abs(Math.floor(s.z/CELL)-(s.trafficZ??0)-7)>5)s.lanes=traffic(s);
  advanceTraffic(s);advanceWalkers(s);collectSupply(s);return;
 }
 const ix=Number(Boolean(input&EAST))-Number(Boolean(input&WEST));
 const iz=Number(Boolean(input&SOUTH))-Number(Boolean(input&NORTH));
 const length=Math.hypot(ix,iz)||1,jumping=Boolean(input&JUMP);
 if(jumping&&!s.jumpHeld)s.jumpBuffer=.2;
 s.jumpBuffer=Math.max(0,(s.jumpBuffer??0)-DT);
 if(s.jumpBuffer>0&&s.h===0&&s.stun===0&&s.stamina>=12){s.vy=6.6;s.stamina-=11;s.jumpBuffer=0;}
 s.jumpHeld=jumping;
 if(s.h>0||s.vy>0){s.vy-=14.7*DT;s.h=Math.max(0,s.h+s.vy*DT);if(!s.h)s.vy=0;}
 const sprint=(input&GALLOP)&&s.stamina>0&&(ix||iz)&&s.stun===0;
 if(ix||iz){s.stamina=clamp(s.stamina-(sprint?4.8:.55)*DT,0,100);if(s.stamina<=0){s.done=true;s.won=false;s.endReason='stamina';return;}}
 // Collision stun blocks galloping and jumping briefly. Walking remains responsive.
 const speed=sprint?14.4:8.6;
 const edge=edgeFor(s);
 const wantedX=s.x+ix/length*speed*DT,wantedZ=s.z+iz/length*speed*DT;
 const x=s.mode!=='single'?wantedX:clamp(wantedX,-1,edge+1),z=s.mode!=='single'?wantedZ:clamp(wantedZ,-1,edge+1);
 if(s.mode!=='single'&&(Math.abs(Math.floor(s.x/CELL)-(s.trafficX??0)-7)>5||Math.abs(Math.floor(s.z/CELL)-(s.trafficZ??0)-7)>5))s.lanes=traffic(s);
 const previousX=s.x,previousZ=s.z;
 const overlapBefore=collisionDepth(s);
 {
  if(isAccessible(x,z)){s.x=x;s.z=z;}
  else if(isAccessible(x,s.z))s.x=x;
  else if(isAccessible(s.x,z))s.z=z;
 }
 if(ix||iz)s.heading=Math.atan2(ix,iz);
 const overlapAfter=collisionDepth(s);
 const hit=overlapAfter>overlapBefore+.001;
 // Let the rider step out of a jam, but never move deeper into a car or pedestrian.
 if(overlapAfter>0&&(overlapBefore===0||overlapAfter>=overlapBefore-.001)){s.x=previousX;s.z=previousZ;}
 if(s.hole&&!s.holeUsed&&s.h<.65&&Math.hypot(s.x-s.hole.x,s.z-s.hole.z)<1.9){
  s.x=previousX;s.z=previousZ;s.holeUsed=true;s.trappedHole=true;s.slips++;s.stun=10;s.crashes++;
 }
 advanceTraffic(s);
 advanceWalkers(s);collectSupply(s);
 // A car contact must leave space to steer out rather than form a permanent box.
 if(hit&&s.h<.94){for(const lane of s.lanes)for(const car of lane.cars){const pose=carPose(lane,car);if(Math.abs(pose.x-s.x)<3.2&&Math.abs(pose.z-s.z)<3.2){const axis=lane.axis==='x'?'x':'z';car.d+=Math.sign(pose[axis]-s[axis]||1)*lane.direction*2.6;car.speed=0;}}}
 const contact=collision(s);
 const blocked=contact||hit;
 const newContact=blocked&&!s.carContact;
 s.carContact=blocked;
 s.contactGrace=Math.max(0,(s.contactGrace??0)-DT);
 if(newContact&&s.stun===0&&s.contactGrace===0){
  s.contactGrace=1.2;
  s.crashes++;
  s.stun=.38;
  s.time=Math.max(0,s.time-4);
  s.stamina=Math.max(0,s.stamina-14);
  if(s.stamina<=0){s.done=true;s.won=false;s.endReason='stamina';return;}
  if(s.time<=0){s.done=true;return;}
 }
 if(Math.hypot(s.x-s.dx,s.z-s.dz)<2.75&&s.h<.6){
  s.deliveries++;
  if(s.mode!=='endless'){s.done=true;s.won=true;return;}
   s.handoff=1.15;
   s.stamina=Math.min(100,s.stamina+8);
 }
}
export const tokenReward = s => s.mode==='endless'?Math.floor(s.deliveries/milestones)*10:0;
