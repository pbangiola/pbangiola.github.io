import * as THREE from './node_modules/three/src/Three.js';
import { OrbitControls } from './node_modules/three/examples/jsm/controls/OrbitControls.js';
import { zip } from './node_modules/three/examples/jsm/libs/fflate.module.js';
import regions from './regions.json';

const $ = id => document.getElementById(id);
const colors = {
  'Frontal lobe':'#ec9b75','Parietal lobe':'#e2bf6f','Temporal lobe':'#69baae',
  'Occipital lobe':'#9d96e3','Insula & fissure':'#68a3db','Limbic cortex':'#d487ab',
  'White matter':'#eee7cf','Basal ganglia':'#e48b73','Thalamus':'#bc97e2',
  'Amygdala':'#eea3bf','Hippocampus':'#67cbbb','Cerebellar lobules':'#bd8468',
  'Cerebellar nuclei':'#ffc783','Brainstem':'#7cc3a4'
};
const cortex = new Set(Object.keys(colors).slice(0,6));
const layers = [
  ['Cortex', [...cortex]],
  ['White matter', ['White matter']],
  ['Deep structures', ['Basal ganglia','Thalamus','Hippocampus','Amygdala']],
  ['Cerebellum', ['Cerebellar lobules','Cerebellar nuclei']],
  ['Brainstem', ['Brainstem']]
];
const disabled = new Set(), lifted = new Set();
let isolate = null, selected = null, focusGroup = null, amount = 0;
let renderer;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38,1,.3,1500);
const target = new THREE.Vector3(0, 4, 23);
const vector = ([x,y,z]) => new THREE.Vector3(x,z,-y);
const meshes = [];
const groupCenters = new Map();
const activeColor = new THREE.Color('#fff4cc');
const white = new THREE.Color('#e7efff');
const groupKey = r => r.group + '|' + r.side;
const groups = [...new Set(regions.map(r=>r.group))].sort((a,b)=>Object.keys(colors).indexOf(a)-Object.keys(colors).indexOf(b));
const direct = (index, fine) => {
  const r = regions[index];
  const center = vector(r.center);
  const origin = fine ? groupCenters.get(groupKey(r)) : target;
  const direction = center.clone().sub(origin);
  if (direction.lengthSq() < 4) direction.set(r.side==='Left'?-1:1,.25,0);
  return direction.normalize();
};

function loadMeshes(bytes) {
  let offset = 0;
  for (const [i,r] of regions.entries()) {
    const pos = new Float32Array(bytes,offset,3*r.previewVertices).slice();
    offset += pos.byteLength;
    const indices = new Uint32Array(bytes,offset,3*r.previewFaces);
    offset += indices.byteLength;
    for (let j=0;j<pos.length;j+=3) {
      const y=pos[j+1]; pos[j+1]=pos[j+2]; pos[j+2]=-y;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(pos,3));
    g.setIndex(new THREE.BufferAttribute(indices,1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const material = new THREE.MeshStandardMaterial({
      color:colors[r.group], roughness:.8, metalness:0
    });
    const m = new THREE.Mesh(g, material);
    m.userData.index = i;
    const key = groupKey(r);
    const tally = groupCenters.get(key) || {sum:new THREE.Vector3(), weight:0};
    tally.sum.addScaledVector(vector(r.center), r.voxels);
    tally.weight += r.voxels;
    groupCenters.set(key,tally);
    meshes.push(m);
    scene.add(m);
  }
  if (offset !== bytes.byteLength) throw new Error('Geometry size mismatch');
  for (const [key,{sum,weight}] of groupCenters) groupCenters.set(key,sum.divideScalar(weight));
}
let controls;
let needsFrame = false;
function draw() {
  if (!renderer || needsFrame) return;
  needsFrame = true;
  requestAnimationFrame(() => {
    needsFrame = false;
    renderer.render(scene,camera);
  });
}
function resize() {
  const rect = $('stage').getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  renderer.setSize(rect.width, rect.height, false);
  camera.aspect = rect.width / rect.height;
  camera.updateProjectionMatrix();
  draw();
}
function view(name) {
  const distance = Math.max(310, 290 / Math.min(1,camera.aspect));
  const direction = {
    'Oblique':[1,.25,-.43],'Left':[-1,.08,0],'Right':[1,.08,0],
    'Front':[0,.06,-1],'Top':[0,1,.001],'Back':[0,.06,1]
  }[name];
  controls.target.copy(target);
  camera.position.copy(target).add(new THREE.Vector3(...direction).normalize().multiplyScalar(distance));
  controls.update();
  draw();
}
function filtered(i) {
  const r = regions[i];
  return disabled.has(r.group) || (isolate && !isolate.has(i));
}
function updateScene() {
  const showGroup = $('mode').value === 'groups';
  for (const [i,m] of meshes.entries()) {
    const r = regions[i];
    m.visible = !filtered(i) && !lifted.has(i);
    const color = new THREE.Color(colors[r.group]);
    if (!showGroup && cortex.has(r.group)) {
      color.offsetHSL((i%7-3)*.012,0,(i%5-2)*.027);
    }
    const picked = focusGroup ? groupKey(r)===focusGroup : selected===i;
    if (picked) color.lerp(activeColor,.62);
    m.material.color.copy(color);
    m.material.emissive.copy(picked ? color : white);
    m.material.emissiveIntensity = picked ? .24 : .018;
    const center = groupCenters.get(groupKey(r));
    const shift = center.clone().sub(target).normalize().multiplyScalar(amount*.40);
    if (!showGroup) shift.addScaledVector(direct(i,true),amount*.20);
    m.position.copy(shift);
  }
  draw();
}
const groupIndices = key => regions.reduce((ids,r,i) => {
  if (groupKey(r)===key) ids.push(i);
  return ids;
}, []);
function acting() {
  if (!$('detail').hidden && focusGroup) return groupIndices(focusGroup);
  return selected===null ? [] : [selected];
}
function refreshControls() {
  $('tray-count').textContent = lifted.size;
  $('visible-count').textContent = meshes.filter(m=>m.visible).length+' / '+regions.length+' pieces visible';
  const indices = acting();
  $('lift').disabled = !indices.length;
  $('solo').disabled = !indices.length && !isolate;
  $('export').disabled = !indices.length;
  $('solo').setAttribute('aria-pressed',String(!!isolate));
  $('solo').textContent = isolate ? 'Show all layers' : 'Isolate';
  $('lift').textContent = indices.length && indices.every(i=>lifted.has(i)) ? 'Put back' : 'Lift out';
  $('lift').setAttribute('aria-label',indices.length>1?'Lift or replace lobe or structure group':'Lift or replace selected piece');
  if (!indices.length) return;
  const r = regions[indices[0]];
  $('piece-title').textContent = focusGroup ? (r.side==='Midline'?'':r.side+' ') + r.group : r.name;
  $('piece-meta').textContent = focusGroup ? indices.length + ' pieces · ' + r.source :
      [r.side,r.group,r.source].join(' · ');
}
function update({list=true}={}) {
  updateScene();
  if (list) renderList();
  refreshControls();
}
function choose(i, grouping=$('mode').value==='groups') {
  selected=i;
  focusGroup=grouping?groupKey(regions[i]):null;
  $('detail').hidden=false;
  update();
}
function button(label, action, cls) {
  const b=document.createElement('button'); b.type='button'; b.textContent=label;
  if(cls) b.className=cls;
  b.addEventListener('click', action); return b;
}
function renderList() {
  const list=$('piece-list'), query=$('query').value.trim().toLowerCase(), tray=$('tray').checked;
  list.replaceChildren();
  const matches = regions.map((r,i)=>({r,i})).filter(({r,i})=>
    (!tray || lifted.has(i)) && (!query || [r.name,r.code,r.group,r.side].join(' ').toLowerCase().includes(query)) &&
    (!!query || tray || !disabled.has(r.group)))
    .sort((a,b)=>groups.indexOf(a.r.group)-groups.indexOf(b.r.group) || a.r.side.localeCompare(b.r.side));
  const grouped = $('mode').value==='groups' && !query && !tray;
  const seen=new Set();
  for(const {r,i} of matches) {
    const key=groupKey(r);
    if(grouped && seen.has(key)) continue;
    seen.add(key);
    const title=grouped ? (r.side==='Midline'?'':r.side+' ') + r.group : r.name;
    const b=button('',()=>choose(i,grouped),'piece-row');
    if((grouped && focusGroup===key)||(!grouped&&selected===i)) b.classList.add('selected');
    const swatch=document.createElement('span'); swatch.className='swatch'; swatch.style.background=colors[r.group];
    const name=document.createElement('span'); name.textContent=title;
    const meta=document.createElement('small');
    meta.textContent=grouped ? groupIndices(key).length+' pieces' : r.side+(lifted.has(i)?' · lifted':'');
    b.append(swatch,name,meta); list.append(b);
  }
  if (!list.children.length) list.textContent=tray?'No matching pieces in the tray.':'No matching pieces.';
}
function preset(key) {
  disabled.clear(); isolate=null;
  if(key==='Deep view') for(const g of [...cortex,'White matter']) disabled.add(g);
  if(key==='Cortex only') for(const g of groups) {if(!cortex.has(g)) disabled.add(g);}
  if(key==='Reset') {
    lifted.clear(); selected=null; focusGroup=null; $('detail').hidden=true;
    $('explode').value='0'; $('query').value=''; $('tray').checked=false; amount=0;
  }
  syncLayers(); update();
}
function syncLayers() {
  for(const input of $('layer-list').querySelectorAll('input')) {
    const names=JSON.parse(input.dataset.groups);
    input.checked=names.some(g=>!disabled.has(g));
    input.indeterminate=names.some(g=>disabled.has(g)) && input.checked;
  }
}
function setupUI() {
  for(const [name,names] of layers) {
    const label=document.createElement('label');
    const check=document.createElement('input'); check.type='checkbox'; check.checked=true;
    check.dataset.groups=JSON.stringify(names);
    check.addEventListener('change',()=>{
      for(const g of names) check.checked?disabled.delete(g):disabled.add(g);
      update();
    });
    label.append(check,document.createTextNode(name)); $('layer-list').append(label);
  }
  for (const key of ['All layers','Deep view','Cortex only','Reset']) {
    $('presets').append(button(key,()=>preset(key)));
  }
  $('mode').addEventListener('change',()=>{if(selected!==null)choose(selected); else update();});
  $('query').addEventListener('input',renderList);
  $('tray').addEventListener('change',renderList);
  $('explode').addEventListener('input',()=>{amount=Number($('explode').value); update({list:false}); });
  $('view').addEventListener('change',()=>view($('view').value));
  $('fit').addEventListener('click',()=>view($('view').value));
  $('lift').addEventListener('click',()=>{
    const ids=acting(), replace=ids.every(i=>lifted.has(i));
    for(const i of ids) replace?lifted.delete(i):lifted.add(i);
    update();
  });
  $('solo').addEventListener('click',()=>{
    if(isolate) {isolate=null; disabled.clear(); syncLayers();}
    else {
      const ids=acting();
      isolate=new Set(ids);
      for(const i of ids) {lifted.delete(i);disabled.delete(regions[i].group);}
      syncLayers();
    }
    update();
  });
  $('export').addEventListener('click',()=>exportPieces(acting()));
  $('export-all').addEventListener('click',()=>exportPieces(regions.map((_,i)=>i)));
  const ray=new THREE.Raycaster();
  let down=null;
  renderer.domElement.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY];});
  renderer.domElement.addEventListener('pointerup',e=>{
    if(!down || Math.hypot(e.clientX-down[0],e.clientY-down[1])>5) return;
    const box=renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX-box.left)/box.width*2-1,
      -(e.clientY-box.top)/box.height*2+1),camera);
    const match=ray.intersectObjects(meshes.filter(m=>m.visible),false)[0];
    if(match) choose(match.object.userData.index);
  });
}
function filename(i) {
  const r=regions[i];
  return (r.side+'_'+r.code+'_'+r.name).normalize('NFKD').replace(/[^a-z0-9_-]+/gi,'_').slice(0,95)+'.stl';
}
let exportData;
function fullGeometry() {
  if (!exportData) exportData=decompress('full-geometry').then(bytes=>{
    let offset=0;
    const geometry=regions.map(r=>{
      const p=new Float32Array(bytes,offset,3*r.vertices);
      offset+=p.byteLength;
      const idx=new Uint32Array(bytes,offset,3*r.faces);
      offset+=idx.byteLength;
      return {p,idx};
    });
    if(offset!==bytes.byteLength) throw new Error('Export geometry size mismatch');
    return geometry;
  }).catch(error=>{exportData=null;throw error;});
  return exportData;
}
function stl({p,idx}) {
  const buf=new ArrayBuffer(84+idx.length/3*50), dv=new DataView(buf);
  new Uint8Array(buf).set(new TextEncoder().encode('Brain Puzzle | MNI152NLin6Asym RAS mm'));
  dv.setUint32(80,idx.length/3,true);
  const v=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
  const ab=new THREE.Vector3(), ac=new THREE.Vector3();
  for(let t=0;t<idx.length;t+=3) {
    let write=84+t/3*50;
    for(let k=0;k<3;k++) {
      const j=idx[t+k]*3;
      v[k].set(p[j],p[j+1],p[j+2]);
    }
    const n=ab.subVectors(v[1],v[0]).cross(ac.subVectors(v[2],v[0])).normalize();
    for(const point of [n,...v]) for(const x of point) {dv.setFloat32(write,x,true);write+=4;}
  }
  return new Uint8Array(buf);
}
function download(data,name,type) {
  const url=URL.createObjectURL(new Blob([data],{type}));
  const a=document.createElement('a');a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function exportPieces(ids) {
  if(!ids.length) return;
  const msg=$('export-status');
  $('export-all').disabled=true;
  $('export').disabled=true;
  msg.textContent='Preparing mesh export…';
  try {
    const full=await fullGeometry();
    if(ids.length===1) {
      download(stl(full[ids[0]]),filename(ids[0]),'model/stl');
      msg.textContent='STL exported in assembled millimeter coordinates.';
      return;
    }
    const files={};
    const rows=['filename,region,group,side,source'];
    const field=x=>'"'+x.replaceAll('"','""')+'"';
    for(const [k,i] of ids.entries()) {
      const r=regions[i];
      files[filename(i)]=stl(full[i]);
      rows.push([filename(i),r.name,r.group,r.side,r.source].map(field).join(','));
      if(k%12===0) await new Promise(resolve=>setTimeout(resolve,0));
    }
    files['Piece_Index.csv']=new TextEncoder().encode(rows.join('\n'));
    files['Read_Me.txt']=new TextEncoder().encode($('source-notes').innerText);
    const data=await new Promise((resolve,reject)=>zip(files,{level:3},(error,result)=>error?reject(error):resolve(result)));
    download(data,'Brain_Puzzle_Meshes.zip','application/zip');
    msg.textContent='Mesh ZIP exported in assembled millimeter coordinates.';
  } catch(e) {
    msg.textContent='Export failed. Try a smaller group or a single piece.';
    console.error(e);
  } finally {$('export-all').disabled=false; refreshControls();}
}
async function decompress(id) {
  const source = $(id);
  let stream;
  if (source.dataset.src) {
    const response = await fetch(source.dataset.src);
    if (!response.ok || !response.body) throw new Error('Could not load full-resolution meshes.');
    stream = response.body;
  } else {
    const raw = atob(source.textContent.trim());
    const compressed = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) compressed[i] = raw.charCodeAt(i);
    stream = new Blob([compressed]).stream();
  }
  return new Response(stream.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
async function start() {
  renderer=new THREE.WebGLRenderer({antialias:false,alpha:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));
  renderer.setClearColor(0x000000,0);
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.25;
  $('stage').prepend(renderer.domElement);
  controls=new OrbitControls(camera,renderer.domElement);
  controls.minDistance=40;controls.maxDistance=1100;
  controls.addEventListener('change',draw);
  scene.add(new THREE.HemisphereLight(0xffffff,0x737da7,2.1));
  const directional=new THREE.DirectionalLight(0xffefd9,2.35);
  directional.position.set(-145,225,-170);scene.add(directional);
  const fill=new THREE.DirectionalLight(0xabbfff,1.3);
  fill.position.set(120,-45,140);scene.add(fill);
  loadMeshes(await decompress('geometry'));
  setupUI();
  resize();view('Oblique');update();
  new ResizeObserver(resize).observe($('stage'));
  $('loading').hidden=true;
  $('workspace').removeAttribute('inert');
  window.puzzleVerification={pieces:regions.length,triangles:regions.reduce((s,r)=>s+r.faces,0)};
}
start().catch(error=>{
  $('loading').textContent='The 3D view could not start. Open this file in a recent version of Chrome, Firefox, or Safari with WebGL enabled.';
  console.error(error);
});
