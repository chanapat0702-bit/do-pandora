const button=document.querySelector('#fullscreen');
button.addEventListener('click',async()=>{
  try {await document.documentElement.requestFullscreen();}
  catch {button.textContent='ใช้โหมดเต็มจอของเบราว์เซอร์';}
});
