import {activeCampaigns,drawCampaigns,campaignImage} from './world-campaigns.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildHorse, animateHorse } from './horse.js';
import { mulberry32 } from './rng.js';
import { CELL, EDGE, ROAD, GRID, CAR_ROWS, CAR_COLUMNS, carPose, lightOpen } from '../game-public/ride-rules.js';

const sceneColor = 0xc3d8dc;
const carPaint = [0xd66a4b,0x7da6b0,0xbaac94,0x3b4b62,0xe7ac50,0x6b997f,0xe8ddd1,0x926b96];
const unit = new THREE.BoxGeometry(1, 1, 1);
const round = new RoundedBoxGeometry(1,1,1,3,.14);
const wheel = new THREE.CylinderGeometry(.5,.5,1,24);
wheel.rotateZ(Math.PI/2);
const paint = color => new THREE.MeshStandardMaterial({ color, roughness: .82 });
const dark = paint(0x26242a);
const warm = paint(0x996238);
const steel = paint(0x5f6270);
const pane = new THREE.MeshStandardMaterial({ color: 0x47636c, roughness: .35 });
const headlamp = new THREE.MeshBasicMaterial({ color: 0xffebbd });
const brake = new THREE.MeshBasicMaterial({ color: 0xe86745 });
const pulseMat = new THREE.MeshBasicMaterial({ color: 0xffc65e, transparent: true, opacity: .85, depthWrite: false });
const mat = new THREE.Object3D();

function box(material, x, y, z, w, h, l, geometry = unit) {
  const mesh = new THREE.Mesh(geometry, material);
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
  ctx.fillStyle = '#636776';
  ctx.fillRect(0, 0, 2048, 2048);
  for (let i = 0; i < 37000; i++) {
    ctx.fillStyle = rand() < .5 ? '#93849026' : '#2c263626';
    ctx.fillRect(rand() * 2048, rand() * 2048, 1 + rand() * 3, 1 + rand() * 4);
  }
  for (let row = 0; row < GRID - 1; row++) for (let col = 0; col < GRID - 1; col++) {
    const x = map(col * CELL + ROAD), z = map(row * CELL + ROAD), size = (CELL - ROAD * 2) * scale;
    ctx.fillStyle = '#b7a59a'; ctx.fillRect(x,z,size,size);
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

function makeSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: 'varying vec3 vSky; void main(){vSky=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `
      varying vec3 vSky;
      void main(){
        vec3 ray=normalize(vSky);
        float h=clamp(ray.y*.5+.5,0.0,1.0);
        vec3 horizon=vec3(.86,.76,.66),blue=vec3(.37,.63,.77),zenith=vec3(.21,.43,.65);
        vec3 color=mix(horizon,blue,smoothstep(.43,.68,h));
        color=mix(color,zenith,smoothstep(.72,1.0,h));
        float cloudBand=sin(vSky.x*.021+sin(vSky.z*.012)*2.1)*sin(vSky.z*.016+vSky.x*.006);
        float cloud=smoothstep(.30,.72,cloudBand)*smoothstep(.40,.66,h)*(1.0-smoothstep(.76,.91,h));
        color=mix(color,vec3(.89,.84,.77),cloud*.24);
        float sun=exp(-length(ray- normalize(vec3(-.34,.27,-.90)))*55.0);
        color=mix(color,vec3(1.0,.83,.62),sun*.48);
        gl_FragColor=vec4(color,1.0);
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(480,32,18),material);
}

function instances(scene, geometry, material, shapes) {
  // Spatial batches let the renderer reject whole neighborhoods outside the view.
  const sectors=new Map();
  for(const shape of shapes){
    const key=Math.floor(shape[0]/(CELL*5))+':'+Math.floor(shape[2]/(CELL*5));
    if(!sectors.has(key))sectors.set(key,[]);
    sectors.get(key).push(shape);
  }
  for(const nearby of sectors.values()){
    const group=new THREE.InstancedMesh(geometry,material,nearby.length);
    nearby.forEach(([x,y,z,w,h,d,yaw=0],i)=>{
      mat.position.set(x,y,z);mat.scale.set(w,h,d);mat.rotation.set(0,yaw,0);mat.updateMatrix();group.setMatrixAt(i,mat.matrix);
    });
    group.computeBoundingSphere();group.userData.staticShapes=nearby;group.userData.staticMatrices=group.instanceMatrix.array.slice();scene.add(group);
  }
}

function buildCity(scene, rowOffset=0, colOffset=0) {
  const colors = ['#ba725c','#d7b175','#7aabb1','#a7899c','#89a58c','#df9d78'];
  const walls = colors.map(paint);
  for(const wall of walls)wall.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vFacade;varying float vVertical;\n'+shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 facade=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        facade=instanceMatrix*facade;
      #endif
      vFacade=(modelMatrix*facade).xyz;vVertical=1.-abs(objectNormal.y);`);
    shader.fragmentShader='varying vec3 vFacade;varying float vVertical;\n'+shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 cell=fract(vec2(vFacade.x+vFacade.z,vFacade.y)/vec2(3.1,1.52));
      float pane=step(.23,cell.x)*step(cell.x,.65)*step(.22,cell.y)*step(cell.y,.82);
      float distant=smoothstep(40.,52.,distance(cameraPosition,vFacade))*step(.6,vVertical);
      float grain=fract(sin(dot(floor(vFacade.xz*1.7),vec2(12.9898,78.233)))*43758.5453);
      float heightTint=smoothstep(0.,18.,vFacade.y);
      diffuseColor.rgb*=.91+grain*.12+heightTint*.035;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.105,.115),pane*distant*.88);`);
  };
  const frames = [], glazing = [], mullions = [], shopGlass = [], signs = colors.map(() => []);
  const arches = new THREE.Shape();
  arches.moveTo(-.5,-.5); arches.lineTo(.5,-.5); arches.lineTo(.5,.04);
  arches.absarc(0,.04,.5,0,Math.PI,false); arches.lineTo(-.5,-.5);
  const arch = new THREE.ExtrudeGeometry(arches,{depth:.15,bevelEnabled:true,bevelSize:.034,bevelThickness:.028,bevelSegments:1,steps:1,curveSegments:6});
  const lots = walls.map(() => []);
  const roofs = [], yards = [], paths = [], hedges = [];
  const cap = [], trunks = [], trees = [[],[],[]], lamps = [], bulbs = [], awnings = [], buildings = [];
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(EDGE+22,EDGE+22), new THREE.MeshStandardMaterial({ map:tileTexture(), roughness: .88 }));
  floor.position.set(EDGE/2+colOffset*CELL,0,EDGE/2+rowOffset*CELL); floor.rotation.x = -Math.PI/2;
  scene.add(floor);
  for (let row=rowOffset;row<rowOffset+GRID-1;row++) for (let col=colOffset;col<colOffset+GRID-1;col++) {
    const rand = mulberry32(61828 ^ Math.imul(row,73856093) ^ Math.imul(col,19349663));
    const x = (col+.5)*CELL, z = (row+.5)*CELL;
    const suburb=Math.max(Math.abs(row-4),Math.abs(col-4))>=8;
    const amenity=rand();
    if(suburb&&amenity>.27){
      const offset=(rand()-.5)*1.5;
      const houseX=x+offset, houseZ=z-1.6;
      const w=6.3+rand()*2.2,d=6.7+rand()*1.7,h=2.9+rand()*.65;
      const color=Math.floor(rand()*walls.length);
      yards.push([x,.07,z,12,.12,12]);
      paths.push([houseX,.15,z+3.75,1.22,.04,4.12]);
      hedges.push([x-5.22,.65,z,1.07,1.13,10], [x+5.22,.65,z,1.07,1.13,10]);
      lots[color].push([houseX,h/2,houseZ,w,h,d]);
      roofs.push([houseX,h+.65,houseZ,w*.74,1.38,d+.65]);
      shopGlass.push([houseX,.95,houseZ+d/2+.11,.93,1.83,.18]);
      for(const wx of [-1.76,1.76]){
        frames.push([houseX+wx,1.68,houseZ+d/2+.04,.96,1.04,.58]);
        glazing.push([houseX+wx,1.71,houseZ+d/2+.2,.72,.81,.38]);
      }
      buildings.push(new THREE.Box3(new THREE.Vector3(houseX-w/2,0,houseZ-d/2),new THREE.Vector3(houseX+w/2,h+1.35,houseZ+d/2)));
    }else if(!suburb&&amenity>.13){
      const w = 9+rand()*2.2,d = 9+rand()*2.2;
      const district=((Math.floor(row/4)+Math.floor(col/4)*2)%4+4)%4;
      const floors=1+Math.floor(rand()*3)+(district===2?2:0);
      const h = 2.45 + floors*1.52;
      const tone=(district+Math.floor(rand()*3))%walls.length;
      lots[tone].push([x,h/2,z,w,h,d]);
      cap.push([x,h+.18,z,w+.38,.34,d+.38],[x,h-.28,z,w+.19,.13,d+.19]);
      buildings.push(new THREE.Box3(new THREE.Vector3(x-w/2-.22,0,z-d/2-.22), new THREE.Vector3(x+w/2+.22,h+.45,z+d/2+.22)));
      if(district===0)cap.push([x,h+.55,z,w*.82,.73,d*.12]);
      if(district===2)lots[tone].push([x-w*.24,h+1.1,z-d*.24,w*.33,2.2,d*.36]);
      for (let side=0;side<4;side++) {
        const yaw=side*Math.PI/2, sin=Math.sin(yaw), cos=Math.cos(yaw);
        const width=side%2?d:w, depth=side%2?w:d;
        const place=(parts, along, y, outset, sx, sy, sz)=>parts.push([x+along*cos+(depth/2+outset)*sin,y,z-along*sin+(depth/2+outset)*cos,sx,sy,sz,yaw]);
        for(let column=-(district===3?0:1);column<=(district===3?0:1);column++) {
          const along=column*width*.265;
          for(let level=0;level<floors;level++) {
            const y=3.12+level*1.52;
            place(frames,along,y,.01,1.12,1.24,1);
            place(glazing,along,y,.17,.84,.96,.46);
            place(mullions,along,y-.62,.14,1.18,.13,.33);
            place(mullions,along,y-.07,.27,.055,.83,.052);
          }
          place(shopGlass,along,.93,.046,column===0?1.27:width*.22,1.56,.14);
          place(mullions,along,.93,.14,.065,1.56,.05);
        }
        place(signs[(tone+side+2)%colors.length],0,2.1,.19,width*.8,.47,.23);
        if ((row+col+side)%3===0) place(awnings,0,1.82,.33,width*.74,.2,.9);
      }
    } else {
      const pool=((row+col)%3+3)%3===0;
      if(pool){
        cap.push([x,.12,z,9.5,.20,7.3]);
        const water=new THREE.Mesh(new RoundedBoxGeometry(8.7,.12,6.5,3,.18),new THREE.MeshPhysicalMaterial({color:0x5ca7b1,roughness:.22,metalness:.1,clearcoat:1}));water.position.set(x,.26,z);scene.add(water);
        for(let lane=0;lane<4;lane++){
          const stripe=box(paint(0xd6e9df),x-3+lane*2,.329,z,.06,.008,5.6);scene.add(stripe);
        }
      }else{
        const lawn=box(paint(0x7d9c79),x,.10,z,10.6,.15,10.6,round);scene.add(lawn);
        for(let tree=0;tree<6;tree++){
          const tx=x+Math.cos(tree*2.4)*3.2,tz=z+Math.sin(tree*2.4)*3.2;
          trunks.push([tx,1.1,tz,.56,2.2,.56]);
          const tone=((tree+row+col)%3+3)%3, crownY=2.77+rand()*.28;
          trees[tone].push([tx,crownY,tz,1.35,1.48,1.28]);
          for(let lobe=0;lobe<6;lobe++){
            const angle=lobe*Math.PI/3+rand()*.22,radius=.62+rand()*.12;
            const scale=.62+rand()*.28,leafTone=(tone+lobe%2+1)%3;
            trees[leafTone].push([tx+Math.cos(angle)*radius,crownY+.08+Math.sin(lobe*1.7)*.30,tz+Math.sin(angle)*radius,scale,scale*(.86+rand()*.24),scale]);
          }
          for(let branch=0;branch<3;branch++){
            const angle=branch*Math.PI*2/3;
            trunks.push([tx+Math.cos(angle)*.32,1.78,tz+Math.sin(angle)*.32,.19,.95,.19]);
          }
        }
        for(const dx of [-3,3]){
          scene.add(box(warm,x+dx,.65,z,2,.12,.65,round));
          scene.add(box(warm,x+dx,.92,z-.28,2,.50,.10,round));
        }
      }
    }
    const lx=col*CELL+4.95, lz=row*CELL+4.95;
    lamps.push([lx,1.8,lz,.14,3.6,.14]); bulbs.push([lx,3.64,lz,.52,.27,.52]);
  }
  const rounded=new RoundedBoxGeometry(1,1,1,1,.055);
  lots.forEach((shapes,i)=>instances(scene,rounded,walls[i],shapes));
  instances(scene,rounded,paint(0x88996a),yards);
  instances(scene,rounded,paint(0xcbbca3),paths);
  instances(scene,rounded,paint(0x4c7151),hedges);
  const roof=new THREE.CylinderGeometry(1,1,1,3);
  roof.rotateX(Math.PI/2);roof.rotateZ(Math.PI/6);
  instances(scene,roof,paint(0x75483c),roofs);
  instances(scene,rounded,paint(0xf1d3a9),cap);
  instances(scene,arch,paint(0xffedcd),frames);
  instances(scene,arch,pane,glazing);
  instances(scene,rounded,paint(0xffead1),mullions);
  instances(scene,rounded,pane,shopGlass);
  signs.forEach((shapes,i)=>instances(scene,rounded,walls[i],shapes));
  instances(scene,new THREE.CylinderGeometry(.13,.25,1,8),warm,trunks);
  const leafTile=document.createElement('canvas');leafTile.width=leafTile.height=128;
  const leafInk=leafTile.getContext('2d');
  for(let i=0;i<44;i++){const angle=i*2.399,r=Math.sqrt(i/44)*52;leafInk.fillStyle=['#e2edbc','#b7d08b','#8daa68'][i%3];leafInk.beginPath();leafInk.ellipse(64+Math.cos(angle)*r,64+Math.sin(angle)*r,7+i%4,3.8,angle,0,Math.PI*2);leafInk.fill();}
  const leafMap=new THREE.CanvasTexture(leafTile);leafMap.colorSpace=THREE.SRGBColorSpace;
  const leafFans=[];for(let i=0;i<4;i++){const fan=new THREE.PlaneGeometry(2,2);fan.rotateY(i*Math.PI/4);fan.rotateX(.18*Math.sin(i*2.4));leafFans.push(fan);}
  const foliage=mergeGeometries(leafFans);leafFans.forEach(fan=>fan.dispose());
  [0x4f7842,0x6a914e,0x8eaa60].forEach((color,index)=>instances(scene,foliage,new THREE.MeshStandardMaterial({color,map:leafMap,alphaTest:.35,side:THREE.DoubleSide,roughness:.92}),trees[index]));
  instances(scene,unit,steel,lamps);
  instances(scene,unit,headlamp,bulbs);
  instances(scene,rounded,paint(0xf0b346),awnings);
  return buildings;
}

function vehicle(i, hue) {
  const group = new THREE.Group();
  const body = new THREE.MeshPhysicalMaterial({color:carPaint[hue],roughness:.31,metalness:.16,clearcoat:.6});group.userData.body=body;
  const van = i % 7 === 0;
  if(i%11===3){
    const tyre=new THREE.TorusGeometry(.36,.055,7,24),tyreMat=paint(0x26373e);
    for(const z of [-.65,.65]){const wheel=new THREE.Mesh(tyre,tyreMat);wheel.rotation.y=Math.PI/2;wheel.position.set(0,.37,z);group.add(wheel);}
    for(const [a,b] of [[[0,.37,-.65],[0,.85,0]],[[0,.85,0],[0,.37,.65]],[[0,.37,-.65],[0,.37,.65]]]){
      const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),delta=end.clone().sub(start);
      const strut=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,delta.length(),8),body);strut.position.copy(start.add(end).multiplyScalar(.5));strut.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());group.add(strut);
    }
    const rider=box(body,0,1.08,-.08,.32,.48,.30,round);group.add(rider);
    const head=new THREE.Mesh(new THREE.SphereGeometry(.15,16,12),warm);head.position.set(0,1.52,-.08);group.add(head);
    return group;
  }
  const silhouette=new THREE.Shape();
  silhouette.moveTo(-1.77,.29);silhouette.lineTo(1.72,.29);silhouette.lineTo(1.76,.58);
  silhouette.quadraticCurveTo(1.74,.86,1.39,.91);silhouette.lineTo(.88,1.02);silhouette.lineTo(-.92,1.02);
  silhouette.quadraticCurveTo(-1.52,.98,-1.73,.73);silhouette.closePath();
  const hullGeometry=new THREE.ExtrudeGeometry(silhouette,{depth:1.54,bevelEnabled:true,bevelThickness:.075,bevelSize:.075,bevelSegments:3,steps:1,curveSegments:8});
  hullGeometry.rotateY(Math.PI/2);hullGeometry.translate(-.77,0,0);
  group.add(
    new THREE.Mesh(hullGeometry,body),
    box(pane,0,1.02,van?-.1:-.22,1.39,van?.85:.63,van?2.6:1.62,round),
    box(body,0,van?1.51:1.36,van?-.2:-.25,1.42,.16,van?2.47:1.46,round),
    box(dark,0,.27,0,1.64,.28,3.4),
  );
  group.add(box(steel,0,.36,1.75,1.40,.11,.08,round),box(dark,0,.55,1.76,.64,.18,.04,round),box(headlamp,0,.34,-1.76,.38,.16,.025,round));
  for(let grille=0;grille<3;grille++)group.add(box(steel,-.22+grille*.22,.54,1.79,.035,.20,.025,round));
  for(const side of [-1,1]){
    group.add(box(steel,side*.79,.94,.18,.08,.05,.22,round),box(body,side*.89,1.02,.52,.20,.13,.24,round),
      box(steel,side*.815,.77,.31,.035,.045,.18,round),box(steel,side*.815,.77,-.74,.035,.045,.18,round));
    group.add(box(steel,side*.815,.54,0,.025,.045,2.4,round));
  }
  for (const x of [-.69,.69]) {
    group.add(box(headlamp,x,.58,1.737,.24,.21,.06),box(brake,x,.6,-1.737,.26,.20,.06),
      box(steel,x,.31,1.78,.42,.09,.16,round),box(steel,x,.31,-1.78,.42,.09,.16,round));
    for (const z of [-1.09,1.08]) {
      group.add(box(dark,x*1.13,.29,z,.24,.56,.54,wheel));
      const hub=new THREE.Mesh(new THREE.CylinderGeometry(.20,.20,.075,20),paint(0xb9c2c2));hub.rotation.z=Math.PI/2;hub.position.set(x*1.13,.29,z);group.add(hub);
    }
  }
  return group;
}

function makeSignals(scene,rowOffset=0,colOffset=0) {
  const signals = [];
  for (const row of CAR_ROWS.map(row=>row+rowOffset)) for (const col of CAR_COLUMNS.map(col=>col+colOffset)) {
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
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
  const displayRatio=Math.min(1.65,window.devicePixelRatio||1);
  let pixelRatio=displayRatio;
  renderer.setPixelRatio(pixelRatio);
  renderer.setClearColor(sceneColor);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  const scene = new THREE.Scene();
  const sky=makeSky();scene.add(sky);
  scene.fog = new THREE.Fog(sceneColor,36,105);
  const camera = new THREE.PerspectiveCamera(47,1,.18,120);
  const target = new THREE.Vector3(), followOrigin = new THREE.Vector3();
  const aim = new THREE.Vector3(), hit = new THREE.Vector3();
  const viewRay = new THREE.Ray();
  scene.add(new THREE.HemisphereLight(0xffeddb,0x91a7bc,1.55));
  const sun = new THREE.DirectionalLight(0xffdfaf,2.25);
  sun.position.set(-20,28,-24);
  scene.add(sun);
  const horseRim=new THREE.PointLight(0xffc987,9,24,2.2);scene.add(horseRim);
  let regionRow=0,regionCol=0;
  let district=new THREE.Group();scene.add(district);
  let buildings = buildCity(district);
  const pedestrians=[];
  for(let i=0;i<32;i++){
    const person=new THREE.Group();
    const jacket=paint(carPaint[i%carPaint.length]),skin=paint([0xe3b38b,0xc88968,0x93684f,0xf0c5a1][i%4]),hair=paint([0x3c2924,0x5b3829,0x252b33,0x9a6840][i%4]);
    person.add(box(jacket,0,.78,0,.43,.66,.29,round));
    const head=new THREE.Mesh(new THREE.SphereGeometry(.19,20,14),skin);head.position.y=1.24;person.add(head);
    const cap=new THREE.Mesh(new THREE.SphereGeometry(.195,16,10,0,Math.PI*2,0,Math.PI*.52),hair);cap.position.set(0,1.31,-.02);person.add(cap);
    const arms=[],legs=[];
    for(const side of [-1,1]){
      const arm=box(jacket,side*.265,.78,.015,.115,.39,.14,round);person.add(arm);arms.push(arm);
      const hand=new THREE.Mesh(new THREE.SphereGeometry(.075,12,10),skin);hand.position.set(side*.27,.54,.035);person.add(hand);
      const leg=box(paint(0x38435a),side*.11,.31,0,.13,.43,.15,round);person.add(leg);legs.push(leg);
      person.add(box(dark,side*.11,.08,.045,.15,.13,.25,round));
    }
    person.add(box(paint(0xb77b4a),0,.87,-.19,.25,.3,.1,round));
    scene.add(person);pedestrians.push({person,legs,arms,phase:i*1.71,homeX:NaN,homeZ:NaN});
  }
  let signals = makeSignals(district);
  const horse = buildHorse(mulberry32(774));
  scene.add(horse.group);
  const passenger=new THREE.Group(), coat=paint(0xdb7051), hat=paint(0x714648);
  const head=new THREE.SphereGeometry(.20,12,8);
  passenger.position.set(0,1.56,-.52);
  passenger.add(box(coat,0,.26,0,.48,.60,.39,round),box(warm,0,.71,0,1,1,1,head),
    box(hat,0,.88,0,.50,.085,.45,round),box(hat,0,.97,0,.33,.15,.31,round));
  for(const x of [-.25,.25])passenger.add(box(dark,x,-.18,.08,.105,.48,.14,round));
  horse.group.add(passenger);
  let currentPassenger=-1;
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=shadowCanvas.height=128;
  const shadowContext=shadowCanvas.getContext('2d'),shadowGradient=shadowContext.createRadialGradient(64,64,5,64,64,62);
  shadowGradient.addColorStop(0,'rgba(39,31,42,.35)');shadowGradient.addColorStop(.52,'rgba(39,31,42,.17)');shadowGradient.addColorStop(1,'rgba(39,31,42,0)');
  shadowContext.fillStyle=shadowGradient;shadowContext.fillRect(0,0,128,128);
  const shadowTexture=new THREE.CanvasTexture(shadowCanvas);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.2,5.2),new THREE.MeshBasicMaterial({map:shadowTexture,transparent:true,opacity:.94,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;scene.add(shadow);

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
  const marker = new THREE.Mesh(new THREE.OctahedronGeometry(.67),new THREE.MeshBasicMaterial({color:0xffd485,depthTest:false,depthWrite:false,fog:false}));
  marker.renderOrder=10;compass.add(marker); scene.add(compass);
  const holeGroup=new THREE.Group();
  const crater=new THREE.Mesh(new THREE.CircleGeometry(1.05,48),new THREE.MeshStandardMaterial({color:0x22252a,roughness:.98}));
  crater.rotation.x=-Math.PI/2;crater.scale.set(1.18,1.58,1);holeGroup.add(crater);
  const holeRim=new THREE.Mesh(new THREE.TorusGeometry(1.05,.105,10,48),new THREE.MeshStandardMaterial({color:0xb96c47,roughness:.72,emissive:0x381609}));
  holeRim.rotation.x=Math.PI/2;holeRim.scale.set(1.18,1.58,1);holeRim.position.y=.045;holeGroup.add(holeRim);scene.add(holeGroup);holeGroup.visible=false;
  const pickupMaterials={
    copper:new THREE.MeshStandardMaterial({color:0xb66b42,metalness:.64,roughness:.32,emissive:0x241006}),
    silver:new THREE.MeshStandardMaterial({color:0xc9d2d0,metalness:.82,roughness:.24}),
    gold:new THREE.MeshStandardMaterial({color:0xf0bc53,metalness:.78,roughness:.24,emissive:0x392102}),
    wood:new THREE.MeshStandardMaterial({color:0x865036,roughness:.72}),
    rocket:new THREE.MeshStandardMaterial({color:0xe75d43,metalness:.34,roughness:.32,emissive:0x41120b}),
  };
  const barrelProfile=[new THREE.Vector2(.27,0),new THREE.Vector2(.38,.08),new THREE.Vector2(.43,.34),new THREE.Vector2(.40,.69),new THREE.Vector2(.30,.78),new THREE.Vector2(.04,.78)];
  const barrelGeometry=new THREE.LatheGeometry(barrelProfile,24);
  const pickups=Array.from({length:32},()=>{
    const root=new THREE.Group(),barrel=new THREE.Mesh(barrelGeometry,pickupMaterials.wood);
    root.add(barrel);
    for(const y of [.15,.59]){const band=new THREE.Mesh(new THREE.TorusGeometry(.4,.035,7,24),pickupMaterials.copper);band.rotation.x=Math.PI/2;band.position.y=y;root.add(band);}
    const lid=new THREE.Mesh(new THREE.CylinderGeometry(.31,.31,.06,24),pickupMaterials.wood);lid.position.y=.79;root.add(lid);
    const icon=new THREE.Mesh(new THREE.OctahedronGeometry(.21,1),new THREE.MeshBasicMaterial({color:0x8fe6ed}));icon.position.y=1.13;root.add(icon);
    scene.add(root);root.visible=false;return {root,barrel,bands:root.children.slice(1,3),icon};
  });
  const rocketModel=new THREE.Group();
  const rocketBody=new THREE.Mesh(new THREE.CapsuleGeometry(.18,.56,4,12),pickupMaterials.rocket);rocketModel.add(rocketBody);
  const rocketTip=new THREE.Mesh(new THREE.ConeGeometry(.19,.35,18),pickupMaterials.gold);rocketTip.position.y=.48;rocketModel.add(rocketTip);
  const rocketFin=new THREE.Mesh(new RoundedBoxGeometry(.08,.27,.25,2,.035),pickupMaterials.copper);
  for(const angle of [0,Math.PI/2,Math.PI,Math.PI*1.5]){const fin=rocketFin.clone();fin.position.set(Math.sin(angle)*.19,-.24,Math.cos(angle)*.19);fin.rotation.y=angle;rocketModel.add(fin);}
  scene.add(rocketModel);rocketModel.visible=false;
  const carPoseMatrix=new THREE.Object3D(),carTint=new THREE.Color();
  const neighborhoodFrustum=new THREE.Frustum(),viewProjection=new THREE.Matrix4(),instanceBounds=new THREE.Sphere();
  let culledX=Infinity,culledZ=Infinity,culledAspect=0, culledHeading=0, culledFirstPerson=false;
  const carLocations=[];
  const trafficBatches=[1,0,3].map(kind=>{
    const template=vehicle(kind,0),parts=new Map();template.updateMatrixWorld(true);
    template.traverse(object=>{
      if(!object.isMesh)return;
      if(!parts.has(object.material))parts.set(object.material,[]);
      const geometry=object.geometry.index?object.geometry.toNonIndexed():object.geometry.clone();
      parts.get(object.material).push(geometry.applyMatrix4(object.matrixWorld));
    });
    const meshes=[];
    for(const [material,geometries] of parts){
      const geometry=mergeGeometries(geometries);geometries.forEach(item=>item.dispose());
      const tinted=material===template.userData.body,finish=tinted?material.clone():material;
      if(tinted)finish.color.setHex(0xffffff);
      const mesh=new THREE.InstancedMesh(geometry,finish,512);mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);meshes.push({mesh,tinted});
    }
    return {meshes,count:0};
  });
  let pinned=false, lastState, elapsed=0, lastX=0,lastZ=0,speed=0, cameraDistance=0, cameraBack=0;
  let smoothFrame=1/60,qualityElapsed=0;
  const resize = new ResizeObserver(()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (w&&h) {renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  });
  resize.observe(canvas);

  let deliveryKey=null, request=0;
  const wallAds=[];
  function clearWallAds(){
    for(const mesh of wallAds.splice(0)){
      scene.remove(mesh);
      mesh.geometry.dispose();mesh.material.map.dispose();mesh.material.dispose();
    }
  }
  async function placeWallAds(state,ticket){
    const rows=await activeCampaigns();
    if(ticket!==request||!rows.length)return;
    const count=1+Math.floor(Math.random()*Math.min(5,rows.length));
    const picks=drawCampaigns(rows,count);
    const images=await Promise.all(picks.map(campaignImage));
    if(ticket!==request)return;
    const facades=buildings.slice().sort((a,b)=>
      Math.hypot((a.min.x+a.max.x)/2-state.x,(a.min.z+a.max.z)/2-state.z)-
      Math.hypot((b.min.x+b.max.x)/2-state.x,(b.min.z+b.max.z)/2-state.z));
    picks.forEach((row,index)=>{
      const building=facades[index],image=images[index];
      if(!building||!image)return;
      const map=new THREE.Texture(image);map.colorSpace=THREE.SRGBColorSpace;map.needsUpdate=true;
      const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2.15,2.15*image.height/image.width),new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide}));
      const center=building.getCenter(new THREE.Vector3());
      mesh.position.set(center.x,Math.min(3.2,building.max.y-.8),building.max.z+.06);
      mesh.userData.ends=row.ends;
      wallAds.push(mesh);scene.add(mesh);
    });
  }

  return {
    draw(state,dt,preview=false,firstPerson=false,running=false,runId=0){
      const key=running&&!state.done ? runId+':'+state.deliveries : null;
      if(key!==deliveryKey){
        deliveryKey=key;request++;clearWallAds();
        if(key!==null)void placeWallAds(state,request);
      }
      for(let index=wallAds.length-1;index>=0;index--){
        const mesh=wallAds[index];
        if(mesh.userData.ends&&mesh.userData.ends*1000<=Date.now()){
          scene.remove(mesh);mesh.geometry.dispose();mesh.material.map.dispose();mesh.material.dispose();
          wallAds.splice(index,1);
        }
      }
      elapsed+=dt;
      if(state.mode!=='single'&&(Math.abs(state.x-(regionCol+7)*CELL)>5*CELL||Math.abs(state.z-(regionRow+7)*CELL)>5*CELL)){
        regionCol=Math.floor(state.x/CELL)-7;regionRow=Math.floor(state.z/CELL)-7;
        scene.remove(district);
        const geometries=new Set(),materials=new Set();
        district.traverse(object=>{
          if(!object.isMesh)return;
          if(![unit,round,wheel].includes(object.geometry))geometries.add(object.geometry);
          for(const material of Array.isArray(object.material)?object.material:[object.material])if(![dark,warm,steel,pane,headlamp,brake,pulseMat].includes(material))materials.add(material);
        });
        geometries.forEach(geometry=>geometry.dispose());materials.forEach(material=>{material.map?.dispose();material.dispose();});
        district=new THREE.Group();culledX=Infinity;scene.add(district);buildings=buildCity(district,regionRow,regionCol);signals=makeSignals(district,regionRow,regionCol);
      }
      pedestrians.forEach((walker,i)=>{
        const {person,legs,arms,phase}=walker;
        const groups=state.walkers||[];
        let left=i, crossing=null;
        for(const group of groups){
          const count=Math.max(1,group.count||1);
          if(left<count){crossing={group,member:left,count};break;}
          left-=count;
        }
        let px,pz,direction=1,walkPhase=elapsed*.24+phase;
        if(crossing){
          const {group,member,count}=crossing;
          px=group.x;pz=group.z+(member-(count-1)/2)*.68;direction=group.direction;walkPhase=group.phase+member*1.6+elapsed*2.7;
          person.visible=Math.hypot(px-state.x,pz-state.z)<95;
        }else{
        if(!Number.isFinite(walker.homeX)||Math.hypot(walker.homeX-state.x,walker.homeZ-state.z)>100){
          walker.homeX=(Math.floor(state.x/CELL)+(i%8)-4)*CELL+4.85;
          walker.homeZ=(Math.floor(state.z/CELL)+Math.floor(i/8)-2)*CELL+7.5;
        }
          px=walker.homeX;pz=walker.homeZ+Math.sin(walkPhase)*2.1;
          direction=Math.cos(walkPhase)>0?1:-1;person.visible=Math.hypot(px-state.x,pz-state.z)<95;
        }
        const gait=Math.sin(walkPhase*2.8);
        person.position.set(px,.025+Math.abs(gait)*.025,pz);
        person.rotation.y=direction>0?Math.PI/2:-Math.PI/2;
        legs.forEach((leg,j)=>leg.rotation.x=gait*(j===0?1:-1)*.52);
        arms.forEach((arm,j)=>arm.rotation.x=gait*(j===0?-1:1)*.35);
      });
      if(!preview&&dt>0&&dt<.09){
        smoothFrame+=(dt-smoothFrame)*(1-Math.exp(-1.6*dt));
        qualityElapsed+=dt;
        if(qualityElapsed>=2){
          qualityElapsed=0;
          const minRatio=Math.min(displayRatio,.85);
          const next=smoothFrame>.026?Math.max(minRatio,pixelRatio-.12):
            smoothFrame<.018?Math.min(displayRatio,pixelRatio+.06):pixelRatio;
          if(next!==pixelRatio){pixelRatio=next;renderer.setPixelRatio(pixelRatio);}
        }
      }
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
      stride=(stride+dt*speed*1.65)%(2*Math.PI);
      animateHorse(horse,stride,speed,elapsed);
      passenger.visible=state.handoff<=0;
      passenger.position.y=1.56+Math.sin(stride*2)*.048*Math.min(1,speed/4);
      if(currentPassenger!==state.passenger){
        currentPassenger=state.passenger;
        coat.color.setHex(carPaint[currentPassenger%carPaint.length]);
        hat.color.setHex(carPaint[(currentPassenger+4)%carPaint.length]);
      }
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
      compass.position.set(state.dx,.18,state.dz);
      compass.visible=true;
      rings.scale.setScalar(1+Math.sin(elapsed*2.6)*.07);
      marker.position.y=3.6+Math.sin(elapsed*3.1)*.36;
      marker.rotation.y=elapsed*.9;

      let i=0;
      trafficBatches.forEach(batch=>batch.count=0);
      for(const lane of state.lanes)for(const car of lane.cars){
        const pose=carPose(lane,car),index=i++;
        if(Math.abs(pose.x-state.x)>=59||Math.abs(pose.z-state.z)>=59)continue;
        const previous=carLocations[index]??{x:pose.x,z:pose.z};
        const ease=isNew||Math.hypot(previous.x-pose.x,previous.z-pose.z)>4?1:1-Math.exp(-24*dt);
        previous.x+=(pose.x-previous.x)*ease;previous.z+=(pose.z-previous.z)*ease;carLocations[index]=previous;
        carPoseMatrix.position.set(previous.x,0,previous.z);carPoseMatrix.rotation.set(0,pose.heading,0);carPoseMatrix.updateMatrix();
        const batch=trafficBatches[index%11===3?2:index%7===0?1:0];
        if(batch.count>=512)continue;
        carTint.setHex(carPaint[car.hue]);
        for(const {mesh,tinted} of batch.meshes){mesh.setMatrixAt(batch.count,carPoseMatrix.matrix);if(tinted)mesh.setColorAt(batch.count,carTint);}
        batch.count++;
      }
      for(const batch of trafficBatches)for(const {mesh} of batch.meshes){mesh.count=batch.count;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}
      for(const {row,col,lights} of signals) if(Math.abs(row*CELL-state.z)<64&&Math.abs(col*CELL-state.x)<64) for(const {axis,bulb} of lights){
        bulb.color.set(lightOpen(row,col,axis,state.tick)?0x8ee5ae:0xf87b6b);
      }
      holeGroup.visible=Boolean(state.hole&&!state.holeUsed);
      if(holeGroup.visible)holeGroup.position.set(state.hole.x,.06,state.hole.z);
      const accents={copper:0xc88151,silver:0xe1e7e5,gold:0xffd16e,wood:0x9a6a47};
      const visibleSupplies=(state.supplies||[]).filter(item=>Math.hypot(item.x-state.x,item.z-state.z)<78).slice(0,pickups.length);
      visibleSupplies.forEach((item,index)=>{
        const pickup=pickups[index],accent=accents[item.type]||0x8fe6ed;
        pickup.root.visible=true;pickup.root.position.set(item.x,.035+Math.sin(elapsed*2.3+index)*.055,item.z);
        pickup.root.rotation.y=Math.sin(index*3.1)*.18;
        pickup.barrel.material=item.type==='rocket'?pickupMaterials.rocket:pickupMaterials[item.type]||pickupMaterials.wood;
        pickup.bands.forEach(band=>band.material=pickupMaterials[item.type==='wood'?'copper':item.type]||pickupMaterials.copper);
        pickup.icon.material.color.setHex(accent);pickup.icon.rotation.y=elapsed*1.4+index;
        pickup.icon.rotation.x=.2+Math.sin(elapsed*1.8+index)*.16;
      });
      for(let index=visibleSupplies.length;index<pickups.length;index++)pickups[index].root.visible=false;
      rocketModel.visible=(state.rocketDistance||0)>0;
      if(rocketModel.visible){
        const forward=new THREE.Vector3(Math.sin(state.rocketHeading||0),0,Math.cos(state.rocketHeading||0));
        rocketModel.position.set(state.x,state.h+2.55,state.z);
        rocketModel.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),forward);
      }
      const portrait=canvas.clientWidth<620;
      const rise=portrait?7.2:5.35, back=portrait?8.6:9.8;
      const follow=1-Math.exp(-10*dt);
      if(!pinned||isNew){
        followOrigin.set(state.x,1.9,state.z);target.copy(followOrigin);
        cameraDistance=Math.hypot(rise,back);cameraBack=back;
        pinned=true;
      }
      followOrigin.x+=(state.x-followOrigin.x)*follow;
      followOrigin.y+=(1.9+state.h*.55-followOrigin.y)*follow;
      followOrigin.z+=(state.z-followOrigin.z)*follow;
      const sideways=preview?4.8:2.4;
      let available=back;
      function clearDistance(offset){
        aim.set(sideways,rise,offset);
        let clear=aim.length();
        viewRay.set(followOrigin,aim.normalize());
        for(const building of buildings){
          if(Math.abs(building.min.x-state.x)<26&&Math.abs(building.min.z-state.z)<32&&viewRay.intersectBox(building,hit))clear=Math.min(clear,Math.max(1.6,hit.distanceTo(followOrigin)-.72));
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
      horse.rider.visible=!firstPerson;
      if(firstPerson){
        const heading=horse.group.rotation.y;
        const forwardX=Math.sin(heading),forwardZ=Math.cos(heading);
        const sway=Math.sin(stride*2)*Math.min(.045,speed*.0035);
        camera.position.set(position.x+forwardX*2.28+Math.cos(heading)*sway,2.38+position.y*.35+sway,position.z+forwardZ*2.28-forwardX*sway);
        target.set(camera.position.x+forwardX*24,camera.position.y-1.12,camera.position.z+forwardZ*24);
      }
      sky.position.copy(camera.position);
      horseRim.position.set(position.x-3.5,position.y+3.1,position.z-4.1);
      camera.lookAt(target);
      if(Math.hypot(state.x-culledX,state.z-culledZ)>4||culledAspect!==camera.aspect
        ||culledFirstPerson!==firstPerson||firstPerson&&Math.abs(horse.group.rotation.y-culledHeading)>.13){
        culledFirstPerson=firstPerson;culledHeading=horse.group.rotation.y;
        culledX=state.x;culledZ=state.z;culledAspect=camera.aspect;
        camera.updateMatrixWorld();viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);neighborhoodFrustum.setFromProjectionMatrix(viewProjection);
        district.traverse(object=>{
          const shapes=object.userData.staticShapes,matrices=object.userData.staticMatrices;
          if(!shapes)return;
          let visible=0;
          shapes.forEach(([x,y,z,w,h,d],i)=>{
            const distance=Math.hypot(x-state.x,z-state.z),radius=Math.hypot(w,h,d)/2;
            const detail=object.geometry.type==='ExtrudeGeometry'||h<1.6;
            if(distance>(detail?52:85)+radius)return;
            instanceBounds.center.set(x,y,z);instanceBounds.radius=radius;
            if(!neighborhoodFrustum.intersectsSphere(instanceBounds))return;
            object.instanceMatrix.array.set(matrices.subarray(i*16,i*16+16),visible*16);visible++;
          });
          object.count=visible;object.instanceMatrix.needsUpdate=true;
        });
      }

      renderer.render(scene,camera);
    },
  };
}
