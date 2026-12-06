import {createSpectrum} from './spectrum.js';
import {setupBacking} from './backing.js';
import {createPatch} from './patch.js';
import {drawPandora} from './pandora.js';
import {createSketch,sketchNote} from './sketch.js';

const $ = id => document.getElementById(id);
const field = $('field'), graphic = field.getContext('2d');
const video = $('feed'), status = $('status'), camera = $('camera');
const preview = $('preview'), bones = $('landmarks');
const keys = 'asdfghjk';
const notes = [48, 50, 52, 55, 57, 60, 62, 64];
const noteNames = ['C3', 'D3', 'E3', 'G3', 'A3', 'C4', 'D4', 'E4'];
const connection = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const clamp = value => Math.max(0, Math.min(0.9999, value));
const distance = (a, b) => Math.hypot(a.x-b.x, a.y-b.y);
const zone = x => Math.floor(clamp(x)*notes.length);
const voices = {
  glass: {wave:'sine', ratio:1, strike:'sine', partial:2.01, tail:.48, accent:'#66dcff'},
  bass: {wave:'sawtooth', ratio:.5, strike:'triangle', partial:1, tail:.48, accent:'#c6fd38'},
  pluck: {wave:'triangle', ratio:1, strike:'triangle', partial:1, tail:.25, accent:'#ff65ce'},
  rave: {wave:'square', ratio:1, strike:'triangle', partial:2, tail:.16, accent:'#ff995d'},
  bloom: {wave:'sine', ratio:1, strike:'sine', partial:3, tail:.85, accent:'#f0b9ff'},
  acid: {wave:'sawtooth', ratio:1, strike:'square', partial:2, tail:.21, accent:'#dbff65'},
  mist: {wave:'triangle', ratio:.5, strike:'sine', partial:1.5, tail:1.1, accent:'#96a9ff'},
  string:{instrument:'string',accent:'#ffd382'},
  fm:{instrument:'fm',accent:'#ff8eae'},
  metal: {wave:'triangle', ratio:1, strike:'sine', partial:2.76, tail:.32, accent:'#7fffd4'}
};
let audio, oscillator, gate, lowpass, master, recordingBus, echoLevel, mix, spectrum, synthChannel, backingChannel;
let tone=.5;
const sketch=createSketch();
let sketchStart=null;
function stopSketch(){
  if(sketchStart!==null)sound(point.x,point.y,false);
  sketchStart=null;
  $('sketchPlay').textContent='▶ เล่นเส้น';
  $('sketchPlay').setAttribute('aria-pressed','false');
}
$('sketchPlay').addEventListener('click',()=>{
  if(sketchStart!==null){stopSketch();return;}
  prepareAudio();
  sketch.draw(0,0,false);
  sketchStart=performance.now();
  $('sketchPlay').textContent='■ หยุดเส้น';
  $('sketchPlay').setAttribute('aria-pressed','true');
});
$('sketchClear').addEventListener('click',()=>{stopSketch();sketch.clear();});
let visual = 'pandora', recorder, recordingUrl;
let mode = 'pinch', voice = 'glass', muted = false, live = false, loading = false;
let model, stream, cameraGeneration = 0, lastVideo = -1, lastDetection = 0;
let tracked = null, lastSeen = 0;
let playingZone = -1, pendingZone = -1, zoneSince = 0;
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const pose = [[.48,.91],[.33,.77],[.25,.65],[.17,.56],[.09,.51],
  [.34,.54],[.3,.37],[.26,.24],[.23,.12],[.48,.49],[.48,.30],[.48,.17],[.47,.055],
  [.60,.53],[.64,.35],[.68,.235],[.70,.13],[.69,.62],[.77,.51],[.83,.42],[.87,.33]
].map(([x,y])=>({x,y,z:0}));
let point = {x: .53, y: .52}, active = false, pointer = null, held = null, pinched = false;
let lastNote = -1, lastHit = 0;
const particles = [];

function prepareAudio() {
  if (!audio) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) { status.textContent = 'เบราว์เซอร์นี้เล่นเสียงสังเคราะห์ไม่ได้'; return; }
    audio = new Audio();
    master = audio.createGain();
    const protector = audio.createDynamicsCompressor();
    gate = audio.createGain(); gate.gain.value = 0;
    lowpass = audio.createBiquadFilter(); lowpass.type = 'lowpass'; lowpass.Q.value = 0.9;
    oscillator = audio.createOscillator();
    if (typeof MediaRecorder==='function') {
      recordingBus=audio.createMediaStreamDestination();
      protector.connect(recordingBus);
    }
    mix=audio.createGain();
    synthChannel=audio.createGain();
    backingChannel=audio.createGain();
    patch.attachAudio(audio,{synth:synthChannel,backing:backingChannel,master});
    const delay=audio.createDelay(), feedback=audio.createGain();
    echoLevel=audio.createGain();
    delay.delayTime.value=.26;
    feedback.gain.value=.33;
    delay.connect(feedback).connect(delay);
    mix.connect(delay).connect(echoLevel).connect(synthChannel);
    mix.connect(synthChannel);
    master.connect(protector);
    spectrum=createSpectrum(audio);
    protector.connect(spectrum.input).connect(audio.destination);
    oscillator.connect(lowpass).connect(gate).connect(mix);
    setEcho();
    oscillator.start();
    setVolume();
    setChannels();
  }
  if (audio.state === 'suspended') audio.resume().catch(() => {});
}

setupBacking({
  prepare:()=>{
    prepareAudio();
    return audio&&{audio,output:backingChannel};
  },
  select:$('backing'),button:$('backingToggle'),file:$('backingFile'),
  volume:$('backingVolume'),status:$('backingStatus')
});

const recordButton=$('record'), download=$('download'), recordStatus=$('recordStatus');
recordButton.addEventListener('click',()=>{
  if(recorder?.state==='recording'){
    recordButton.disabled=true;
    recorder.stop();
    return;
  }
  prepareAudio();
  if(!recordingBus){
    recordStatus.textContent='เบราว์เซอร์นี้อัดเสียงไม่ได้';
    return;
  }
  try {
    const take=new MediaRecorder(recordingBus.stream);
    const chunks=[];
    take.addEventListener('dataavailable',event=>{if(event.data.size)chunks.push(event.data);});
    take.addEventListener('stop',()=>{
      recordButton.disabled=false;
      recordButton.textContent='● อัดเสียง';
      recordButton.setAttribute('aria-pressed','false');
      if(!chunks.length){recordStatus.textContent='ไม่มีเสียงที่บันทึก';return;}
      const type=take.mimeType||chunks[0].type;
      const extension=type.includes('mp4')?'m4a':type.includes('ogg')?'ogg':'webm';
      if(recordingUrl)URL.revokeObjectURL(recordingUrl);
      recordingUrl=URL.createObjectURL(new Blob(chunks,{type}));
      download.href=recordingUrl;
      download.download='DO-'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+extension;
      download.hidden=false;
      recordStatus.textContent='พร้อมโหลด';
    });
    take.start();
    recorder=take;
    recordButton.textContent='■ หยุดอัด';
    recordButton.setAttribute('aria-pressed','true');
    recordStatus.textContent='กำลังอัด';
  } catch {
    recordStatus.textContent='เริ่มอัดเสียงไม่ได้';
  }
});
for(const button of document.querySelectorAll('[data-visual]'))button.addEventListener('click',()=>{
  stopSketch();
  sketch.draw(0,0,false);
  visual=button.dataset.visual;
  $('sketchControls').hidden=visual!=='sketch';
  $('stage').classList.toggle('sketch-mode',visual==='sketch');
  for(const option of document.querySelectorAll('[data-visual]'))option.setAttribute('aria-pressed',String(option===button));
});

function setChannels() {
  if(!audio)return;
  const pan=Number($('crossfade').value)/100;
  const synth=Number($('synthVolume').value)/100;
  synthChannel.gain.setTargetAtTime(synth*(1-Math.max(0,pan)),audio.currentTime,.025);
  backingChannel.gain.setTargetAtTime(1+Math.min(0,pan),audio.currentTime,.025);
}
$('synthVolume').addEventListener('input',setChannels);
$('crossfade').addEventListener('input',setChannels);

function setVolume() {
  if (audio) master.gain.setTargetAtTime(muted ? 0 : Number($('volume').value)*.0022, audio.currentTime, .045);
}
function setEcho() {
  if(echoLevel)echoLevel.gain.setTargetAtTime(Number($('echo').value)*.005,audio.currentTime,.03);
}
function playInstrument(name,frequency,y,now) {
  const rate=audio.sampleRate;
  const clip=audio.createBuffer(1,Math.ceil(rate*1.15),rate);
  const output=clip.getChannelData(0);
  if(name==='string'){
    const delay=new Float32Array(Math.round(rate/frequency));
    for(let i=0;i<delay.length;i++)delay[i]=Math.random()*2-1;
    const decay=.988+(1-y)*.010;
    for(let i=0;i<output.length;i++){
      const index=i%delay.length, sample=delay[index];
      delay[index]=(sample+delay[(index+1)%delay.length])*.5*decay;
      output[i]=sample*.48*Math.min(1,i/(rate*.003));
    }
  } else {
    const radians=2*Math.PI*frequency;
    for(let i=0;i<output.length;i++){
      const t=i/rate, phase=radians*t;
      const modulation=(1.1+(1-y)*4.4)*Math.exp(-t*6);
      output[i]=Math.sin(phase+Math.sin(phase*2.003)*modulation)*
        Math.exp(-t*4.5)*Math.min(1,t*220)*.57;
    }
  }
  const sample=audio.createBufferSource();
  sample.buffer=clip;
  sample.connect(mix);
  sample.start(now);
}

function sound(x, y, down, index = zone(x)) {
  $('currentNote').textContent = down ? noteNames[index] : '—';
  if (!audio) return;
  const now = audio.currentTime;
  const frequency = 440 * 2 ** ((notes[index] - 69) / 12);
  const patch=voices[voice];
  gate.gain.setTargetAtTime(down&&!patch.instrument ? .45 : 0, now, down ? .014 : .047);
  if (!down) { lastNote = -1; return; }
  if(!patch.instrument){
    lowpass.frequency.setTargetAtTime(Math.min(14000,(180+(1-y)**2*4100)*2**(4*(tone-.5))),now,.03);
    oscillator.type=patch.wave;
    oscillator.frequency.setTargetAtTime(frequency*patch.ratio,now,.022);
  }
  if (index === lastNote) return;
  lastNote=index; lastHit=performance.now();
  if(patch.instrument)playInstrument(patch.instrument,frequency,1-(1-y)*(.35+tone*1.3),now);
  else {
    const attack=audio.createOscillator(), envelope=audio.createGain();
    attack.type=patch.strike;
    attack.frequency.value=frequency*patch.partial;
    envelope.gain.setValueAtTime(.001,now);
    envelope.gain.exponentialRampToValueAtTime(.22,now+.013);
    envelope.gain.exponentialRampToValueAtTime(.001,now+patch.tail);
    attack.connect(envelope).connect(mix);
    attack.start(now);
    attack.stop(now+patch.tail+.04);
  }
  for (let i=0;i<12;i++) particles.push({x,y,a: i/12*Math.PI*2, birth:lastHit, speed: .02+Math.random()*.045});
}
function play(x,y,down,index) {
  point = {x:clamp(x), y:clamp(y)};
  active = down;
  if(visual==='sketch'){
    if(sketchStart===null)sketch.draw(point.x,point.y,down);
  } else sound(point.x,point.y,down,index);
}

async function loadModel() {
  if (model) return model;
  const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304';
  const {FilesetResolver, HandLandmarker} = await import(base+'/vision_bundle.mjs');
  const vision = await FilesetResolver.forVisionTasks(base+'/wasm');
  model = await HandLandmarker.createFromOptions(vision,{
    baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'},
    runningMode:'VIDEO', numHands:1, minHandDetectionConfidence:.55, minHandPresenceConfidence:.52, minTrackingConfidence:.55
  });
  return model;
}
preview.dataset.filter='negative';
function cameraStatus(message, indicator) {
  if (status.textContent!==message) status.textContent=message;
  if ($('tracking').textContent!==indicator) $('tracking').textContent=indicator;
}
function stopCamera(message='โหมดเมาส์ / สัมผัส') {
  cameraGeneration++;
  stream?.getTracks().forEach(track=>track.stop());
  stream=undefined; live=false; loading=false; video.srcObject=null; video.hidden=true;
  $('cameraIdle').hidden=false;
  bones.getContext('2d').clearRect(0,0,bones.width,bones.height);
  tracked=null; lastSeen=0; pinched=false; active=false; playingZone=-1; pendingZone=-1;
  sound(point.x,point.y,false);
  camera.textContent='เปิดกล้อง ↗'; camera.disabled=false;
  cameraStatus(message,'ปิดอยู่');
  $('hint').textContent='กดค้างแล้วลาก หรือกดคีย์ A–K';
}
async function listCameras(track) {
  try {
    const cameras=(await navigator.mediaDevices.enumerateDevices()).filter(device=>device.kind==='videoinput');
    if (!live || stream?.getVideoTracks()[0]!==track) return;
    const select=$('device'), current=track.getSettings().deviceId;
    select.replaceChildren(new Option('กล้องเริ่มต้น',''));
    cameras.forEach((item,i)=>select.add(new Option(item.label||'กล้อง '+(i+1),item.deviceId)));
    select.value=cameras.some(item=>item.deviceId===current) ? current : '';
    $('cameraSelect').hidden=cameras.length<2;
  } catch { $('cameraSelect').hidden=true; }
}
async function startCamera(deviceId='') {
  if (loading) return;
  prepareAudio();
  if (!navigator.mediaDevices?.getUserMedia) {
    cameraStatus('กล้องต้องเปิดผ่าน HTTPS หรือ localhost','ใช้งานไม่ได้');
    return;
  }
  if (live) stopCamera();
  loading=true; camera.disabled=true;
  cameraStatus('กำลังขอสิทธิ์กล้อง','กำลังเปิด');
  const session=++cameraGeneration;
  try {
    const input={width:{ideal:640},height:{ideal:480},frameRate:{ideal:30,max:30}};
    if (deviceId) input.deviceId={exact:deviceId};
    else input.facingMode={ideal:'user'};
    const candidate=await navigator.mediaDevices.getUserMedia({audio:false,video:input});
    if (session!==cameraGeneration) {candidate.getTracks().forEach(track=>track.stop());return;}
    stream=candidate; video.srcObject=stream; video.hidden=false; $('cameraIdle').hidden=true;
    await video.play();
    cameraStatus('กำลังโหลดตัวจับมือ','กำลังโหลด');
    await loadModel();
    if (session!==cameraGeneration) return;
    live=true; loading=false; lastVideo=-1; lastDetection=0;
    cameraStatus('ยกมือขึ้นหน้ากล้อง','ค้นหามือ');
    camera.textContent='ปิดกล้อง'; camera.disabled=false;
    $('hint').textContent='จีบนิ้วโป้งกับนิ้วชี้เพื่อเล่นโน้ต';
    const track=stream.getVideoTracks()[0];
    track.addEventListener('ended',()=>{if(session===cameraGeneration)stopCamera('กล้องหยุดทำงาน · ใช้เมาส์ได้');});
    listCameras(track);
  } catch (error) {
    if (session!==cameraGeneration) return;
    stopCamera(error.name==='NotAllowedError' ? 'ยังไม่ได้อนุญาตกล้อง · ใช้เมาส์ได้' :
      ['NotFoundError','OverconstrainedError'].includes(error.name) ? 'ไม่พบกล้องที่เลือก · ใช้เมาส์ได้' :
      'เปิดกล้องหรือตัวจับมือไม่สำเร็จ · ใช้เมาส์ได้');
  }
}
camera.addEventListener('click',()=>live ? stopCamera() : startCamera($('device').value));
$('device').addEventListener('change',()=>{if(live)startCamera($('device').value);});
for(const button of document.querySelectorAll('[data-filter]')) button.addEventListener('click',()=>{
  preview.dataset.filter=button.dataset.filter;
  for(const item of document.querySelectorAll('[data-filter]')) item.setAttribute('aria-pressed',String(item===button));
});
const instrument=document.querySelector('.instrument');
const project=$('project');
let stageWindow, stageStream, visualFilter='none';
function updateVisual(connected,effects) {
  const filters=effects.map(({kind,value})=>{
    if(kind==='hue')return 'hue-rotate('+value+'deg)';
    if(kind==='glow')return 'drop-shadow(0 0 '+value+'px #7deaff) brightness('+(1+value/30)+')';
    return 'contrast('+value+'%)';
  });
  visualFilter=connected?(filters.join(' ')||'none'):'brightness(0)';
  field.style.filter=visualFilter;
  if(stageWindow&&!stageWindow.closed){
    const output=stageWindow.document.querySelector('video');
    if(output)output.style.filter=visualFilter;
  }
}
const patch=createPatch({
  board:$('patchBoard'),add:$('patchAdd'),menu:$('patchType'),status:$('patchStatus'),
  prepare:()=>{prepareAudio();return audio&&{audio};},
  onVisual:updateVisual
});
project.addEventListener('click',()=>{
  if(stageWindow&&!stageWindow.closed){stageWindow.focus();return;}
  if(!field.captureStream){
    $('patchStatus').textContent='เบราว์เซอร์นี้แยกจอเวทีไม่ได้';
    return;
  }
  const outputWindow=window.open('./stage.html','DO-stage','popup,width=960,height=600');
  if(!outputWindow){
    $('patchStatus').textContent='อนุญาตป๊อปอัปเพื่อเปิดจอเวที';
    return;
  }
  stageWindow=outputWindow;
  project.setAttribute('aria-pressed','true');
  const timer=setInterval(()=>{
    if(outputWindow.closed){
      clearInterval(timer);
      stageStream?.getTracks().forEach(track=>track.stop());
      stageStream=null;
      project.setAttribute('aria-pressed','false');
      return;
    }
    const output=outputWindow.document.querySelector('video');
    if(output&&!output.srcObject){
      stageStream=field.captureStream(30);
      output.srcObject=stageStream;
      output.style.filter=visualFilter;
      output.play().catch(()=>{});
    }
  },170);
});
const display=$('stageMode');
function syncStage() {
  const expanded=document.fullscreenElement===instrument||instrument.classList.contains('stage-mode');
  display.setAttribute('aria-pressed',String(expanded));
  display.textContent=expanded?'ออกเต็มจอ':'เต็มจอ';
}
display.addEventListener('click',async()=>{
  if(document.fullscreenElement===instrument) await document.exitFullscreen();
  else if(instrument.classList.contains('stage-mode')) instrument.classList.remove('stage-mode');
  else if(instrument.requestFullscreen) {
    try {await instrument.requestFullscreen();} catch {instrument.classList.add('stage-mode');}
  } else instrument.classList.add('stage-mode');
  syncStage();
});
document.addEventListener('fullscreenchange',syncStage);
window.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&instrument.classList.contains('stage-mode')){
    instrument.classList.remove('stage-mode');syncStage();
  }
});
function drawHand(hand) {
  const width=video.videoWidth||320, height=video.videoHeight||240;
  if (bones.width!==width||bones.height!==height) { bones.width=width; bones.height=height; }
  const c=bones.getContext('2d');
  c.clearRect(0,0,width,height);
  if (!hand) return;
  const x=p=>(1-p.x)*width, y=p=>p.y*height;
  c.strokeStyle='#dbfb8b'; c.lineWidth=4;
  for (const [i,j] of connection) { c.beginPath();c.moveTo(x(hand[i]),y(hand[i]));c.lineTo(x(hand[j]),y(hand[j]));c.stroke(); }
  c.fillStyle='#f4fff0';
  for (const p of hand) { c.beginPath();c.arc(x(p),y(p),4.5,0,Math.PI*2);c.fill(); }
}
function detect(time) {
  if (!live || video.readyState<2 || time-lastDetection<32 || lastVideo===video.currentTime) return;
  lastDetection=time; lastVideo=video.currentTime;
  try {
    // The detector always receives the real video. CSS affects only the visible monitor.
    const hand=model.detectForVideo(video,time).landmarks[0];
    if (!hand) {
      if (time-lastSeen<135) return;
      tracked=null; pinched=false; playingZone=-1; pendingZone=-1; drawHand(null);
      cameraStatus('ยกมือขึ้นหน้ากล้อง','ค้นหามือ');
      if(pointer===null&&held===null&&active)play(point.x,point.y,false);
      return;
    }
    const elapsed=Math.min(70,time-lastSeen);
    lastSeen=time;
    const aspect=(video.videoWidth||640)/(video.videoHeight||480);
    const metric=(a,b)=>Math.hypot((a.x-b.x)*aspect,a.y-b.y);
    const span=Math.max(.05,metric(hand[0],hand[9]),metric(hand[5],hand[17]));
    const ratio=metric(hand[4],hand[8])/span;
    pinched=ratio<(pinched ? .46 : .32);
    tracked=hand.map((p,i)=>{
      const previous=tracked?.[i];
      const next={x:1-p.x,y:p.y,z:p.z||0};
      if(!previous)return next;
      const travel=distance(next,previous);
      const smoothingMs=14+46*Math.exp(-travel/.024);
      const blend=1-Math.exp(-elapsed/smoothingMs);
      return {x:previous.x+(next.x-previous.x)*blend,
        y:previous.y+(next.y-previous.y)*blend,z:previous.z+(next.z-previous.z)*blend};
    });
    drawHand(hand);
    cameraStatus('จับมือได้', pinched?'กำลังเล่น':'มือ 1 ข้าง');
    if(pointer!==null||held!==null)return;
    const finger=tracked[8], x=clamp((finger.x-.06)/.88),y=clamp(finger.y);
    const next=zone(x), down=pinched||(visual!=='sketch'&&mode==='flow');
    if(!down||playingZone<0)playingZone=next;
    if(next!==pendingZone){pendingZone=next;zoneSince=time;}
    const boundaryDistance=Math.abs(x*notes.length-playingZone-.5);
    if (boundaryDistance>.72 || time-zoneSince>48) playingZone=next;
    play(x,y,down,playingZone);
  } catch {
    stopCamera('ตัวจับมือหยุดทำงาน · ใช้เมาส์ได้');
  }
}

function pointerPoint(event,down) {
  const bounds=field.getBoundingClientRect();
  play((event.clientX-bounds.left)/bounds.width,(event.clientY-bounds.top)/bounds.height,down);
}
field.addEventListener('pointerdown', event=>{
  if (pointer!==null || event.button!==0) return;
  prepareAudio(); held=null; pointer=event.pointerId;
  field.setPointerCapture(pointer);
  pointerPoint(event,true);
});
field.addEventListener('pointermove',event=>{
  if (event.pointerId===pointer) pointerPoint(event,true);
  else if (!live && pointer===null && held===null && event.pointerType==='mouse') pointerPoint(event,false);
});
for (const eventName of ['pointerup','pointercancel','lostpointercapture']) field.addEventListener(eventName,event=>{
  if (event.pointerId===pointer) { pointer=null; play(point.x,point.y,false); }
});
window.addEventListener('keydown',event=>{
  const index=keys.indexOf(event.key.toLowerCase());
  if (index<0 || event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
      event.target.matches('input, button, textarea, select') || pointer!==null) return;
  prepareAudio(); held=event.key.toLowerCase(); play((index+.5)/8,.44,true);
});
window.addEventListener('keyup',event=>{
  if (held===event.key.toLowerCase()) { held=null; play(point.x,point.y,false); }
});
window.addEventListener('blur',()=>{ pointer=null;held=null;play(point.x,point.y,false); });
window.addEventListener('pagehide',()=>stopCamera());
$('volume').addEventListener('input',setVolume);
$('echo').addEventListener('input',setEcho);
$('tone').addEventListener('input',event=>{
  tone=Number(event.target.value)/100;
  if(active&&lastNote>=0)sound(point.x,point.y,true,lastNote);
});
$('mute').addEventListener('click',()=>{
  muted=!muted;setVolume();$('mute').textContent=muted?'เปิดเสียง':'ปิดเสียง';
  $('mute').setAttribute('aria-pressed',String(muted));
});
for (const kind of ['mode','voice']) for (const button of document.querySelectorAll('[data-'+kind+']')) button.addEventListener('click',()=>{
  for (const item of document.querySelectorAll('[data-'+kind+']')) item.setAttribute('aria-pressed',String(item===button));
  if (kind==='mode') {mode=button.dataset.mode; if (live) play(point.x,point.y,false);}
  else {
    voice=button.dataset.voice;
    if(active){
      const index=lastNote;
      lastNote=-1;
      sound(point.x,point.y,true,index<0?zone(point.x):index);
    }
  }
});

function drawBloom(c,w,h,t,hit,accent) {
  const moving=tracked||active;
  const centerX=w*(moving ? .2+point.x*.6:.5);
  const centerY=h*(moving ? .24+point.y*.48:.48);
  const radius=Math.min(w,h)*(.22+(1-point.y)*.11+hit*.07);
  const rotation=t*.16+point.x*1.3;
  const depth=.48+point.y*.26;
  const glow=c.createRadialGradient(centerX,centerY,0,centerX,centerY,radius*1.4);
  glow.addColorStop(0,accent+'45');
  glow.addColorStop(1,accent+'00');
  c.fillStyle=glow;
  c.fillRect(centerX-radius*1.4,centerY-radius*1.4,radius*2.8,radius*2.8);
  c.save();
  c.translate(centerX,centerY);
  for(let layer=0;layer<3;layer++){
    const count=8-layer, length=radius*(1-layer*.23);
    const fill=[accent+'22','#f779ff25','#bbfff933'][layer];
    const line=[accent+'ca','#f3a3ffbd','#e2fff7bd'][layer];
    for(let petal=0;petal<count;petal++){
      const angle=rotation+petal/count*Math.PI*2+layer*.54;
      const dx=Math.cos(angle),dy=Math.sin(angle)*depth;
      const nx=-Math.sin(angle),ny=Math.cos(angle)*depth;
      const curl=.23+hit*.24;
      const tipX=dx*length,tipY=dy*length-length*curl;
      c.beginPath();
      c.moveTo(0,0);
      c.bezierCurveTo(dx*length*.32+nx*length*.38,dy*length*.26+ny*length*.38,
        tipX+nx*length*.46,tipY+ny*length*.46,tipX,tipY);
      c.bezierCurveTo(tipX-nx*length*.46,tipY-ny*length*.46,
        dx*length*.32-nx*length*.38,dy*length*.26-ny*length*.38,0,0);
      c.fillStyle=fill;c.fill();
      c.strokeStyle=line;c.stroke();
      c.beginPath();
      c.moveTo(0,0);
      c.quadraticCurveTo(tipX*.65,tipY*.3,tipX,tipY);
      c.stroke();
    }
  }
  c.strokeStyle=accent+'88';
  for(let ring=1;ring<=3;ring++){
    c.beginPath();
    c.ellipse(0,radius*.11,radius*(.17+ring*.06),radius*(.07+ring*.027),-.18,0,Math.PI*2);
    c.stroke();
  }
  c.fillStyle='#f5ffeb';
  c.beginPath();c.arc(0,0,3+hit*6,0,Math.PI*2);c.fill();
  c.restore();
}

function drawHandHologram(c,w,h,t,hit,accent) {
  const size=Math.min(w,h)*.69;
  const points=(tracked||pose).map((p,i)=>{
    if(tracked)return {x:p.x*w,y:49+p.y*(h-100),z:p.z*w*.75};
    const dx=p.x-.5,dy=p.y-.52;
    return {x:w*.5+dx*size+Math.sin(t*.76+i*.16)*size*.018,
      y:h*.51+dy*size+Math.sin(t*.98+i*.28)*size*.012,z:Math.cos(dx*3.2+dy*.7)*22};
  });
  const palm=points[9],radius=Math.min(w,h)*.30;
  const halo=c.createRadialGradient(palm.x,palm.y,1,palm.x,palm.y,radius*(1+hit*.24));
  halo.addColorStop(0,accent+'39');halo.addColorStop(1,accent+'00');
  c.fillStyle=halo;c.fillRect(0,0,w,h);
  c.strokeStyle=accent+'65';c.lineWidth=1;
  for(let j=0;j<3;j++){
    c.beginPath();c.ellipse(palm.x,palm.y,radius*(.61+j*.19),radius*(.22+j*.095),-.22+j*.72+t*.15,0,Math.PI*2);c.stroke();
  }
  // Parallel ribs and transverse rings project each finger as a tapered holographic volume.
  for(const [i,j] of connection){
    const a=points[i],b=points[j],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
    const nx=-dy/len,ny=dx/len,wide=Math.min(w,h)*(i===0 ? .032 : .015);
    const cap=wide*(j===4||j===8||j===12||j===16||j===20 ? .45 : .72);
    c.fillStyle='#83bcdf21';c.beginPath();c.moveTo(a.x+nx*wide,a.y+ny*wide);c.lineTo(b.x+nx*cap,b.y+ny*cap);
    c.lineTo(b.x-nx*cap,b.y-ny*cap);c.lineTo(a.x-nx*wide,a.y-ny*wide);c.fill();
    for(let k=-2;k<=2;k++){
      const offset=k/2;
      c.strokeStyle=k===0?'#def8ffd2':k===-2?'#78ddff8c':k===2?'#f86dd987':'#a1d6f35c';
      c.beginPath();c.moveTo(a.x+nx*wide*offset,a.y+ny*wide*offset);
      c.lineTo(b.x+nx*cap*offset,b.y+ny*cap*offset);c.stroke();
    }
    c.strokeStyle='#c7effc6e';
    for(const f of [.18,.4,.65,.86]){
      const r=wide+(cap-wide)*f, x=a.x+f*dx,y=a.y+f*dy;
      c.beginPath();c.ellipse(x,y,r,Math.max(1,r*.42),Math.atan2(ny,nx)+a.z*.003,0,Math.PI*2);c.stroke();
    }
  }
  for(const i of [0,4,8,12,16,20]){
    const p=points[i],r=(i===8?9:5)+(active&&i===8?hit*7:0);
    c.strokeStyle=i===8?accent:'#8ccffba0';c.strokeRect(p.x-r,p.y-r,r*2,r*2);
    c.fillStyle=i===8?accent:'#cdefff';c.fillRect(p.x-1.5,p.y-1.5,3,3);
  }
}

function paintSketch(c,w,h,time){
  c.lineWidth=1;
  c.strokeStyle='#8eeaf133';
  c.font='11px ui-monospace,monospace';
  c.fillStyle='#d4fafa';
  for(let row=0;row<notes.length;row++){
    const y=(row+.5)*h/notes.length;
    c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke();
    c.fillText(noteNames[notes.length-1-row],12,y-4);
  }
  c.strokeStyle='#88ffe7';
  c.lineWidth=2.5;
  c.lineCap='round';
  c.lineJoin='round';
  for(const stroke of sketch.strokes){
    c.beginPath();
    stroke.forEach((p,i)=>i?c.lineTo(p.x*w,p.y*h):c.moveTo(p.x*w,p.y*h));
    c.stroke();
  }
  if(sketchStart===null)return;
  const x=(time-sketchStart)/4000%1;
  const y=sketch.at(x);
  sound(x,y??.5,y!==null,y===null?0:sketchNote(y,notes.length));
  c.strokeStyle='#ffc38b';
  c.beginPath();c.moveTo(x*w,0);c.lineTo(x*w,h);c.stroke();
}

function paint(time) {
  detect(time);
  const bounds=field.getBoundingClientRect(), dpr=Math.min(2,window.devicePixelRatio||1);
  const fitW=Math.round(bounds.width*dpr),fitH=Math.round(bounds.height*dpr);
  if(field.width!==fitW||field.height!==fitH){field.width=fitW;field.height=fitH;}
  const w=bounds.width,h=bounds.height,c=graphic;
  if(w<2||h<2){requestAnimationFrame(paint);return;}
  const t=motionPreference.matches?0:time*.001, hit=Math.max(0,1-(time-lastHit)/520);
  const accent=voices[voice].accent;
  c.setTransform(dpr,0,0,dpr,0,0);
  if(visual!=='pandora'&&visual!=='sketch'){
    c.fillStyle='#080d16';c.fillRect(0,0,w,h);
    const light=c.createRadialGradient(w*.51,h*.53,8,w*.51,h*.53,Math.max(w,h)*.61);
    light.addColorStop(0,'#162b43');light.addColorStop(1,'#080d16');
    c.fillStyle=light;c.fillRect(0,0,w,h);
    c.strokeStyle='#87afd633';c.lineWidth=1;
    for(let i=0;i<=8;i++){
      const x=i*w/8;c.beginPath();c.moveTo(x,49);c.lineTo(x,h-36);c.stroke();
    }
    for(let i=0;i<=6;i++){
      const y=49+i*(h-85)/6;c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke();
    }
    c.font='10px ui-monospace,monospace';c.textAlign='center';
    noteNames.forEach((name,i)=>{
      const lit=active&&i===lastNote;
      if(lit){c.fillStyle='#b2deff20';c.fillRect(i*w/8,49,w/8,h-85);}
      c.fillStyle=lit?accent:'#9facbd';c.fillText(name,(i+.5)*w/8,h-24);
    });
  }
  const response=Number($('reactivity').value)/65;
  const energy=spectrum?.draw(c,w,h,accent,motionPreference.matches,(visual==='pandora'||visual==='sketch')?0:response)||0;
  $('outputMeter').value=energy;
  const pulse=Math.max(hit,Math.min(1,energy*response*.72));
  if(visual==='pandora'||visual==='sketch')drawPandora(c,w,h,t,point,Boolean(tracked)||active,pulse,motionPreference.matches);
  if(visual==='sketch')paintSketch(c,w,h,time);
  else if(visual==='bloom')drawBloom(c,w,h,t,pulse,accent);
  else if(visual==='hand')drawHandHologram(c,w,h,t,hit,accent);
  if(!tracked||active){
    const x=point.x*w,y=point.y*h;
    c.strokeStyle=accent+'cb';c.beginPath();c.arc(x,y,active?9+hit*10:5,0,Math.PI*2);c.stroke();
    c.fillStyle=accent;c.fillRect(x-2,y-2,4,4);
  }
  if(!motionPreference.matches){
    const scan=49+(t*.19%1)*(h-85);
    if(visual!=='pandora'&&visual!=='sketch'){c.fillStyle='#8edcff17';c.fillRect(0,scan,w,3);}
    while(particles.length&&time-particles[0].birth>480)particles.shift();
    for(const p of particles){
      const age=(time-p.birth)/480;
      c.fillStyle=age<.4?accent:accent+'45';
      c.fillRect(p.x*w+Math.cos(p.a)*p.speed*age*w,p.y*h+Math.sin(p.a)*p.speed*age*h,2,2);
    }
  } else particles.length=0;
  requestAnimationFrame(paint);
}
requestAnimationFrame(paint);
