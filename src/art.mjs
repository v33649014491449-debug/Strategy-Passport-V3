// Original engraved passport illustration, redrawn at the displayed pixel density.
export function drawPassport(canvas) {
  const draw = () => {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w || !h) return;
    const d=Math.min(window.devicePixelRatio||1,2);
    canvas.width=w*d; canvas.height=h*d;
    const c=canvas.getContext('2d'); c.scale(d,d);
    c.translate(w*.54,h*.53);
    const scale=Math.min(w/420,h/180);
    c.scale(scale,scale);
    function line(x1,y1,x2,y2,color,width=1) {
      c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.strokeStyle=color;c.lineWidth=width;c.stroke();
    }
    for(let i=-15;i<14;i++) {
      line(i*25-150,130,i*25+80,-130,'#c6a95012');
      line(i*35+80,130,i*35-165,-130,'#c6a9500c');
    }
    for (let i=0;i<4;i++) {
      c.beginPath();c.ellipse(5,13,140+i*26,46+i*13,-.19,0,Math.PI*2);
      c.strokeStyle=i%2?'#c7a65a38':'#eacc7424';c.setLineDash(i%2?[3,6]:[]);c.stroke();
    }
    c.setLineDash([]);
    for(const [x,y] of [[-151,-35],[148,31],[-117,66],[100,-70]]){line(x-3,y,x+3,y,'#d2b665');line(x,y-3,x,y+3,'#d2b665')}
    c.rotate(-.18); c.transform(1,.035,-.12,.91,0,0);
    function rect(x,y,bw,bh,r,fill,stroke) {
      c.beginPath();c.roundRect(x,y,bw,bh,r);if(fill){c.fillStyle=fill;c.fill()}
      if(stroke){c.lineWidth=.9;c.strokeStyle=stroke;c.stroke()}
    }
    c.save();c.rotate(.13);rect(-64,-65,130,156,8,'#231f17','#84703d');
    for(let i=0;i<4;i++)line(-62,81+i,64,81+i,'#ad955650');c.restore();
    const gradient=c.createLinearGradient(-80,-85,75,81);
    gradient.addColorStop(0,'#796131');gradient.addColorStop(.19,'#3d3824');gradient.addColorStop(.53,'#423b24');gradient.addColorStop(1,'#282820');
    c.shadowColor='#000a';c.shadowBlur=12;c.shadowOffsetY=7;rect(-76,-83,148,166,8,gradient,'#d0b471');c.shadowBlur=0;c.shadowOffsetY=0;
    rect(-69,-76,134,152,5,null,'#bda25d99');line(-65,-75,-65,74,'#d2ae5d55');
    for(let i=0;i<53;i++){const x=-62+i*2.35;line(x,-71,x+4,69,'#eed49307')}
    const gold=c.createLinearGradient(-60,-26,60,30);gold.addColorStop(0,'#b58d49');gold.addColorStop(.38,'#f9e4a3');gold.addColorStop(.75,'#c49a50');gold.addColorStop(1,'#ead197');
    c.fillStyle=gold;c.textAlign='center';c.font='bold 9px Consolas';c.fillText('STRATEGY',0,-54);c.font='bold 16px Georgia';c.fillText('PASSPORT',0,-38);
    c.strokeStyle=gold;c.lineWidth=1.3;
    function ellipse(rx,ry,rot=0){c.beginPath();c.ellipse(0,1,rx,ry,rot,0,Math.PI*2);c.stroke()}
    ellipse(27,27);ellipse(12,27,-.24);ellipse(22,27,-.24);ellipse(27,9,-.24);ellipse(27,19,-.24);
    c.beginPath();c.ellipse(0,1,38,10,-.48,0,Math.PI*2);c.stroke();
    c.fillStyle=gold;c.font='bold 9px Consolas';c.fillText('AGENT ID',0,48);
    rect(-11,56,22,13,2,null,'#d4b974');line(-11,62,11,62,'#d4b974');
    c.beginPath();c.arc(0,62,3,0,Math.PI*2);c.fillStyle='#51452b';c.fill();c.stroke();
  };
  new ResizeObserver(draw).observe(canvas);draw();
}

