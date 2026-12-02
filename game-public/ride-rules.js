export const GRID=15, CELL=21, EDGE=(GRID-1)*CELL, DT=.05, ROAD=4.2;
export const NORTH=1,SOUTH=2,WEST=4,EAST=8,GALLOP=16,JUMP=32;
export const milestones=30;
const legacyColumns=[0,2,4,6,8], legacyRows=[1,2,4,5,7];
export const CAR_COLUMNS=[...legacyColumns,10,12,14], CAR_ROWS=[...legacyRows,9,10,12,14];
const carLength=2.8, legacyEdge=8*CELL;
const edgeFor=s=>s.expanded?EDGE:legacyEdge;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const wrap=(x,limit)=>((x+10)%limit+limit)%limit-10;
const nearGrid=n=>Math.abs(n-Math.round(n/CELL)*CELL);
const isAccessible=(x,z)=>nearGrid(x)<ROAD+1.15||nearGrid(z)<ROAD+1.15;
function random(s){
 let n=s.rng>>>0;n^=n<<13;n^=n>>>17;n^=n<<5;s.rng=n>>>0;
 return s.rng/4294967296;
}
function route(s){
 const x0=Math.round(s.x/CELL),z0=Math.round(s.z/CELL);
 const edge=edgeFor(s),grid=edge/CELL+1;
 for(let i=0;i<60;i++){
  const xi=s.mode==='endless'?x0+Math.floor(random(s)*11)-5:Math.floor(random(s)*grid),zi=s.mode==='endless'?z0+Math.floor(random(s)*11)-5:Math.floor(random(s)*grid), length=Math.abs(xi-x0)+Math.abs(zi-z0);
  if(length>=3&&length<(s.expanded?11:8)){s.dx=xi*CELL;s.dz=zi*CELL;return length;}
 }
 s.dx=x0>grid/2?CELL:edge-CELL;s.dz=z0*CELL;
 return Math.abs(s.dx-s.x)/CELL;
}
function traffic(s){
 const lanes=[], limit=EDGE+20;
 const originX=s.mode==='endless'?Math.floor(s.x/CELL)-7:0,originZ=s.mode==='endless'?Math.floor(s.z/CELL)-7:0;
 s.trafficX=originX;s.trafficZ=originZ;
 for(const [axis,rows] of [['x',CAR_ROWS],['z',CAR_COLUMNS]]){
  for(const row of rows)for(const direction of [-1,1]){
   const count=laneTraffic(s);
   const cars=Array.from({length:count},(_,i)=>({
    d:wrap(i*limit/count+random(s)*9,limit),speed:0,base:6.5+random(s)*4,hue:Math.floor(random(s)*8),
   }));
   lanes.push({axis,row:row+(axis==='x'?originZ:originX),direction,cars,edge:EDGE,origin:(axis==='x'?originX:originZ)*CELL});
  }
 }
 return lanes;
}
function laneTraffic(s){return 6+Math.floor(random(s)*4);}
export function begin(seed,mode='single'){
 const s={expanded:true,rng:seed>>>0||1,mode,tick:0,x:CELL*4,z:CELL*4,h:0,vy:0,heading:Math.PI,jumpHeld:false,
  stamina:100,deliveries:0,passenger:seed>>>0&7,handoff:0,crashes:0,time:0,stun:0,done:false,won:false,dx:0,dz:0,lanes:[]};
 s.lanes=traffic(s);s.time=timer(s,route(s));
 return s;
}
function timer(s,distance){
 const density=s.mode==='endless'?Math.min(11,s.deliveries*.15):0;
 return s.expanded?45+distance*CELL/5.15-density:Math.max(25,25+distance*CELL/5.6-density);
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
   const approachesHorse=s.h<=.94&&Math.abs(proposed[across]-s[across])<1.4
    && Math.abs(proposed[along]-s[along])<3
    && Math.abs(proposed[along]-s[along])<Math.abs(pose[along]-s[along]);
   if(crossesCar||approachesHorse)car.speed=0;
   else car.d=next;
  }
 }
}
function collision(s){
 if(s.h>.94)return false;
 return s.lanes.some(lane=>lane.cars.some(car=>{
  const pose=carPose(lane,car);
  const a=Math.abs(s.x-pose.x),b=Math.abs(s.z-pose.z);
  return lane.axis==='x'?a<2.0&&b<1.25:a<1.25&&b<2.0;
 }));
}
export function step(s,input=0){
 if(s.done)return;
 s.tick++;
 if(s.handoff>0){
  s.handoff=Math.max(0,s.handoff-DT);
  advanceTraffic(s);
  if(s.handoff===0){
   s.passenger=Math.floor(random(s)*8);
   s.time=timer(s,route(s));
  }
  return;
 }
 s.time-=DT;
 if(s.time<=0){s.time=0;s.done=true;return;}
 s.stun=Math.max(0,s.stun-DT);
 const ix=Number(Boolean(input&EAST))-Number(Boolean(input&WEST));
 const iz=Number(Boolean(input&SOUTH))-Number(Boolean(input&NORTH));
 const length=Math.hypot(ix,iz)||1,jumping=Boolean(input&JUMP);
 if(jumping&&!s.jumpHeld)s.jumpBuffer=.18;
 s.jumpBuffer=Math.max(0,(s.jumpBuffer??0)-DT);
 if(s.jumpBuffer>0&&s.h===0&&s.stun===0&&s.stamina>=12){s.vy=6.6;s.stamina-=11;s.jumpBuffer=0;}
 s.jumpHeld=jumping;
 if(s.h>0||s.vy>0){s.vy-=14.7*DT;s.h=Math.max(0,s.h+s.vy*DT);if(!s.h)s.vy=0;}
 const sprint=(input&GALLOP)&&s.stamina>0&&(ix||iz)&&s.stun===0;
 s.stamina=clamp(s.stamina+(sprint?-23:12)*DT,0,100);
 const speed=s.stun>0?4.8:sprint?12.6:7.0;
 const edge=edgeFor(s);
 const wantedX=s.x+ix/length*speed*DT,wantedZ=s.z+iz/length*speed*DT;
 const x=s.mode==='endless'?wantedX:clamp(wantedX,-1,edge+1),z=s.mode==='endless'?wantedZ:clamp(wantedZ,-1,edge+1);
 if(s.mode==='endless'&&(Math.abs(Math.floor(s.x/CELL)-(s.trafficX??0)-7)>5||Math.abs(Math.floor(s.z/CELL)-(s.trafficZ??0)-7)>5))s.lanes=traffic(s);
 const previousX=s.x,previousZ=s.z;
 const wasOverlapping=collision(s);
 if(isAccessible(x,z)){s.x=x;s.z=z;}
 else if(isAccessible(x,s.z))s.x=x;
 else if(isAccessible(s.x,z))s.z=z;
 if(ix||iz)s.heading=Math.atan2(ix,iz);
 const hit=collision(s)&&!wasOverlapping;
 if(hit){s.x=previousX;s.z=previousZ;}
 advanceTraffic(s);
 const contact=hit||collision(s);
 const newContact=contact&&!s.carContact;
 s.carContact=contact;
 if(newContact&&s.stun===0){
  s.crashes++;
  s.stun=.38;
  s.time=Math.max(0,s.time-4);
  s.stamina=Math.max(0,s.stamina-14);
  if(s.time<=0){s.done=true;return;}
 }
 if(Math.hypot(s.x-s.dx,s.z-s.dz)<2.75&&s.h<.6){
  s.deliveries++;
  if(s.mode==='single'){s.done=true;s.won=true;return;}
  s.handoff=1.15;
 }
}
export const tokenReward = s => s.mode==='endless'?Math.floor(s.deliveries/milestones)*10:0;
