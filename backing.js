const patterns={
  pulse:{bpm:128,kicks:[0,4,8,12],snare:[4,12],hats:[2,6,10,14],bass:[0,48,55,48]},
  drift:{bpm:92,kicks:[0,7,10],snare:[8],hats:[2,5,8,11,14],bass:[0,48,52,55]}
};

function synthesizeLoop(audio,style) {
  const {bpm,kicks,snare,hats,bass}=patterns[style];
  const rate=22050, step=60/bpm/4;
  const buffer=audio.createBuffer(1,Math.round(rate*step*16),rate);
  const channel=buffer.getChannelData(0);
  function write(beat,duration,voice) {
    const start=Math.round(beat*step*rate);
    const count=Math.min(Math.round(duration*rate),channel.length-start);
    for(let i=0;i<count;i++)channel[start+i]+=voice(i/rate)*(1-i/count);
  }
  const turn=2*Math.PI;
  for(const beat of kicks)write(beat,.28,t=>.56*Math.sin(turn*(49*t+4*(1-Math.exp(-t*34))))*Math.exp(-t*9));
  for(const beat of snare)write(beat,.14,t=>.22*(Math.random()*2-1)*Math.exp(-t*23));
  for(const beat of hats)write(beat,.06,t=>.12*(Math.random()*2-1)*Math.sin(turn*6600*t)*Math.exp(-t*58));
  for(const [i,note] of bass.entries()){
    if(!note)continue;
    const frequency=440*2**((note-69)/12);
    write(i*4,step*3.6,t=>.23*Math.sin(turn*frequency*t)*Math.min(1,t*120));
  }
  return buffer;
}

export function setupBacking({prepare,select,button,file,volume,status}) {
  let source, gain, ownTrack, context, request=0;
  const loops=new Map();
  const setVolume=()=>{if(gain)gain.gain.setTargetAtTime(Number(volume.value)*.003,context.currentTime,.02);};
  volume.addEventListener('input',setVolume);
  function stop() {
    if(source){source.stop();source.disconnect();source=null;}
    button.textContent='▶ เล่นแทร็ก';
    button.setAttribute('aria-pressed','false');
  }
  function start() {
    const engine=prepare();
    if(!engine)return;
    const {audio,output}=engine;
    context=audio;
    if(!gain){gain=audio.createGain();gain.connect(output);setVolume();}
    const style=select.value;
    let buffer=ownTrack;
    if(style!=='file'){
      if(!loops.has(style))loops.set(style,synthesizeLoop(audio,style));
      buffer=loops.get(style);
    }
    if(!buffer)return;
    source=audio.createBufferSource();
    source.buffer=buffer;
    source.loop=true;
    source.connect(gain);
    source.start();
    button.textContent='■ หยุดแทร็ก';
    button.setAttribute('aria-pressed','true');
  }
  button.addEventListener('click',()=>source?stop():start());
  select.addEventListener('change',()=>{
    if(source){stop();start();}
  });
  file.addEventListener('change',async()=>{
    const clip=file.files[0];
    if(!clip)return;
    const current=++request;
    const engine=prepare();
    if(!engine)return;
    status.textContent='กำลังเปิดไฟล์';
    try {
      const decoded=await engine.audio.decodeAudioData(await clip.arrayBuffer());
      if(current!==request)return;
      ownTrack=decoded;
      select.querySelector('[value=file]').disabled=false;
      select.value='file';
      status.textContent=clip.name;
      if(source){stop();start();}
    } catch {
      if(current===request)status.textContent='เปิดไฟล์เสียงนี้ไม่ได้';
    } finally {
      if(current===request)file.value='';
    }
  });
}
