// A procedural point cloud in world coordinates, projected through a moving camera.
const palette=['#3f4162','#52537d','#385e70','#56547f','#289ca2','#6fe9da','#9060a7','#d495e4','#dc8f62','#ffe3ac','#b5fff2'];
const groups=palette.map(()=>[]);
let seed=7283;
function random() {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
}
const between=(a,b)=>a+(b-a)*random();

function dot(x,y,z,color,size=1,drift=0) {
  groups[color].push([x,y,z,size,drift]);
}

for(let i=0;i<3000;i++){
  const z=between(3,85), x=between(-35,35);
  if(Math.abs(x)<1.2+z*.085&&random()<.8)continue;
  const height=Math.sin(x*.45+z*.15)*.28+Math.cos(z*.32)*.4+Math.max(0,Math.abs(x)-4)*.035;
  dot(x,height,z,random()<.12?4:random()<.52?2:0,between(.55,1.45));
}

for(let i=0;i<25;i++){
  const x=(i%2?1:-1)*between(3.2,21), z=i<4?between(6,15):between(12,72);
  const height=between(5,17), girth=between(.27,1.35);
  const lean=between(-1.6,1.6);
  for(let j=0;j<230;j++){
    const t=random(),a=between(0,Math.PI*2);
    const r=girth*(1.12-t*.8)+.32*Math.exp(-t*16);
    dot(x+Math.cos(a)*r+t*lean,t*height,z+Math.sin(a)*r,j%7===0?4:j%3===0?1:2,between(.55,1.35));
  }
  for(let j=0;j<125;j++){
    const a=between(0,Math.PI*2),r=between(0,4.3);
    dot(x+lean+Math.cos(a)*r,height+Math.sin(r)*1.25+between(-1.5,.8),z+Math.sin(a)*r,j%10===0?5:j%2===0?3:2,1);
  }
  for(let j=0;j<63;j++){
    const t=random(), branch=Math.floor(random()*3)-1;
    dot(x+lean+branch*2.2+Math.sin(t*7)*.2,height-t*height*.57,z+t*.9,j%9===0?5:4,.8);
  }
}

for(let i=0;i<22;i++){
  const x=(i%2===0?-1:1)*between(1.8,11),z=between(5,42);
  const radius=between(.35,1.65),height=radius*1.4;
  const bright=i%4===0?8:i%3===0?7:5;
  for(let j=0;j<104;j++){
    const a=between(0,Math.PI*2),r=Math.sqrt(random())*radius;
    dot(x+Math.cos(a)*r,height+.58*radius*(1-(r/radius)**2),z+Math.sin(a)*r,
      j%7===0?10:j%3===0?bright:bright===8?6:4,between(.65,1.35));
  }
  for(let j=0;j<27;j++){
    const y=between(0,height);
    dot(x+.14*Math.sin(y*3)+between(-.078,.078),y,z+between(-.08,.08),j%5===0?bright:3,.8);
  }
}

for(const [x,y,z,width] of [[-8,10,32,4],[9,12,41,5],[2,12,55,5.5],[-13,15,62,5]]){
  for(let j=0;j<530;j++){
    const a=between(0,Math.PI*2),r=Math.sqrt(random()),depth=random();
    const px=x+Math.cos(a)*width*r*(1-depth*.62);
    const py=y-depth*width*1.26+.38*Math.sin(px*3+z);
    const pz=z+Math.sin(a)*width*r;
    dot(px,py,pz,depth<.16?(j%4===0?5:4):(j%2===0?0:3),between(.65,1.4));
    if(j%25===0)dot(px,py-depth*5,pz,7,.9);
  }
}
// A distant gas giant and a warm thread of spores along the forest floor.
for(let i=0;i<920;i++){
  const dx=between(-1,1),dy=between(-1,1);
  const disk=dx*dx+dy*dy;
  if(disk>1)continue;
  const band=Math.sin(dy*21+dx*2.2);
  dot(14+dx*9,17+dy*9,70+Math.sqrt(1-disk)*4,band>.3?6:band<-.48?8:3,between(.85,1.55));
}
for(let i=0;i<1300;i++){
  const z=between(4,74),side=i%2===0?-1:1;
  const x=side*(1.6+Math.sqrt(z)*.22)+between(-.7,.7);
  const y=between(-.19,.22)+Math.sin(z*.46)*.20;
  dot(x,y,z,i%16===0?9:i%8===0?7:2,between(.53,1.35));
}
for(let i=0;i<360;i++)dot(between(-23,23),between(.35,13),between(4,75),[5,7,8,9,10][i%5],between(.6,1.5),between(.3,1));

export function drawPandora(c,w,h,t,point,interactive,hit,reduced) {
  const centerX=w*.5, horizon=h*.48;
  const glow=c.createRadialGradient(centerX,horizon,6,centerX,horizon,Math.max(w,h)*.69);
  glow.addColorStop(0,'#23304e');
  glow.addColorStop(.38,'#101728');
  glow.addColorStop(1,'#080712');
  c.fillStyle=glow;
  c.fillRect(0,0,w,h);
  const cursorX=point.x*w,cursorY=point.y*h;
  const shiftX=(interactive?point.x-.5:0)*3.8+Math.sin(t*.25)*.45;
  const shiftY=(interactive?point.y-.5:0)*1.55;
  const lens=Math.min(w*.9,h*1.33), eye=2.65;
  const traveling=reduced?0:(1+Math.sin(t*.28))*1.1;
  for(const [band,cloud] of groups.entries()){
    c.fillStyle=palette[band];
    for(const [x,y,z,size,drift] of cloud){
      const depth=z-traveling;
      const scale=lens/depth;
      const px=centerX+(x-shiftX+Math.sin(t+z)*drift*.6)*scale;
      const py=horizon+(eye+shiftY-y-Math.cos(t*.9+x)*drift*.42)*scale;
      if(px<0||px>w||py<0||py>h)continue;
      const near=interactive&&band>=4&&Math.abs(px-cursorX)<w*.16&&Math.abs(py-cursorY)<h*.23;
      const pulse=near?hit+.25:0;
      const width=Math.min(4.2, .33+scale*.024*size+drift*.8+pulse*1.75);
      c.globalAlpha=Math.min(1,(.34+14/depth)*(band<4 ? .62 : .96)+pulse*.6);
      c.fillRect(px,py,width,width);
    }
  }
  c.globalAlpha=1;
  if(interactive&&hit>.04){
    const radius=Math.min(w,h)*(.065+(1-hit)*.18);
    for(let i=0;i<72;i++){
      const angle=i*Math.PI/36;
      const x=cursorX+Math.cos(angle)*radius,y=cursorY+Math.sin(angle)*radius*.65;
      c.fillStyle=i%3===0?'#ecb7ff':'#8dffe6';
      c.globalAlpha=hit*.8;
      c.fillRect(x,y,1.4+hit*1.8,1.4+hit*1.8);
    }
    c.globalAlpha=1;
  }
}
