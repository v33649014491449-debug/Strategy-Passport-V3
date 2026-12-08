function setup(canvas){
 const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return null;
 const d=Math.min(devicePixelRatio||1,2);
 if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}
 const c=canvas.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);return {c,w,h};
}
const points=[[],[[.5,.5]],[[.27,.27],[.73,.73]],[[.25,.25],[.5,.5],[.75,.75]],[[.27,.27],[.73,.27],[.27,.73],[.73,.73]],[[.25,.25],[.75,.25],[.5,.5],[.25,.75],[.75,.75]],[[.27,.22],[.73,.22],[.27,.5],[.73,.5],[.27,.78],[.73,.78]]];
export function drawDie(canvas,face){
 const view=setup(canvas);if(!view)return;const {c,w,h}=view;
 c.translate(w/2,h*.54);const s=Math.min(w/150,h/130);c.scale(s,s);
 c.strokeStyle='#b5933e36';c.lineWidth=.8;
 for(let i=0;i<3;i++){c.beginPath();c.ellipse(0,35,47+i*10,15+i*3,-.13,0,Math.PI*2);c.stroke()}
 const top=[-46,-26],u=[49,-22],v=[43,22],z=[-2,53];
 function side(o,a,b,colors,dots,pip){
  c.save();c.transform(a[0],a[1],b[0],b[1],o[0],o[1]);
  const g=c.createLinearGradient(0,0,.8,1);g.addColorStop(0,colors[0]);g.addColorStop(1,colors[1]);
  c.fillStyle=g;c.strokeStyle='#f4cf72';c.lineWidth=.021;c.lineJoin='round';c.beginPath();c.roundRect(.02,.02,.96,.96,.075);c.fill();c.stroke();
  c.strokeStyle='#ffedb45c';c.lineWidth=.009;c.strokeRect(.065,.065,.87,.87);
  c.fillStyle=pip;for(const [x,y] of points[dots]){c.beginPath();c.arc(x,y,.076,0,Math.PI*2);c.fill()}
  c.restore();
 }
 side(top,v,z,['#b5842a','#77501c'],2,'#3c2b17');
 side([top[0]+v[0],top[1]+v[1]],u,z,['#c49b46','#8d6527'],3,'#483418');
 side(top,u,v,['#ffdf83','#deb453'],face??0,'#46341c');
}
export function drawPrice(canvas,data){
 const view=setup(canvas);if(!view)return;const {c,w,h}=view;
 const pad={l:12,r:67,t:13,b:22};
 const left=pad.l,right=w-pad.r,top=pad.t,bottom=h-pad.b;
 c.font='11px Consolas,monospace';c.textBaseline='middle';c.lineWidth=1;
 if(!data.length)return;
 const vals=data.map(x=>x[1]);let lo=Math.min(...vals),hi=Math.max(...vals);
 const space=Math.max((hi-lo)*.12,.15);lo-=space;hi+=space;
 const t0=data[0][0],t1=Math.max(t0+1,data.at(-1)[0]);
 const x=t=>left+(t-t0)/(t1-t0)*(right-left);
 const y=v=>top+(hi-v)/(hi-lo)*(bottom-top);
 for(let i=0;i<4;i++){
  const yy=top+i*(bottom-top)/3;c.strokeStyle='#2a3038';c.beginPath();c.moveTo(left,yy);c.lineTo(right,yy);c.stroke();c.fillStyle='#919ba8';c.fillText((hi-(hi-lo)*i/3).toFixed(2),right+7,yy);
  const xx=left+i*(right-left)/3;c.strokeStyle='#20262d';c.beginPath();c.moveTo(xx,top);c.lineTo(xx,bottom);c.stroke();c.fillStyle='#939da9';c.fillText(new Date(t0+(t1-t0)*i/3).toISOString().slice(11,19),Math.max(left,Math.min(right-43,xx-16)),h-10);
 }
 const path=new Path2D();data.forEach(([t,p],i)=>{if(i===0)path.moveTo(x(t),y(p));else path.lineTo(x(t),y(p))});
 const fill=new Path2D(path);fill.lineTo(right,bottom);fill.lineTo(left,bottom);fill.closePath();
 const grad=c.createLinearGradient(0,top,0,bottom);grad.addColorStop(0,'#f1bd373d');grad.addColorStop(1,'#f1bd3701');
 c.fillStyle=grad;c.fill(fill);c.strokeStyle='#edc44d';c.lineWidth=2;c.stroke(path);
 const tail=data.at(-1);c.fillStyle='#ffe312';c.beginPath();c.arc(x(tail[0]),y(tail[1]),3,0,Math.PI*2);c.fill();
}

