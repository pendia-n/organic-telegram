import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildHorse, animateHorse } from './horse.js';
import { mulberry32 } from './rng.js';
import { CELL, EDGE, ROAD, GRID, carPose, lightOpen } from '../game-public/ride-rules.js';

const sceneColor = 0xa8cddd;
const carPaint = [0xd66a4b,0x7da6b0,0xbaac94,0x3b4b62,0xe7ac50,0x6b997f,0xe8ddd1,0x926b96];
const unit = new THREE.BoxGeometry(1, 1, 1);
const paint = color => new THREE.MeshStandardMaterial({ color, roughness: .82 });
const dark = paint(0x26242a);
const warm = paint(0x996238);
const steel = paint(0x5f6270);
const pane = new THREE.MeshStandardMaterial({ color: 0x47636c, roughness: .35 });
const headlamp = new THREE.MeshBasicMaterial({ color: 0xffebbd });
const brake = new THREE.MeshBasicMaterial({ color: 0xe86745 });
const pulseMat = new THREE.MeshBasicMaterial({ color: 0xffc65e, transparent: true, opacity: .85, depthWrite: false });
const mat = new THREE.Object3D();

function box(material, x, y, z, w, h, l) {
  const mesh = new THREE.Mesh(unit, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, l);
  return mesh;
}

function tileTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2048;
  const ctx = canvas.getContext('2d');
  const scale = canvas.width / (EDGE + 22);
  const map = x => (x + 11) * scale;
  const rand = mulberry32(82);
  ctx.fillStyle = '#58545b';
  ctx.fillRect(0, 0, 2048, 2048);
  for (let i = 0; i < 37000; i++) {
    ctx.fillStyle = rand() < .5 ? '#93849026' : '#2c263626';
    ctx.fillRect(rand() * 2048, rand() * 2048, 1 + rand() * 3, 1 + rand() * 4);
  }
  for (let row = 0; row < GRID - 1; row++) for (let col = 0; col < GRID - 1; col++) {
    const x = map(col * CELL + ROAD), z = map(row * CELL + ROAD), size = (CELL - ROAD * 2) * scale;
    ctx.fillStyle = '#807176'; ctx.fillRect(x,z,size,size);
    ctx.strokeStyle = '#bda6a0'; ctx.lineWidth = 2; ctx.strokeRect(x,z,size,size);
    ctx.strokeStyle = '#5d50532e';
    for (let i = 7; i < size; i += 15) {
      ctx.beginPath(); ctx.moveTo(x+i,z); ctx.lineTo(x+i,z+size); ctx.moveTo(x,z+i); ctx.lineTo(x+size,z+i); ctx.stroke();
    }
  }
  ctx.strokeStyle = '#dbc38b'; ctx.lineWidth = 2;
  ctx.setLineDash([14,14]);
  for (let road = 0; road < GRID; road++) for (let line = 0; line < GRID - 1; line++) {
    const x = road * CELL, from = line * CELL + ROAD + .9, to = (line + 1) * CELL - ROAD - .9;
    ctx.beginPath(); ctx.moveTo(map(x),map(from)); ctx.lineTo(map(x),map(to));
    ctx.moveTo(map(from),map(x)); ctx.lineTo(map(to),map(x)); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = '#c8b8ab';
  for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) {
    const x = c * CELL, z = r * CELL;
    for (let i = -3; i <= 3; i++) for (const side of [-1,1]) {
      ctx.fillRect(map(x+i),map(z+side*3.9)-3,.6*scale,.8*scale);
      ctx.fillRect(map(x+side*3.9)-3,map(z+i),.8*scale,.6*scale);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function facade(rand, base, cols) {
  const canvas = document.createElement('canvas');
  canvas.width = 96; canvas.height = 180;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = base; ctx.fillRect(0, 0, 96, 180);
  const trim='#fff1d2';
  for(let y=9;y<139;y+=31){
    for(let i=0;i<cols;i++){
      const span=82/cols,x=7+i*span,w=span-5;
      ctx.fillStyle=trim;ctx.beginPath();
      ctx.roundRect(x,y,w,24,[w*.5,w*.5,2,2]);ctx.fill();
      ctx.fillStyle=rand()<.25?'#ecc06f':'#466e87';ctx.beginPath();
      ctx.roundRect(x+2,y+2,w-4,19,[(w-4)*.5,(w-4)*.5,1,1]);ctx.fill();
      ctx.fillStyle='#cee6ee80';ctx.fillRect(x+4,y+11,w*.25,6);
      ctx.fillStyle=trim;ctx.fillRect(x+w/2-.6,y+5,1.2,17);
      ctx.fillRect(x-1,y+22,w+2,2);
    }
  }
  ctx.fillStyle='#f4dba9';ctx.fillRect(0,142,96,38);
  ctx.fillStyle='#284d62';
  for(let i=0;i<3;i++){ctx.beginPath();ctx.roundRect(5+i*30,152,26,28,3);ctx.fill();}
  ctx.fillStyle='#fff5d8';ctx.beginPath();ctx.roundRect(6,140,84,11,4);ctx.fill();
  ctx.fillStyle='#573744';ctx.font='bold 8px sans-serif';ctx.textAlign='center';
  ctx.fillText(['CAFÉ','BAKERY','FLOWERS','BOOKS','MARKET'][Math.floor(rand()*5)],48,148);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: texture, roughness: .93 });
}

function instances(scene, geometry, material, shapes) {
  if (!shapes.length) return;
  const group = new THREE.InstancedMesh(geometry, material, shapes.length);
  shapes.forEach(([x, y, z, w, h, d, yaw = 0], i) => {
    mat.position.set(x,y,z); mat.scale.set(w,h,d); mat.rotation.set(0,yaw,0); mat.updateMatrix();
    group.setMatrixAt(i, mat.matrix);
  });
  scene.add(group);
}

function buildCity(scene) {
  const rand = mulberry32(61828);
  const colors = ['#d84956','#e6a739','#478daa','#a45a99','#71a77b','#e87949'];
  const walls = colors.map((color, i) => facade(rand, color, i % 3 + 2));
  const lots = walls.map(() => []);
  const cap = [], trunks = [], trees = [], lamps = [], bulbs = [], awnings = [], buildings = [];
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(EDGE+22,EDGE+22), new THREE.MeshStandardMaterial({ map:tileTexture(), roughness: .88 }));
  floor.position.set(EDGE/2,0,EDGE/2); floor.rotation.x = -Math.PI/2;
  scene.add(floor);
  for (let row=0;row<GRID-1;row++) for (let col=0;col<GRID-1;col++) {
    const x = (col+.5)*CELL, z = (row+.5)*CELL;
    if (rand() > .13) {
      const w = 10+rand()*2,d = 10+rand()*2,h = 4.5+rand()*3+Math.pow(rand(),3)*5;
      lots[Math.floor(rand()*walls.length)].push([x,h/2,z,w,h,d]);
      cap.push([x,h+.21,z,w+.25,.42,d+.25],[x+.9,h+.75,z-1.2,3.1,1.4,2.2]);
      buildings.push(new THREE.Box3(new THREE.Vector3(x-w/2-.22,0,z-d/2-.22), new THREE.Vector3(x+w/2+.22,h+.45,z+d/2+.22)));
      if (rand() < .53) awnings.push([x,2.3,z-d*.5-.5,w*.72,.21,1.7]);
    } else {
      cap.push([x,.22,z,8.2,.39,7.1]);
      trunks.push([x,1.1,z,.33,2.2,.33]); trees.push([x,2.9,z,2.1,1.9,2.1]);
    }
    const lx=col*CELL+4.95, lz=row*CELL+4.95;
    lamps.push([lx,1.8,lz,.14,3.6,.14]); bulbs.push([lx,3.64,lz,.52,.27,.52]);
  }
  const rounded=new RoundedBoxGeometry(1,1,1,2,.055);
  lots.forEach((shapes,i)=>instances(scene,rounded,walls[i],shapes));
  instances(scene,unit,paint(0x5f5057),cap);
  instances(scene,unit,warm,trunks);
  instances(scene,new THREE.IcosahedronGeometry(1,1),paint(0x4f7163),trees);
  instances(scene,unit,steel,lamps);
  instances(scene,unit,headlamp,bulbs);
  instances(scene,rounded,paint(0xf0b346),awnings);
  return buildings;
}

function vehicle(i, hue) {
  const group = new THREE.Group();
  const body = paint(carPaint[hue]);
  const van = i % 7 === 0;
  group.add(
    box(body,0,.52,0,1.62,.61,3.45),
    box(pane,0,1.02,van?-.1:-.22,1.39,van?.85:.63,van?2.6:1.62),
    box(body,0,van?1.51:1.36,van?-.2:-.25,1.42,.16,van?2.47:1.46),
    box(dark,0,.27,0,1.64,.28,3.4),
  );
  for (const x of [-.69,.69]) {
    group.add(box(headlamp,x,.58,1.737,.24,.21,.06),box(brake,x,.6,-1.737,.26,.20,.06));
    for (const z of [-1.09,1.08]) group.add(box(dark,x*1.13,.29,z,.24,.56,.54));
  }
  return group;
}

function makeSignals(scene) {
  const signals = [];
  for (const row of [1,2,4,5,7]) for (const col of [0,2,4,6,8]) {
    const x = col*CELL,z=row*CELL;
    const lights = [];
    for (const [axis,px,pz] of [['x',x+3.95,z-3.95],['z',x-3.95,z+3.95]]) {
      const signal = new THREE.Group();
      signal.position.set(px,0,pz);
      if (axis==='x') signal.rotation.y = Math.PI/2;
      const bulb = new THREE.MeshBasicMaterial({color:0xf26049});
      signal.add(box(dark,0,1.4,0,.15,2.8,.15),box(dark,0,2.8,0,.47,.66,.34),
        box(bulb,0,2.85,-.18,.25,.31,.045),box(bulb,0,2.85,.18,.25,.31,.045));
      scene.add(signal);
      lights.push({axis,bulb});
    }
    signals.push({row,col,lights});
  }
  return signals;
}

export function createCityView(canvas) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true});
  renderer.setPixelRatio(Math.min(1.65, window.devicePixelRatio));
  renderer.setClearColor(sceneColor);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(sceneColor,36,105);
  const camera = new THREE.PerspectiveCamera(47,1,.18,160);
  const target = new THREE.Vector3(), followOrigin = new THREE.Vector3();
  const aim = new THREE.Vector3(), hit = new THREE.Vector3();
  const viewRay = new THREE.Ray();
  scene.add(new THREE.HemisphereLight(0xffeddb,0x91a7bc,2.35));
  const sun = new THREE.DirectionalLight(0xffdfaf,2.7);
  sun.position.set(-20,28,-24);
  scene.add(sun);
  const buildings = buildCity(scene);
  const signals = makeSignals(scene);
  const horse = buildHorse(mulberry32(774));
  horse.group.add(box(warm,-.4,2.04,-.52,.2,.46,.51),box(warm,.4,2.04,-.52,.2,.46,.51),
    box(paint(0xe0b477),0,2.32,-.75,.55,.45,.44),box(paint(0x8c5937),0,2.55,-.75,.09,.03,.44));
  scene.add(horse.group);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.05,22),new THREE.MeshBasicMaterial({color:0x211e27,transparent:true,opacity:.36,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.scale.y=1.75;scene.add(shadow);

  const dustGeometry = new THREE.IcosahedronGeometry(1,0);
  const dust = Array.from({length:24},()=>{
    const material = new THREE.MeshBasicMaterial({color:0xe9c5a0,transparent:true,opacity:0,depthWrite:false});
    const mesh = new THREE.Mesh(dustGeometry,material);
    mesh.visible = false;
    scene.add(mesh);
    return {mesh,age:1,vx:0,vz:0};
  });
  let dustIndex=0, dustClock=0, stride=0, previousHeight=0;
  function kickDust(x,z,heading,landing){
    const puff=dust[dustIndex++%dust.length];
    const spread=(Math.random()-.5)*1.25;
    puff.age=0;
    puff.vx=-Math.sin(heading)*1.1+Math.cos(heading)*spread;
    puff.vz=-Math.cos(heading)*1.1-Math.sin(heading)*spread;
    puff.mesh.position.set(x+spread,.07,z);
    puff.mesh.scale.setScalar(landing ? .16 : .085);
    puff.mesh.visible=true;
  }

  const compass = new THREE.Group();
  const rings = new THREE.Group();
  for (const radius of [1.68,2.27]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius,.05,5,42),pulseMat);
    ring.rotation.x = Math.PI/2; rings.add(ring);
  }
  compass.add(rings);
  const marker = new THREE.Mesh(new THREE.OctahedronGeometry(.67),new THREE.MeshBasicMaterial({color:0xffd485}));
  compass.add(marker); scene.add(compass);
  const cars = [];
  let pinned=false, lastState, elapsed=0, lastX=0,lastZ=0,speed=0, cameraDistance=0, cameraBack=0;
  const resize = new ResizeObserver(()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (w&&h) {renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  });
  resize.observe(canvas);

  return {
    draw(state,dt,preview=false){
      elapsed+=dt;
      const isNew=lastState!==state&&(!lastState||state.tick<lastState.tick-20);
      lastState=state;
      if(isNew||Math.hypot(horse.group.position.x-state.x,horse.group.position.z-state.z)>4){
        horse.group.position.set(state.x,state.h,state.z);
      }else{
        const ease=1-Math.exp(-17*dt);
        horse.group.position.x+=(state.x-horse.group.position.x)*ease;
        horse.group.position.y+=(state.h-horse.group.position.y)*ease;
        horse.group.position.z+=(state.z-horse.group.position.z)*ease;
      }
      const angle=Math.atan2(Math.sin(state.heading-horse.group.rotation.y),Math.cos(state.heading-horse.group.rotation.y));
      horse.group.rotation.y+=angle*(1-Math.exp(-13*dt));
      const velocity=Math.min(13,Math.hypot(state.x-lastX,state.z-lastZ)/Math.max(dt,.005));
      speed+=(velocity-speed)*(1-Math.exp(-8*dt));lastX=state.x;lastZ=state.z;
      stride+=dt*Math.min(1.7,speed*.19);
      animateHorse(horse,stride,speed);
      horse.group.rotation.z+=(-Math.max(-.18,Math.min(.18,angle*.32))*Math.min(1,speed/5)-horse.group.rotation.z)*(1-Math.exp(-11*dt));
      const position=horse.group.position;
      const landed=previousHeight>.08&&state.h<=.08;
      previousHeight=state.h;
      dustClock+=dt;
      if(!preview&&state.h<.08&&(landed||speed>3&&dustClock>.11)){
        kickDust(position.x,position.z,horse.group.rotation.y,landed);
        if(landed)kickDust(position.x,position.z,horse.group.rotation.y,true);
        dustClock=0;
      }
      for(const puff of dust){
        if(!puff.mesh.visible)continue;
        puff.age+=dt;
        puff.mesh.visible=puff.age<.42;
        puff.mesh.position.x+=puff.vx*dt;
        puff.mesh.position.z+=puff.vz*dt;
        puff.mesh.position.y+=dt*.32;
        puff.mesh.scale.addScalar(dt*.34);
        puff.mesh.material.opacity=Math.max(0,.35*(1-puff.age/.42));
      }
      shadow.position.set(position.x,.025,position.z);
      shadow.material.opacity= .36-state.h*.09;
      compass.position.set(state.dx,.075,state.dz);
      rings.scale.setScalar(1+Math.sin(elapsed*2.6)*.07);
      marker.position.y=4.8+Math.sin(elapsed*3.1)*.36;
      marker.rotation.y=elapsed*.9;

      let i=0;
      for(const lane of state.lanes)for(const car of lane.cars){
        const pose=carPose(lane,car);
        if(!cars[i]){cars[i]=vehicle(i,car.hue);scene.add(cars[i]);}
        const model=cars[i++], jump=Math.hypot(model.position.x-pose.x,model.position.z-pose.z)>4;
        model.visible=Math.hypot(pose.x-state.x,pose.z-state.z)<70;
        const move=jump||isNew?1:1-Math.exp(-24*dt);
        model.position.x+=(pose.x-model.position.x)*move;
        model.position.z+=(pose.z-model.position.z)*move;
        model.rotation.y=pose.heading;
      }
      for(const {row,col,lights} of signals) for(const {axis,bulb} of lights){
        bulb.color.set(lightOpen(row,col,axis,state.tick)?0x8ee5ae:0xf87b6b);
      }
      const portrait=canvas.clientWidth<620;
      const rise=portrait?10.6:8.4, back=portrait?11.8:13.8;
      const follow=1-Math.exp(-10*dt);
      if(!pinned||isNew){
        followOrigin.set(state.x,1.9,state.z);target.copy(followOrigin);
        cameraDistance=Math.hypot(rise,back);cameraBack=back;
        pinned=true;
      }
      followOrigin.x+=(state.x-followOrigin.x)*follow;
      followOrigin.y+=(1.9+state.h*.55-followOrigin.y)*follow;
      followOrigin.z+=(state.z-followOrigin.z)*follow;
      const sideways=preview?4.5:0;
      let available=back;
      function clearDistance(offset){
        aim.set(sideways,rise,offset);
        let clear=aim.length();
        viewRay.set(followOrigin,aim.normalize());
        for(const building of buildings){
          if(viewRay.intersectBox(building,hit))clear=Math.min(clear,Math.max(1.6,hit.distanceTo(followOrigin)-.72));
        }
        return clear;
      }
      for(const fraction of [1,.72,.48,.25,0]){
        available=back*fraction;
        if(clearDistance(available)>=rise*.88)break;
      }
      cameraBack=Math.min(available,cameraBack+(available-cameraBack)*(1-Math.exp(-4.5*dt)));
      const clear=clearDistance(cameraBack);
      cameraDistance=Math.min(clear,cameraDistance+(clear-cameraDistance)*(1-Math.exp(-8*dt)));
      camera.position.copy(followOrigin).addScaledVector(aim,cameraDistance);
      target.copy(followOrigin);
      target.z-=Math.min(2.6,cameraDistance*.13);
      camera.lookAt(target);
      renderer.render(scene,camera);
    },
  };
}
