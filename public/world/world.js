import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { HEADQUARTERS_MAP } from './maps/headquarters.js';
import { renderAvatar } from '/avatarRenderer.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  CSS2DRenderer,
  CSS2DObject
} from 'three/addons/renderers/CSS2DRenderer.js';

const canvasHost = document.getElementById('world-canvas');
const socket = window.mainSocket;
const loading = document.getElementById('loading-screen');
const errorScreen = document.getElementById('error-screen');
const connectionLabel = document.getElementById('connection-label');
const worldStatus = document.getElementById('world-status-text');
const roomName = document.getElementById('room-name');
const peopleCount = document.getElementById('people-count');
const peopleList = document.getElementById('people-list');
const toast = document.getElementById('world-toast');

if (!socket) {
  showError('The shared site connection is not available. Please sign in again, then reload.');
  throw new Error('MainRoadmap shared Socket.IO connection is missing.');
}

const scene = new THREE.Scene();
scene.background = new THREE.Color('#d7dfd5');
scene.fog = new THREE.Fog('#d7dfd5', 30, 75);

const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 150);
camera.position.set(13, 13, 18);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
canvasHost.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(innerWidth, innerHeight);
labelRenderer.domElement.style.position = 'absolute';
labelRenderer.domElement.style.inset = '0';
labelRenderer.domElement.style.pointerEvents = 'none';
canvasHost.appendChild(labelRenderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 7;
controls.maxDistance = 27;
controls.maxPolarAngle = Math.PI * 0.47;
controls.target.set(0, 0, 0);

scene.add(new THREE.HemisphereLight('#f5fff6', '#68776d', 2.0));
const sun = new THREE.DirectionalLight('#fff4df', 3.1);
sun.position.set(-12, 24, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
scene.add(sun);

const mat = (color, roughness = 0.78, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });
const materials = {
  floor: mat('#d4d9d0'), wall: mat('#e8ece5'), dark: mat('#28352f'),
  wood: mat('#8b7258'), desk: mat('#b8a58d'), metal: mat('#53635b', .35, .55),
  glass: new THREE.MeshStandardMaterial({ color:'#b6cfc4', roughness:.2, metalness:.1, transparent:true, opacity:.48 }),
  green: mat('#62846d'), sofa: mat('#687c70'), rug: mat('#b8c5b7')
};

function box(w,h,d,material,x,y,z,cast=true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), material);
  mesh.position.set(x,y,z); mesh.castShadow = cast; mesh.receiveShadow = true;
  scene.add(mesh); return mesh;
}
function addTextPanel(text, x, z, width=3) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#26362d'; ctx.fillRect(0,0,512,128);
  ctx.fillStyle = '#d7eedc'; ctx.font = '600 38px sans-serif'; ctx.fillText(text.toUpperCase(), 28, 79);
  const texture = new THREE.CanvasTexture(c);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, .8), new THREE.MeshBasicMaterial({ map:texture }));
  panel.position.set(x,2.4,z); scene.add(panel);
}

function buildWorld() {
  // Ground plane and room floors
  box(46,.3,36,materials.floor,0,-.2,0,false);
  for (const room of HEADQUARTERS_MAP.rooms) {
    const b = room.bounds;
    const w = b.maxX - b.minX;
    const d = b.maxZ - b.minZ;
    const floorMat = new THREE.MeshStandardMaterial({ color: room.color || '#d4d9d0', roughness:.9 });
    box(w,.035,d,floorMat,(b.minX+b.maxX)/2,-.015,(b.minZ+b.maxZ)/2,false);
  }

  // The actual wall geometry is data-driven by headquarters.js.
  for (const wall of HEADQUARTERS_MAP.walls) {
    box(wall.w,wall.h,wall.d,materials.wall,wall.x,wall.h/2,wall.z);
  }

  const addPlant = (x,z) => {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(.35,.28,.55,12),materials.wood);
    pot.position.set(x,.28,z); scene.add(pot);
    const leaves = new THREE.Mesh(new THREE.SphereGeometry(.7,12,10),materials.green);
    leaves.scale.set(.8,1.2,.8); leaves.position.set(x,1.05,z); leaves.castShadow=true; scene.add(leaves);
  };

  // Furniture placement also comes from the map definition.
  for (const item of HEADQUARTERS_MAP.furniture) {
    const { type, x, z, rotation = 0 } = item;
    const group = new THREE.Group();
    group.position.set(x,0,z);
    group.rotation.y = rotation;
    scene.add(group);

    const add = (w,h,d,material,px,py,pz) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
      mesh.position.set(px,py,pz); mesh.castShadow=true; mesh.receiveShadow=true; group.add(mesh);
    };

    if (type === 'desk') {
      add(2.5,.18,1.25,materials.desk,0,.9,0);
      for (const dx of [-1,1]) for (const dz of [-.45,.45]) add(.08,.9,.08,materials.metal,dx,.43,dz);
      add(.9,.06,.55,materials.dark,0,.99,-.1);
      add(.82,.04,.48,materials.green,0,1.05,-.1);
    } else if (type === 'meeting-table') {
      add(5,.18,2.2,materials.wood,0,.9,0);
      for (const [cx,cz] of [[-3,0],[3,0],[0,-1.7],[-1.8,1.7],[1.8,1.7]]) {
        add(.8,.12,.8,materials.dark,cx,.52,cz);
        add(.12,.75,.12,materials.metal,cx,.28,cz);
      }
    } else if (type === 'sofa') {
      add(3,.65,1.2,materials.sofa,0,.48,0);
      add(3,.9,.22,materials.sofa,0,.8,-.52);
      add(.2,.35,1.2,materials.wood,-1.3,.18,0);
      add(.2,.35,1.2,materials.wood,1.3,.18,0);
    } else if (type === 'coffee-table') {
      add(2.8,.18,1.3,materials.wood,0,.55,0);
    } else if (type === 'plant') {
      scene.remove(group);
      addPlant(x,z);
    }
  }

  // Ceiling lighting is intentionally independent from the map's room layout.
  for (const [x,z] of [[-14,-7],[0,-7],[14,-7],[-2,8],[2,8]]) {
    const light = new THREE.PointLight('#fff1d8',22,12);
    light.position.set(x,3.2,z); scene.add(light);
    box(2.2,.08,.65,mat('#fff8e9',.3),x,3.55,z,false);
  }

  // Section labels and window accents
  addTextPanel('Open Studio',-14,-12,3.2);
  addTextPanel('Meeting Room',0,-11.8,3.5);
  addTextPanel('Lounge',14,-11.8,2.2);
  addTextPanel('The Commons',0,13,3.5);
  for (const x of [-16,-11,-6,6,11,16]) box(1.7,1.45,.08,materials.glass,x,2.1,-16.78,false);
  box(60,.1,48,mat('#b9c9b8'),0,-.42,0,false);
}

buildWorld();

const localId = socket.id;
const playerObjects = new Map();
const keys = new Set();
const clock = new THREE.Clock();
let localPlayer = null;
let lastSent = 0;
let lastRoom = '';
let joined = false;
const moveSpeed = 4.1;

function makeAvatarLabel(user) {
  const root = document.createElement('div');
  root.className = 'player-label';
  const avatar = document.createElement('div');
  avatar.className = 'label-avatar';
  avatar.dataset.avatar = '';
  root.appendChild(avatar);
  const name = document.createElement('span');
  name.className = 'label-name';
  name.textContent = user.user_name || 'User';
  root.appendChild(name);
  const status = document.createElement('span');
  status.className = 'label-status';
  root.appendChild(status);
  if (window.AvatarRenderer?.render) {
    renderAvatar(avatar, user, { size: 29 });
  } else {
    avatar.style.background = '#78917e';
  }
  return new CSS2DObject(root);
}

function createPlayer(user, isLocal=false) {
  const group = new THREE.Group();
  const color = isLocal ? '#7ea98a' : '#829b8b';
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.34,.72,5,10),mat(color,.55));
  body.position.y = .76; body.castShadow = true; group.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.3,20,16),mat('#d6bca5',.7));
  head.position.y = 1.55; head.castShadow = true; group.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(.305,20,12,0,Math.PI*2,0,Math.PI*.52),mat('#3c4038'));
  hair.position.y = 1.64; group.add(hair);
  const label = makeAvatarLabel(user);
  label.position.set(0,2.35,0); group.add(label);
  scene.add(group);
  return { group, user, label, target: new THREE.Vector3(user.x||0,0,user.z||0), isLocal };
}

function applyPlayerState(player, data) {
  player.user = data;
  player.target.set(data.x,0,data.z);
  player.group.rotation.y = -Number(data.rotation || 0);
  const name = player.label.element.querySelector('.label-name');
  if (name) name.textContent = data.user_name || 'User';
  const avatar = player.label.element.querySelector('.label-avatar');
  if (avatar && window.AvatarRenderer?.render) {
    window.AvatarRenderer.render(avatar, data, { size:29 });
  }
}

function addRemote(data) {
  if (!data || data.socketId === socket.id) return;
  let player = playerObjects.get(data.socketId);
  if (!player) {
    player = createPlayer(data,false);
    playerObjects.set(data.socketId,player);
  }
  applyPlayerState(player,data);
  renderPeople();
}
function removeRemote(socketId) {
  const player = playerObjects.get(socketId);
  if (!player) return;
  scene.remove(player.group);
  player.label.element.remove();
  playerObjects.delete(socketId);
  renderPeople();
}
function renderPeople() {
  const people = [...playerObjects.values()];
  peopleCount.textContent = String(people.length + 1);
  if (!people.length) {
    peopleList.innerHTML = '<div class="people-empty">It is quiet here. Invite someone in.</div>';
    return;
  }
  peopleList.innerHTML = '';
  for (const player of people) {
    const row = document.createElement('div');
    row.className = 'person-row';
    const avatar = document.createElement('div');
    avatar.className = 'person-avatar';
    if (window.AvatarRenderer?.render) window.AvatarRenderer.render(avatar,player.user,{size:30});
    const info = document.createElement('div');
    info.style.minWidth = '0';
    const name = document.createElement('div');
    name.className = 'person-name'; name.textContent = player.user.user_name;
    const room = document.createElement('div');
    room.className = 'person-room'; room.textContent = player.user.roomName || 'The Commons';
    info.append(name,room); row.append(avatar,info); peopleList.append(row);
  }
}

function roomFor(x,z) {
  return HEADQUARTERS_MAP.rooms.find(r =>
    x>=r.bounds.minX && x<=r.bounds.maxX && z>=r.bounds.minZ && z<=r.bounds.maxZ
  ) || HEADQUARTERS_MAP.rooms[0];
}

function onKeyDown(e) {
  const key = e.key.toLowerCase();
  if (['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift'].includes(key)) {
    keys.add(key); e.preventDefault();
  }
}
function onKeyUp(e) { keys.delete(e.key.toLowerCase()); }
addEventListener('keydown',onKeyDown);
addEventListener('keyup',onKeyUp);
addEventListener('blur',()=>keys.clear());

function isBlocked(x,z) {
  const radius = .43;
  return HEADQUARTERS_MAP.walls.some(wall => {
    const halfW = wall.w/2 + radius;
    const halfD = wall.d/2 + radius;
    return Math.abs(x-wall.x) < halfW && Math.abs(z-wall.z) < halfD;
  });
}

function moveLocal(dt) {
  if (!localPlayer) return;
  const forward = (keys.has('w')||keys.has('arrowup')?1:0) - (keys.has('s')||keys.has('arrowdown')?1:0);
  const side = (keys.has('d')||keys.has('arrowright')?1:0) - (keys.has('a')||keys.has('arrowleft')?1:0);
  if (!forward && !side) return;
  const direction = new THREE.Vector3(side,0,-forward).normalize();
  const speed = moveSpeed * (keys.has('shift')?1.65:1);
  const angle = camera.rotation.y;
  // Movement is camera-relative but keeps the controls intuitive from the default view.
  direction.applyAxisAngle(new THREE.Vector3(0,1,0), controls.getAzimuthalAngle());
  const currentX = localPlayer.group.position.x;
  const currentZ = localPlayer.group.position.z;
  const candidateX = THREE.MathUtils.clamp(currentX + direction.x*speed*dt,-20.5,20.5);
  const candidateZ = THREE.MathUtils.clamp(currentZ + direction.z*speed*dt,-15.5,15.5);
  const nextX = isBlocked(candidateX,currentZ) ? currentX : candidateX;
  const nextZ = isBlocked(nextX,candidateZ) ? currentZ : candidateZ;
  localPlayer.group.position.x = nextX;
  localPlayer.group.position.z = nextZ;
  localPlayer.group.rotation.y = Math.atan2(direction.x,direction.z);
  const room = roomFor(nextX,nextZ);
  if (room.id !== lastRoom) {
    lastRoom = room.id; roomName.textContent = room.name;
    worldStatus.textContent = `Exploring ${room.name}`;
    localPlayer.user.roomName = room.name;
  }
  const now = performance.now();
  if (now-lastSent>70) {
    lastSent=now;
    socket.emit('world:move',{x:nextX,z:nextZ,rotation:localPlayer.group.rotation.y});
  }
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(),.05);
  moveLocal(dt);
  for (const player of playerObjects.values()) {
    player.group.position.lerp(player.target, player.isLocal?1:Math.min(1,dt*12));
  }
  if (localPlayer) {
    const p = localPlayer.group.position;
    const target = new THREE.Vector3(p.x,0,p.z);
    controls.target.lerp(target,.08);
  }
  controls.update();
  renderer.render(scene,camera);
  labelRenderer.render(scene,camera);
}
animate();

socket.on('connect', () => {
  connectionLabel.textContent = 'CONNECTED TO THE COMMONS';
  connectionLabel.style.color = '#c9f0d0';
  if (!joined) {
    joined = true;
    const spawn = HEADQUARTERS_MAP.spawn;
    if (!localPlayer) {
      localPlayer = createPlayer({
        user_name:'You',x:spawn.x,z:spawn.z,roomName:'The Commons',
        avatar_type:'builtin',avatar_data:{}
      },true);
      localPlayer.group.position.set(spawn.x,0,spawn.z);
    }
    socket.emit('world:join',{position:{
      x:localPlayer.group.position.x,
      z:localPlayer.group.position.z,
      rotation:localPlayer.group.rotation.y
    }});
    roomName.textContent = roomFor(localPlayer.group.position.x,localPlayer.group.position.z).name;
    renderPeople();
  }
});
socket.on('disconnect', () => {
  joined = false;
  connectionLabel.textContent = 'RECONNECTING…';
  connectionLabel.style.color = '#f2c99b';
  worldStatus.textContent = 'Connection interrupted';
  for (const id of [...playerObjects.keys()]) removeRemote(id);
});
socket.on('connect_error', err => showError(err.message || 'Socket authentication failed.'));
socket.on('world:self', data => {
  if (!localPlayer) return;
  localPlayer.user = data;
  const labelName = localPlayer.label.element.querySelector('.label-name');
  if (labelName) labelName.textContent = data.user_name || 'You';
  const avatar = localPlayer.label.element.querySelector('.label-avatar');
  if (avatar && window.AvatarRenderer?.render) {
    window.AvatarRenderer.render(avatar, data, { size:29 });
  }
});
socket.on('world:state', data => {
  (data.players||[]).forEach(addRemote);
  hideLoading();
});
socket.on('world:user-joined', data => {
  addRemote(data); showToast(`${data.user_name} joined the space`);
});
socket.on('world:user-moved', addRemote);
socket.on('world:user-left', data => removeRemote(data.socketId));
socket.on('world:error', data => showError(data.message || 'World error'));

if (socket.connected) {
  connectionLabel.textContent = 'CONNECTED TO THE COMMONS';
  const spawn = HEADQUARTERS_MAP.spawn;
  localPlayer = createPlayer({user_name:'You',...spawn,roomName:'The Commons'},true);
  localPlayer.group.position.set(spawn.x,0,spawn.z);
  socket.emit('world:join',{position:spawn});
  joined = true;
}
setTimeout(()=>{ if (!joined) showError('No authenticated realtime connection. Please sign in again and reload.'); },7000);
addEventListener('pagehide',()=>{ if (socket.connected) socket.emit('world:leave'); });

function hideLoading() { loading.classList.add('done'); setTimeout(()=>loading.remove(),550); }
function showError(message) {
  errorScreen.classList.remove('hidden');
  document.getElementById('error-message').textContent = message;
  loading.classList.add('done');
}
function showToast(message) {
  toast.textContent = message; toast.classList.add('show');
  setTimeout(()=>toast.classList.remove('show'),2200);
}
addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight); labelRenderer.setSize(innerWidth,innerHeight);
});
