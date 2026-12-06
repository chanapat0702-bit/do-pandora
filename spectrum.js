export function createSpectrum(audio) {
  const input=audio.createAnalyser();
  input.fftSize=1024;
  input.smoothingTimeConstant=.56;
  const bins=new Uint8Array(input.frequencyBinCount);
  const wave=new Uint8Array(input.fftSize);
  const ranges=Array.from({length:33},(_,i)=>
    Math.max(1,Math.min(bins.length,Math.round(55*180**(i/32)*input.fftSize/audio.sampleRate))));
  return {
    input,
    draw(canvas,width,height,accent,reduced,response=1) {
      input.getByteFrequencyData(bins);
      input.getByteTimeDomainData(wave);
      const baseline=height-37;
      const step=width/32;
      let energy=0;
      for(let band=0;band<32;band++){
        let peak=bins[ranges[band]];
        for(let i=ranges[band]+1;i<ranges[band+1];i++)peak=Math.max(peak,bins[i]);
        const level=(peak/255)**2;
        energy=Math.max(energy,level);
        const size=Math.min(1.4,level*response)*height*(reduced ? .16:.48);
        canvas.fillStyle=band%3===0?accent+'72':accent+'3a';
        canvas.fillRect(band*step+2,baseline-size,Math.max(1,step-4),size);
      }
      if(!reduced && energy*response>.025){
        canvas.beginPath();
        for(let i=0;i<128;i++){
          const y=height*.52+(wave[i*4]-128)*height*.011*response;
          if(i===0)canvas.moveTo(0,y);
          else canvas.lineTo(i*width/127,y);
        }
        canvas.strokeStyle=accent+'9a';
        canvas.lineWidth=1.5;
        canvas.stroke();
      }
      return energy;
    }
  };
}
