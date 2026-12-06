import {sfxr} from './vendor/jsfxr.js';
import {ZZFX} from './vendor/zzfx.js';

const kinds={
  synth:{label:'Synth',signal:'audio',source:true},
  backing:{label:'Backing',signal:'audio',source:true},
  master:{label:'Master',signal:'audio',sink:true},
  scene:{label:'ฉาก DOMATRIX',signal:'visual',source:true},
  screen:{label:'Stage screen',signal:'visual',sink:true},
  laser:{label:'Laser · jsfxr',signal:'audio',source:true,preset:'laserShoot'},
  blast:{label:'Explosion · jsfxr',signal:'audio',source:true,preset:'explosion'},
  impact:{label:'Cyber impact · ZzFX',signal:'audio',source:true,preset:'impact'},
  shimmer:{label:'Glass sweep · ZzFX',signal:'audio',source:true,preset:'shimmer'},
  filter:{label:'Low-pass',signal:'audio',min:80,max:12000,value:2200,unit:'Hz'},
  drive:{label:'Overdrive',signal:'audio',min:1,max:28,value:6,unit:'×'},
  space:{label:'Space echo',signal:'audio',min:40,max:650,value:220,unit:'ms'},
  hue:{label:'Prism hue',signal:'visual',min:0,max:360,value:95,unit:'°'},
  glow:{label:'Neon glow',signal:'visual',min:0,max:20,value:6,unit:'px'},
  contrast:{label:'Contrast',signal:'visual',min:50,max:240,value:150,unit:'%'}
};

const zzfxPresets={
  impact:[1,.04,84,.005,.08,.45,3,1.6,-5,0,0,0,0,.7],
  shimmer:[.85,.02,560,.06,.19,.38,0,1.1,1.4,.08,110,.12,.11,0,.1,.15,.08]
};

async function createSample(audio,preset) {
  const parameters=zzfxPresets[preset];
  if(parameters){
    const samples=Float32Array.from(ZZFX.buildSamples(...parameters));
    const buffer=audio.createBuffer(1,samples.length,ZZFX.sampleRate);
    buffer.copyToChannel(samples,0);
    return buffer;
  }
  const sound=sfxr.toWave(sfxr.generate(preset));
  const bytes=Uint8Array.from(atob(sound.dataURI.split(',')[1]),value=>value.charCodeAt(0));
  return audio.decodeAudioData(bytes.buffer);
}

export function createPatch({board,add,menu,status,prepare,onVisual}) {
  const nodes=new Map();
  const links=new Map([['synth','master'],['backing','master'],['scene','screen']]);
  const ports=new Map();
  const audioNodes=new Map();
  const svg=board.querySelector('svg');
  let serial=0, drag, selected, engine;

  function node(id,kind,x,y) {
    const record={id,kind,x,y,value:kinds[kind].value};
    nodes.set(id,record);
    return record;
  }
  node('synth','synth',24,32);
  node('backing','backing',24,110);
  node('scene','scene',24,214);
  node('master','master',624,64);
  node('screen','screen',624,214);

  function routeVisual() {
    const effects=[];
    let target=links.get('scene');
    while(target&&target!=='screen'){
      effects.push(nodes.get(target));
      target=links.get(target);
    }
    onVisual(target==='screen',effects);
  }

  function setParam(record) {
    const item=audioNodes.get(record.id);
    if(!item)return;
    const t=engine.audio.currentTime;
    if(record.kind==='filter')item.output.frequency.setTargetAtTime(record.value,t,.018);
    if(record.kind==='space')item.delay.delayTime.setTargetAtTime(record.value/1000,t,.025);
    if(record.kind==='drive'){
      const curve=new Float32Array(256);
      for(let i=0;i<curve.length;i++){
        const x=i/(curve.length-1)*2-1;
        curve[i]=Math.tanh(record.value*x)/Math.tanh(record.value);
      }
      item.output.curve=curve;
    }
  }

  function getAudio(record) {
    if(audioNodes.has(record.id))return audioNodes.get(record.id);
    const {audio,terminals}=engine;
    let item;
    if(terminals[record.id])item={input:terminals[record.id],output:terminals[record.id]};
    else if(record.kind==='filter'){
      const filter=audio.createBiquadFilter();
      item={input:filter,output:filter};
    } else if(record.kind==='drive'){
      const shaper=audio.createWaveShaper();
      shaper.oversample='2x';
      item={input:shaper,output:shaper};
    } else if(record.kind==='space'){
      const input=audio.createGain(), output=audio.createGain();
      const delay=audio.createDelay(), wet=audio.createGain(), feedback=audio.createGain();
      wet.gain.value=.37;feedback.gain.value=.34;
      input.connect(output);
      input.connect(delay).connect(wet).connect(output);
      delay.connect(feedback).connect(delay);
      item={input,output,delay};
    } else {
      const gain=audio.createGain();
      gain.gain.value=(record.value??65)/100;
      item={input:gain,output:gain};
    }
    audioNodes.set(record.id,item);
    setParam(record);
    return item;
  }

  let wired=[];
  function routeAudio() {
    if(!engine)return;
    for(const [output,input] of wired)output.disconnect(input);
    wired=[];
    for(const [from,to] of links){
      const source=nodes.get(from), target=nodes.get(to);
      if(kinds[source.kind].signal!=='audio')continue;
      const {output}=getAudio(source), {input}=getAudio(target);
      output.connect(input);
      wired.push([output,input]);
    }
  }
  function route(){routeAudio();routeVisual();drawWires();}

  function connect(from,to) {
    const a=kinds[nodes.get(from).kind],b=kinds[nodes.get(to).kind];
    if(a.signal!==b.signal||a.sink||b.source){
      status.textContent='ต่อ OUT ไป IN ของสัญญาณชนิดเดียวกัน';
      return;
    }
    for(let next=to;next;next=links.get(next)){
      if(next===from){status.textContent='ต่อสายวนกลับไม่ได้';return;}
    }
    links.set(from,to);
    status.textContent=a.label+' → '+b.label;
    route();
  }
  function disconnect(id){
    if(!links.delete(id))return;
    status.textContent='ถอดสาย '+kinds[nodes.get(id).kind].label;
    route();
  }
  function position(element) {
    const {left,top}=element.getBoundingClientRect(), frame=board.getBoundingClientRect();
    return {x:left-frame.left+element.offsetWidth/2,y:top-frame.top+element.offsetHeight/2};
  }
  function wire(a,b,signal,from) {
    const path=document.createElementNS('http://www.w3.org/2000/svg','path');
    const bend=Math.max(26,Math.abs(b.x-a.x)*.4);
    path.setAttribute('d',`M ${a.x} ${a.y} C ${a.x+bend} ${a.y}, ${b.x-bend} ${b.y}, ${b.x} ${b.y}`);
    path.setAttribute('class','wire '+signal);
    if(from){
      path.classList.add('removable');
      path.addEventListener('click',()=>disconnect(from));
      const title=document.createElementNS(path.namespaceURI,'title');
      title.textContent='คลิกเพื่อถอดสาย';
      path.append(title);
    }
    svg.append(path);
  }
  function drawWires() {
    svg.replaceChildren();
    for(const [from,to] of links)wire(position(ports.get(from).out),position(ports.get(to).in),kinds[nodes.get(from).kind].signal,from);
    if(drag?.type==='wire'&&drag.moved)wire(position(ports.get(drag.id).out),drag.point,kinds[nodes.get(drag.id).kind].signal);
  }
  function selectOutput(id) {
    if(selected)ports.get(selected)?.out.classList.remove('armed');
    selected=id;
    if(id)ports.get(id).out.classList.add('armed');
  }
  function addPort(card,record,side) {
    const button=document.createElement('button');
    button.type='button';
    button.className='patch-port '+side;
    button.title=side==='out'?'ลากไปที่ IN · คลิกขวาเพื่อถอดสาย':'รับสัญญาณ';
    button.setAttribute('aria-label',kinds[record.kind].label+' '+side.toUpperCase());
    button.dataset[side]=record.id;
    if(side==='out'){
      button.addEventListener('pointerdown',event=>{
        if(event.button!==0)return;
        drag={type:'wire',id:record.id,pointer:event.pointerId,moved:false};
        button.setPointerCapture(event.pointerId);
      });
      button.addEventListener('click',()=>selectOutput(record.id));
      button.addEventListener('contextmenu',event=>{event.preventDefault();disconnect(record.id);});
      button.addEventListener('keydown',event=>{if(event.key==='Delete'||event.key==='Backspace')disconnect(record.id);});
    } else button.addEventListener('click',()=>{if(selected){connect(selected,record.id);selectOutput(null);}});
    card.append(button);
    return button;
  }

  function mount(record) {
    const kind=kinds[record.kind], card=document.createElement('article');
    card.className='patch-node '+kind.signal;
    card.dataset.node=record.id;
    card.style.left=record.x+'px';card.style.top=record.y+'px';
    const title=document.createElement('strong');
    title.textContent=kind.label;
    card.append(title);
    title.addEventListener('pointerdown',event=>{
      if(event.button!==0)return;
      drag={type:'node',id:record.id,pointer:event.pointerId,card,x:event.clientX-record.x,y:event.clientY-record.y};
      title.setPointerCapture(event.pointerId);
    });
    ports.set(record.id,{
      in:kind.source?null:addPort(card,record,'in'),
      out:kind.sink?null:addPort(card,record,'out')
    });
    if(kind.preset){
      const fire=document.createElement('button');
      fire.type='button';
      fire.textContent='▶ ยิงเสียง';
      fire.addEventListener('click',async()=>{
        const active=prepare();
        if(!active)return;
        try{
          const buffer=await createSample(active.audio,kind.preset);
          if(!nodes.has(record.id))return;
          const sample=active.audio.createBufferSource();
          sample.buffer=buffer;
          sample.connect(getAudio(record).input);
          sample.start();
        } catch {status.textContent='เล่นเสียง '+kind.label+' ไม่ได้';}
      });
      card.append(fire);
    }
    if(kind.value!==undefined||kind.preset){
      const parameter=document.createElement('input'),label=document.createElement('label');
      parameter.type='range';
      parameter.min=kind.min??0;parameter.max=kind.max??100;
      record.value??=65;
      parameter.value=record.value;
      parameter.setAttribute('aria-label',kind.label+' '+(kind.unit||'volume'));
      const update=()=>{label.textContent=record.value+' '+(kind.unit||'%');};
      parameter.addEventListener('input',()=>{
        record.value=Number(parameter.value);update();
        if(kind.preset&&audioNodes.has(record.id)){
          audioNodes.get(record.id).output.gain.setTargetAtTime(record.value/100,engine.audio.currentTime,.02);
        }
        setParam(record);routeVisual();
      });
      update();
      card.append(parameter,label);
    }
    if(!kind.source&&!kind.sink||kind.preset){
      const remove=document.createElement('button');
      remove.type='button';remove.className='patch-remove';remove.textContent='×';
      remove.setAttribute('aria-label','ลบ '+kind.label);
      remove.addEventListener('click',()=>{
        if(selected===record.id)selectOutput(null);
        nodes.delete(record.id);links.delete(record.id);
        for(const [from,to] of links)if(to===record.id)links.delete(from);
        ports.delete(record.id);card.remove();
        route();
        audioNodes.delete(record.id);
      });
      card.append(remove);
    }
    board.append(card);
  }
  board.addEventListener('pointermove',event=>{
    if(drag?.pointer!==event.pointerId)return;
    const frame=board.getBoundingClientRect();
    if(drag.type==='node'){
      const record=nodes.get(drag.id);
      record.x=Math.max(16,Math.min(board.clientWidth-148,event.clientX-drag.x));
      record.y=Math.max(12,Math.min(board.clientHeight-132,event.clientY-drag.y));
      drag.card.style.left=record.x+'px';drag.card.style.top=record.y+'px';
    } else {
      drag.moved=true;
      drag.point={x:event.clientX-frame.left,y:event.clientY-frame.top};
    }
    drawWires();
  });
  board.addEventListener('pointerup',event=>{
    if(drag?.pointer!==event.pointerId)return;
    if(drag.type==='wire'&&drag.moved){
      const target=document.elementFromPoint(event.clientX,event.clientY)?.dataset.in;
      if(target)connect(drag.id,target);
    }
    drag=null;drawWires();
  });
  board.addEventListener('pointercancel',()=>{drag=null;drawWires();});
  for(const record of nodes.values())mount(record);
  new ResizeObserver(drawWires).observe(board);
  add.addEventListener('click',()=>{
    const i=serial++;
    const record=node('extra-'+i,menu.value,216+(i%2)*184,24+Math.floor(i/2)*112);
    board.style.height=Math.max(496,record.y+150)+'px';
    mount(record);drawWires();
    status.textContent='เพิ่ม '+kinds[record.kind].label+' แล้ว · ต่อสายเพื่อเปิดใช้งาน';
    board.parentElement.scrollTop=Math.max(0,record.y-36);
  });
  route();
  return {attachAudio(audio,terminals){engine={audio,terminals};routeAudio();}};
}
