export function createSketch() {
  const strokes=[];
  let current;
  return {
    draw(x,y,down) {
      if(!down){current=null;return;}
      if(!current){
        if(strokes.length===24)strokes.shift();
        current=[];
        strokes.push(current);
      }
      const last=current.at(-1);
      if(current.length<600&&(!last||Math.hypot(x-last.x,y-last.y)>.003))current.push({x,y});
    },
    clear(){strokes.length=0;current=null;},
    get strokes(){return strokes;},
    at(x){
      for(let s=strokes.length-1;s>=0;s--){
        const points=strokes[s];
        for(let i=points.length-1;i>0;i--){
          const a=points[i-1],b=points[i],dx=b.x-a.x;
          if(Math.abs(dx)<.001)continue;
          const t=(x-a.x)/dx;
          if(t>=0&&t<=1)return a.y+(b.y-a.y)*t;
        }
      }
      return null;
    }
  };
}

export function sketchNote(y,count) {
  return Math.min(count-1,Math.max(0,Math.floor((1-y)*count)));
}
