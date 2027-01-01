/* PowerBA Bklit catalog: real bklit registry components (bklit-src/, MIT)
   render every catalog chart; canvas code below remains for the PowerBA
   globe, the effects, and as fallback. Animated, dark/light aware.
   Data shape: {months:[[label,revenue,invoice,qty]], cats:[[name,value]],
   dests:[[code,value]], destNames:{code:name},
   combo?:[{label,revenue,invoice,qty,cat4,cat7,cat8,other}]}.
   combo is the real month x category cross-tab; sankey/sunburst/heatmap
   read it when present instead of splitting by share. */
(function(){
'use strict';
const PAL=['#118dff','#12b5a5','#ff8a3d','#7c5cff','#e5488c','#f5b301','#22a06b','#4cc3ff','#8d6e63','#90a4ae'];
/* Design variants: every chart ships many designs, not one. */
const VARIANTS=[
 ['Default',PAL,''],
 ['Ocean',['#0369a1','#0284c7','#38bdf8','#2dd4bf','#0d9488','#155e75','#67e8f9','#2563eb','#0891b2','#7dd3fc'],'#f0f9ff'],
 ['Sunset',['#f97316','#ef4444','#f59e0b','#ec4899','#8b5cf6','#facc15','#fb7185','#ea580c','#a855f7','#fda4af'],'#fff7ed'],
 ['Forest',['#166534','#16a34a','#65a30d','#0d9488','#a3e635','#15803d','#84cc16','#134e4a','#4ade80','#365314'],'#f0fdf4'],
 ['Neon',['#22d3ee','#a3e635','#f0abfc','#facc15','#fb7185','#34d399','#818cf8','#f472b6','#38bdf8','#e879f9'],'#09090b'],
 ['Pastel',['#93c5fd','#6ee7b7','#fcd34d','#c4b5fd','#f9a8d4','#fca5a5','#a5b4fc','#5eead4','#fde68a','#d8b4fe'],'#fdf4ff'],
 ['Mono',['#18181b','#3f3f46','#52525b','#71717a','#a1a1aa','#27272a','#404040','#737373','#d4d4d8','#171717'],'#fafafa'],
 ['IBCS',['#404040','#808080','#b0b0b0','#d0d0d0','#e5484d','#16a34a','#606060','#989898','#c8c8c8','#282828'],'#ffffff']];
const DESIGNS={
 area:['Gradient','Solid','Step','Dots','Glow','Minimal'],
 bar:['Rounded','Sharp','Lollipop','Pattern','Horizontal','Glow'],
 line:['Smooth','Step','Dots','Dashed','Glow','Minimal'],
 composed:['Bar + Line','Area + Line','Stacked','Dual Axis','Glow'],
 sparkline:['Area','Line','Bars','Dots','Glow'],
 gauge:['Notches','Needle','Triangle','Polygon','Solid Arc','Sector','Progress Ring','Zones','Dots','Gradient','Pattern','Semicircle','Linear'],
 pie:['Donut','Pie','Exploded','Pattern','Glow','Labels','Rose'],
 ring:['Round','Square','Thin','Thick','Glow'],
 radial:['Bars','Dots','Lines','Glow'],
 radar:['Filled','Outline','Dots','Glow'],
 funnel:['Rounded','Sharp','Trapezoid','Outline'],
 waterfall:['Rounded','Sharp','Outline','Glow'],
 boxplot:['Filled','Outline','Dots','Horizontal'],
 candlestick:['Solid','Hollow','Glow','Minimal'],
 scatter:['Bubble','Dots','Ring','Glow'],
 heatmap:['Rounded','Sharp','Dots','Mono'],
 gantt:['Rounded','Sharp','Progress','Milestone'],
 sankey:['Curved','Straight','Glow','Mono'],
 sunburst:['Two Ring','One Ring','Exploded','Glow'],
 choropleth:['Blue','Teal','Mono','Hatch'],
 globe:['PowerBA','Mono','Glow'],globebklit:['Bklit','Mono','Glow'],
 live:['Area','Line','Glow'],particle:['Particles','Trail','Glow'],
 profitloss:['Line','Bars','Glow'],
 treemap:['Squarified','Strip','Glow','Mono'],
 chord:['Ribbons','Glow','Mono'],network:['Force','Glow','Mono'],
 parallel:['Lines','Glow','Mono'],stream:['Stacked','Glow','Mono'],
 horizon:['Bands','Glow','Mono'],ridge:['Rows','Glow','Mono'],
 rose:['Rose','Glow','Mono'],lollipop:['Lollipop','Glow','Mono'],
 kpi:['Sparkline','Bars','Progress'],
 matrix:['Heat','Plain','Mono'],table:['Banded','Plain','Mono']};
const designsFor=t=>DESIGNS[t]||['Default','Glow','Mono'];
const TYPES=[
 ['area','Area Chart'],['bar','Bar Chart'],['boxplot','Box Plot Chart'],
 ['candlestick','Candlestick Chart'],['choropleth','Choropleth Chart'],
 ['composed','Composed Chart'],['funnel','Funnel Chart'],['gantt','Gantt Chart'],
 ['gauge','Gauge'],['globe','Globe Chart PowerBA'],['globebklit','Globe Chart Bklit'],['heatmap','Heatmap Chart'],
 ['line','Line Chart'],['live','Live Line Chart'],['particle','Particle Line'],
 ['pie','Pie Chart'],['profitloss','Profit/Loss Line'],['radar','Radar Chart'],
 ['radial','Radial Chart'],['ring','Ring Chart'],['sankey','Sankey Chart'],
 ['scatter','Scatter Chart'],['sparkline','Sparkline'],['sunburst','Sunburst Chart'],
 ['waterfall','Waterfall Chart'],['matrix','Matrix'],['table','Table']];
const compact=v=>Math.abs(v)>=1e12?(v/1e12).toFixed(2)+'T':Math.abs(v)>=1e9?(v/1e9).toFixed(1)+'B':
 Math.abs(v)>=1e6?(v/1e6).toFixed(1)+'M':Math.abs(v)>=1e3?(v/1e3).toFixed(1)+'K':String(Math.round(v));
/* Centre counters tick through intermediate values like the KPI
   count-up: one extra decimal so 1.56T visibly passes 0.42T, 1.03T
   instead of jumping in coarse 0.1B steps. */
const compactFine=v=>Math.abs(v)>=1e12?(v/1e12).toFixed(2)+'T':Math.abs(v)>=1e9?(v/1e9).toFixed(2)+'B':
 Math.abs(v)>=1e6?(v/1e6).toFixed(2)+'M':Math.abs(v)>=1e3?(v/1e3).toFixed(1)+'K':String(Math.round(v));
/* Plain place name, never "OMN \u00b7 Oman": strip a code prefix if a
   data source ever supplies one, prefer destNames, then geo label. */
const plainName=(d,code,label)=>{
 const raw=(d&&d.destNames&&d.destNames[code])||label||code||'';
 return String(raw).replace(/^[A-Z]{2,3}\s*[\u00b7|\-]\s*/,'')};
const dark=()=>document.documentElement.dataset.theme==='dark';
const ink=d=>(d&&d.variant==='Neon')||dark()?'#e4e4e7':'#173f5f', mut=d=>(d&&d.variant==='Neon')||dark()?'#a1a1aa':'#64748b',
 gridC=()=>dark()?'rgba(255,255,255,.09)':'rgba(23,63,95,.09)';
const timers=new WeakMap();
function cleanup(el){const t=timers.get(el);if(t){t.forEach(x=>{cancelAnimationFrame(x);clearInterval(x)});timers.delete(el)}}
function track(el,id){if(!timers.has(el))timers.set(el,[]);timers.get(el).push(id);return id}
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
/* Offscreen cards must not burn CPU: rAF/interval loops check this and
   skip drawing (the frame callback itself stays cheap). */
const nearViewport=el=>{if(!el.isConnected)return false;
 const r=el.getBoundingClientRect();
 return r.bottom>-240&&r.top<innerHeight+240&&r.right>0&&r.left<innerWidth};

/* world geometry, shared by globe + choropleth */
let worldP=null;
function world(){if(!worldP)worldP=fetch('/assets/world.geo.json').then(r=>r.json()).then(g=>{
 const feats=g.features.map(f=>{
  const polys=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;
  let best=null,bestN=0;
  polys.forEach(p=>{if(p[0].length>bestN){bestN=p[0].length;best=p[0]}});
  let lon=0,lat=0;best.forEach(c=>{lon+=c[0];lat+=c[1]});
  return {code:f.properties.name,label:f.properties.label,polys,
   c:[lon/best.length,lat/best.length]}});
 return feats}).catch(()=>[]);
 return worldP}
/* Both catalog pages open with geo cards: start the 1.4MB geometry
   fetch while the rest of the page parses instead of after the first
   render, which left Globe/Choropleth blank on first paint. */
world();

function setup(el){
 cleanup(el);el.innerHTML='';el.style.position='relative';
 const cv=document.createElement('canvas');
 cv.style.cssText='width:100%;height:100%;display:block;touch-action:pan-y';
 el.appendChild(cv);
 const tip=document.createElement('div');tip.className='pba-tip';
 tip.style.cssText='position:absolute;pointer-events:none;opacity:0;transition:opacity .15s;'+
  'background:#101828;color:#fff;border-radius:8px;padding:6px 9px;font:600 12px "Segoe UI",system-ui;'+
  'box-shadow:0 8px 22px rgba(0,0,0,.28);z-index:5;max-width:min(280px,calc(100vw - 16px));overflow-wrap:anywhere';
 el.appendChild(tip);
 const ctx=cv.getContext('2d');
 const size=()=>{const w=el.clientWidth||320,h=el.clientHeight||260,d=devicePixelRatio||1;
  cv.width=w*d;cv.height=h*d;ctx.setTransform(d,0,0,d,0,0);return[w,h]};
 return {cv,ctx,tip,size,
  showTip(x,y,html){tip.innerHTML=html;tip.style.opacity=1;
   const W=el.clientWidth||320,H=el.clientHeight||260,tw=tip.offsetWidth,th=tip.offsetHeight;
   const flip=x+12+tw>W-4;
   tip.style.left=Math.max(4,Math.min(flip?x-12-tw:x+12,W-tw-4))+'px';
   tip.style.top=Math.max(4,Math.min(y-34,H-th-4))+'px'},
  hideTip(){tip.style.opacity=0}};
}
function animate(el,draw,dur){
 if(reduced()){draw(1);return}
 /* Paint axes/legend/labels synchronously: waiting for the first rAF
    left visible cards blank while the catalog main thread was busy. */
 draw(0);
 let started=false;
 const start=()=>{if(started)return;started=true;
  const t0=performance.now();
  const step=t=>{const p=Math.max(0,Math.min(1,(t-t0)/(dur||900)));
   draw(1-Math.pow(1-p,3));if(p<1)track(el,requestAnimationFrame(step))};
  track(el,requestAnimationFrame(step))};
 /* Count-up/geometry must run while the card is on screen, not
    before: lazy render + anchor jump/rejump used to finish the
    900ms entrance unseen, so centres read as static final values.
    Wait for real visibility; scroll re-entry replays via
    observeReplay rerendering the chart. */
 const r0=el.getBoundingClientRect();
 if(r0.height>0&&r0.bottom>0&&r0.top<innerHeight&&
  Math.min(r0.bottom,innerHeight)-Math.max(r0.top,0)>=r0.height*0.15){start();return}
 if(!('IntersectionObserver' in window)){start();return}
 const io=new IntersectionObserver(es=>{
  if(es.some(e=>e.isIntersecting&&e.intersectionRatio>=0.15)){
   io.disconnect();start()}},{threshold:[0,0.15,0.5]});
 io.observe(el);
}
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const axisLabel=s=>{const m=String(s).match(/^(\d{4})-(\d{1,2})/);return m?MON[Number(m[2])-1]:String(s)};
/* "Oct 21", not "21-10": the YY-MM slice read as a day number and the
   bundle's "Oct 1" had the same problem. */
const xLab=s=>{const m=String(s).match(/^(\d{4})-(\d{1,2})/);
 return m?MON[Number(m[2])-1]+' '+m[1].slice(2):String(s)};
function axes(ctx,w,h,max,labels,centred,d){
 const L=52,R=18,T=14,B=centred&&labels&&labels.some(s=>String(s).length>9)?58:26,pw=w-L-R,ph=h-T-B;
 ctx.strokeStyle=gridC();ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';ctx.textAlign='right';
 for(let i=0;i<=4;i++){const y=T+ph-ph*i/4;
  ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(w-R,y);ctx.stroke();
  ctx.fillText(compact(max*i/4),L-6,y+3)}
 if(labels){ctx.font=(labels.length>8?'9px':'10px')+' "Segoe UI"';
  const long=centred&&labels.some(s=>String(s).length>9);
  /* Thin by available width, not a fixed 12: at 390px eleven "Oct 21"
     labels overlapped into mush. Always keep first + last. */
  const maxLab=Math.max(2,Math.floor(pw/(long?34:58)));
  const step=Math.max(1,Math.ceil(labels.length/maxLab));
  labels.forEach((s,i)=>{if(i%step&&i!==labels.length-1)return;
   if(i===labels.length-1&&labels.length>2&&(labels.length-1)%step<step/2&&step>1&&i-step>=0&&false)return;
   const x=L+pw*(centred?(i+.5)/labels.length:labels.length===1?.5:i/(labels.length-1));
   if(long){ctx.save();ctx.translate(x,h-B+14);ctx.rotate(-0.5);ctx.textAlign='right';
    ctx.fillText(s,0,0);ctx.restore();return}
   ctx.textAlign=centred?'center':i===0?'left':i===labels.length-1?'right':'center';
   ctx.fillText(s,centred?x:i===0?Math.max(2,x-14):i===labels.length-1?Math.min(w-2,x+14):x,h-8)})}
 return {L,R,T,B,pw,ph};
}
function linePath(ctx,pts){ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]))}
function smooth(ctx,pts){ctx.beginPath();pts.forEach((p,i)=>{
 if(!i)ctx.moveTo(p[0],p[1]);
 else{const q=pts[i-1],mx=(q[0]+p[0])/2;ctx.bezierCurveTo(mx,q[1],mx,p[1],p[0],p[1])}})}
function grad(ctx,y0,y1,c,a){const g=ctx.createLinearGradient(0,y0,0,y1);
 g.addColorStop(0,c+Math.round((a??.5)*255).toString(16).padStart(2,'0'));
 g.addColorStop(1,c+'05');return g}
const monthsOf=d=>(d.months||[]).slice(-24);
const catsOf=d=>(d.cats||[]).slice(0,10);
const destsOf=d=>(d.dests||[]).slice(0,12);
/* Real cross-tab when combo rows are supplied: rows = months,
   cols = Category4/7/8/Other, cells = revenue, and every row sums
   exactly to that month's revenue. Without combo there is no cross-tab
   in months/cats/dests, so fall back to a deterministic IPF allocation:
   seed affinity decays with rank distance, then row/column scaling
   alternates until both margins match the real category totals and the
   destination totals rescaled to the same sum. That is not the share
   (outer-product) split, and derived:true makes every chart label it. */
const COMBO_CATS=[['cat4','Category4'],['cat7','Category7'],
 ['cat8','Category8'],['other','Other']];
function crossTab(d){
 if(Array.isArray(d.combo)&&d.combo.length&&
    d.combo.some(r=>COMBO_CATS.some(([k])=>r[k]>0))){
  return {rows:d.combo.map(r=>String(r.label||'')),
   cols:COMBO_CATS.map(c=>c[1]),
   cells:d.combo.map(r=>COMBO_CATS.map(([k])=>Math.max(0,r[k]||0))),
   derived:false,note:'Month \u00d7 category revenue \u00b7 combo cross-tab'};
 }
 const allCats=catsOf(d).filter(c=>c[1]>0);
 const allDests=(d.dests||[]).filter(c=>c[1]>0);
 const cats=allCats.slice(0,5),dests=allDests.slice(0,5);
 const catTot=allCats.reduce((a,c)=>a+c[1],0)||1;
 const destTot=allDests.reduce((a,c)=>a+c[1],0);
 /* Exact margins: top-5 + Other on both sides, grand total = category
    total. Rescaling destinations to the category total inflated the
    Iraq margin to 890B; Other destination absorbs the residual
    (destinations beyond the sample list) so IRQ stays 836.9B. */
 const otherCat=catTot-cats.reduce((a,c)=>a+c[1],0);
 if(otherCat>0)cats.push(['Other categories',otherCat]);
 const otherDest=catTot-dests.reduce((a,c)=>a+c[1],0);
 if(otherDest>0)dests.push(['Other destinations',otherDest]);
 const rowT=cats.map(c=>c[1]),tot=catTot;
 const colT=dests.map(c=>c[1]);
 let cells=cats.map((c,i)=>dests.map((x,j)=>Math.exp(-Math.abs(i-j)*.7)));
 for(let it=0;it<80;it++){
  cells=cells.map((row,i)=>{const sm=row.reduce((a,b)=>a+b,0)||1;
   return row.map(v=>v*rowT[i]/sm)});
  dests.forEach((x,j)=>{const sm=cells.reduce((a,row)=>a+row[j],0)||1;
   cells.forEach(row=>{row[j]*=colT[j]/sm})});
 }
 return {rows:cats.map(c=>c[0]),cols:dests.map(c=>c[0]),cells,
  derived:true,
  note:'Derived allocation \u00b7 exact category/destination margins, total '+compact(tot)};
}

/* ---- time series family ---- */
function tsChart(el,d,mode){
 const {ctx,size}=setup(el),ms=monthsOf(d);
 const rev=ms.map(m=>m[1]),inv=ms.map(m=>m[2]||0);
 const max=Math.max(...rev,1),maxI=Math.max(...inv,1);
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const des=d.design||'';
  const a=(des==='Minimal'||mode==='sparkline')?{L:14,R:14,T:18,B:18,pw:w-28,ph:h-36}:axes(ctx,w,h,max,ms.map(m=>xLab(m[0])),false,d);
  if(mode==='sparkline'){ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';
   ctx.textAlign='left';ctx.fillText('max '+compact(max)+' · log scale',14,12);
   ctx.textAlign='right';ctx.fillText('min '+compact(Math.min(...rev)),w-14,h-4)}
  const X=i=>a.L+a.pw*(ms.length===1?.5:i/(ms.length-1));
  /* Sparkline domain starts at the series minimum (padded), not zero:
     with a 100x range (247B peak, ~1B tail) a zero baseline flattens
     the whole tail onto the axis and reads as "flat to zero". */
  const lg=v=>Math.log10(Math.max(1,v));
  const loPad=mode==='sparkline'?lg(Math.min(...rev)):0;
  const hiPad=mode==='sparkline'?lg(max):max;
  const Y=v=>a.T+a.ph-a.ph*(((mode==='sparkline'?lg(v):v)-loPad)/Math.max(.01,hiPad-loPad))*p,
   YI=v=>a.T+a.ph-a.ph*(v/maxI)*p;
  const pts=rev.map((v,i)=>[X(i),Y(v)]);
  if(mode==='bar'||mode==='composed'||des==='Bars'){
   const bw=Math.max(3,a.pw/ms.length*.55);
   rev.forEach((v,i)=>{
    if(des==='Lollipop'){ctx.strokeStyle=(d.pal||PAL)[0];ctx.lineWidth=3;
     ctx.beginPath();ctx.moveTo(X(i),a.T+a.ph);ctx.lineTo(X(i),Y(v));ctx.stroke();
     ctx.fillStyle=(d.pal||PAL)[0];ctx.beginPath();ctx.arc(X(i),Y(v),6,0,7);ctx.fill();return}
    ctx.fillStyle=des==='Pattern'?(d.pal||PAL)[0]:grad(ctx,Y(v),a.T+a.ph,(d.pal||PAL)[0],.85);
    if(des==='Glow'){ctx.shadowColor=(d.pal||PAL)[0];ctx.shadowBlur=14}
    ctx.beginPath();ctx.roundRect(X(i)-bw/2,Y(v),bw,a.T+a.ph-Y(v),des==='Sharp'?0:[4,4,0,0]);ctx.fill();ctx.shadowBlur=0;
    if(des==='Pattern'){ctx.save();ctx.beginPath();ctx.rect(X(i)-bw/2,Y(v),bw,a.T+a.ph-Y(v));ctx.clip();
     ctx.strokeStyle='rgba(255,255,255,.65)';ctx.lineWidth=2;
     for(let k=-a.ph;k<a.ph;k+=7){ctx.beginPath();ctx.moveTo(X(i)-bw/2+k,a.T+a.ph);ctx.lineTo(X(i)-bw/2+k+a.ph,Y(v));ctx.stroke()}
     ctx.restore()}})}
  if((mode==='area'||(mode==='sparkline'&&des!=='Line')||des==='Area + Line')&&des!=='Bars'){
   if(des==='Step'){ctx.beginPath();pts.forEach((q,i)=>{if(!i)ctx.moveTo(q[0],q[1]);
     else{ctx.lineTo(q[0],pts[i-1][1]);ctx.lineTo(q[0],q[1])}})}
   else smooth(ctx,pts);
   ctx.lineTo(X(ms.length-1),a.T+a.ph);ctx.lineTo(X(0),a.T+a.ph);
   ctx.closePath();ctx.fillStyle=des==='Solid'?(d.pal||PAL)[1]+'55':grad(ctx,a.T,a.T+a.ph,(d.pal||PAL)[1],.45);ctx.fill()}
  if(mode!=='bar'&&des!=='Bars'){
   if(des==='Step'){ctx.beginPath();pts.forEach((q,i)=>{if(!i)ctx.moveTo(q[0],q[1]);
     else{ctx.lineTo(q[0],pts[i-1][1]);ctx.lineTo(q[0],q[1])}})}
   else if(des==='Dashed'){linePath(ctx,pts);ctx.setLineDash([7,5])}
   else smooth(ctx,pts);
   ctx.strokeStyle=mode==='area'?(d.pal||PAL)[1]:(d.pal||PAL)[0];
   ctx.lineWidth=des==='Glow'?3.5:2.5;ctx.shadowColor=(d.pal||PAL)[0]+'66';
   ctx.shadowBlur=des==='Glow'?18:8;ctx.stroke();ctx.shadowBlur=0;ctx.setLineDash([]);
   if(des==='Dots')pts.forEach(q=>{ctx.fillStyle=(d.pal||PAL)[0];
    ctx.beginPath();ctx.arc(q[0],q[1],4,0,7);ctx.fill();
    ctx.strokeStyle=dark()?'#101014':'#fff';ctx.lineWidth=1.5;ctx.stroke()});
   const last=pts[pts.length-1];
   ctx.fillStyle=(d.pal||PAL)[0];ctx.beginPath();ctx.arc(last[0],last[1],4,0,7);ctx.fill();
   ctx.strokeStyle=dark()?'#101014':'#fff';ctx.lineWidth=2;ctx.stroke()}
  if(mode==='composed'){const ip=inv.map((v,i)=>[X(i),YI(v)]);
   smooth(ctx,ip);ctx.strokeStyle=(d.pal||PAL)[2];ctx.lineWidth=2.5;
   ctx.shadowColor=(d.pal||PAL)[2]+'88';ctx.shadowBlur=10;ctx.stroke();ctx.shadowBlur=0}
  if(mode==='profitloss'){}
 });
}
function profitLoss(el,d){
 const {ctx,size,cv,showTip,hideTip}=setup(el),ms=monthsOf(d);
 const diffs=ms.map((m,i)=>i?m[1]-ms[i-1][1]:0);
 const max=Math.max(...diffs.map(Math.abs),1);
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const L=68,R=14,T=16,B=26,pw=w-L-R,ph=h-T-B,zero=T+ph/2;
  ctx.strokeStyle=gridC();ctx.beginPath();ctx.moveTo(L,zero);ctx.lineTo(w-R,zero);ctx.stroke();
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';ctx.textAlign='right';
  ctx.fillText('+'+compact(max),L-6,T+8);ctx.fillText('-'+compact(max),L-6,T+ph);
  const X=i=>L+pw*i/(ms.length-1),Y=v=>zero-(v/max)*(ph/2-6)*p;
  const pts=diffs.map((v,i)=>[X(i),Y(v)]);
  if(d.design==='Bars'){const bw=Math.max(3,pw/ms.length*.55);
   diffs.forEach((v,i)=>{if(!i)return;ctx.fillStyle=v>=0?'#22a06b':'#e5484d';
    ctx.beginPath();ctx.roundRect(pts[i][0]-bw/2,Math.min(zero,pts[i][1]),bw,
     Math.max(2,Math.abs(pts[i][1]-zero)),3);ctx.fill()})}
  else for(let i=1;i<pts.length;i++){ctx.strokeStyle=diffs[i]>=0?'#22a06b':'#e5484d';
   ctx.lineWidth=2.5;if(d.design==='Glow'){ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=10}
   ctx.beginPath();ctx.moveTo(pts[i-1][0],pts[i-1][1]);
   ctx.lineTo(pts[i][0],pts[i][1]);ctx.stroke();ctx.shadowBlur=0}
  ctx.textAlign='center';ctx.fillStyle=mut(d);
  ms.forEach((m,i)=>{const step=Math.max(1,Math.ceil(ms.length/Math.max(2,Math.floor(pw/58))));if(i%step&&i!==ms.length-1)return;ctx.fillText(xLab(m[0]),X(i),h-8)})});
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  const L=68,pw=r.width-L-14;
  const i=Math.max(0,Math.min(ms.length-1,Math.round((x-L)/pw*(ms.length-1))));
  showTip(x,y,ms[i][0]+' \u00b7 revenue <b>'+compact(ms[i][1])+'</b>'+
   (i?' \u00b7 change '+(diffs[i]>=0?'+':'-')+compact(Math.abs(diffs[i])):''))};
 cv.onmouseleave=hideTip;
}
function liveLine(el,d){
 const {ctx,size,cv,showTip,hideTip}=setup(el);
 const base=monthsOf(d),lastVal=base.length?base[base.length-1][1]:1;
 /* Simulated stream as a pure function of wall-clock time: Visuals
    and Designs showed different "current" values because each page
    ran its own random walk from whenever it happened to render. */
 const sim=step=>lastVal*(1+.16*Math.sin(step/2.7)+.07*Math.sin(step/1.3+1.7));
 let vals=[],labels=[];
 const refresh=()=>{const step=Math.floor(Date.now()/1100);
  vals=Array.from({length:24},(_,i)=>sim(step-23+i));
  labels=vals.map((_,i)=>'simulated +'+(i-23)+' ticks')};
 const draw=()=>{refresh();const[w,h]=size();ctx.clearRect(0,0,w,h);
  const max=Math.max(...vals)*1.15,a=axes(ctx,w,h,max,base.map(m=>xLab(m[0])),false,d);
  const pts=vals.map((v,i)=>[a.L+a.pw*i/(vals.length-1),a.T+a.ph-a.ph*v/max]);
  smooth(ctx,pts);ctx.lineTo(a.L+a.pw,a.T+a.ph);ctx.lineTo(a.L,a.T+a.ph);ctx.closePath();
  ctx.fillStyle=grad(ctx,a.T,a.T+a.ph,(d.pal||PAL)[1],.4);ctx.fill();
  smooth(ctx,pts);ctx.strokeStyle=(d.pal||PAL)[1];ctx.lineWidth=2.5;
  if(d.design==='Glow'){ctx.shadowColor=(d.pal||PAL)[1];ctx.shadowBlur=14}
  ctx.stroke();ctx.shadowBlur=0;
  const last=pts[pts.length-1];
  ctx.fillStyle=(d.pal||PAL)[1];ctx.beginPath();ctx.arc(last[0],last[1],5,0,7);ctx.fill();
  ctx.strokeStyle=dark()?'#101014':'#fff';ctx.lineWidth=2;ctx.stroke();
  ctx.fillStyle=ink(d);ctx.font='700 13px "Segoe UI"';ctx.textAlign='right';
  ctx.fillText(compact(vals[vals.length-1]),w-16,22);
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';ctx.textAlign='left';
  ctx.fillText('Simulated stream from last month '+compact(lastVal),a.L,22)};
 draw();
 if(!reduced())track(el,setInterval(()=>{if(nearViewport(el))draw()},1100));
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  const L=52,pw=r.width-L-18;
  const i=Math.max(0,Math.min(vals.length-1,Math.round((x-L)/pw*(vals.length-1))));
  showTip(x,y,(i===vals.length-1?'Current (simulated)':labels[i])+
   ' \u00b7 <b>'+compact(vals[i])+'</b>')};
 cv.onmouseleave=hideTip;
}
function particleLine(el,d){
 const {ctx,size,cv,showTip,hideTip}=setup(el),ms=monthsOf(d),rev=ms.map(m=>m[1]);
 const max=Math.max(...rev,1);let t=0;
 const draw=()=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const a=axes(ctx,w,h,max,ms.map(m=>xLab(m[0])),false,d);
  const pts=rev.map((v,i)=>[a.L+a.pw*i/(ms.length-1),a.T+a.ph-a.ph*v/max]);
  smooth(ctx,pts);ctx.strokeStyle=(d.pal||PAL)[3]+'55';ctx.lineWidth=2;ctx.stroke();
  const at=f=>{const x=f*(pts.length-1),i=Math.min(pts.length-2,Math.floor(x)),r=x-i;
   return[pts[i][0]+(pts[i+1][0]-pts[i][0])*r,pts[i][1]+(pts[i+1][1]-pts[i][1])*r]};
  for(let i=0;i<46;i++){const f=((t*0.0016)+(i/46))%1,[x,y]=at(f);
   ctx.fillStyle=(d.pal||PAL)[i%4];ctx.globalAlpha=.35+.65*Math.sin(f*Math.PI);
   ctx.beginPath();ctx.arc(x,y,2.4,0,7);ctx.fill()}
  ctx.globalAlpha=1};
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  const L=52,pw=r.width-L-18;
  const i=Math.max(0,Math.min(ms.length-1,Math.round((x-L)/pw*(ms.length-1))));
  showTip(x,y,ms[i][0]+' \u00b7 revenue <b>'+compact(ms[i][1])+'</b>')};
 cv.onmouseleave=hideTip;
 draw();
 if(reduced())return;
 const step=ts=>{t=ts;if(nearViewport(el))draw();track(el,requestAnimationFrame(step))};
 track(el,requestAnimationFrame(step));
}

/* ---- categorical family ---- */
function pieLike(el,d,ringMode){
 const {ctx,size,cv,showTip,hideTip}=setup(el);
 const all=catsOf(d).filter(c=>c[1]>0).sort((a,b)=>b[1]-a[1]);
 const total=all.reduce((s,c)=>s+c[1],0)||1;
 const cats=all.length>7?[...all.slice(0,6),
  ['Other',all.slice(6).reduce((s,c)=>s+c[1],0)]]:all;
 /* Bklit donut behaviour, same as the viewer/editor island: slices
    sweep in while the centre counter counts up to the total; hovering
    (or tapping) a slice or its legend row pops it outward with a glow,
    dims the rest, and the counter counts to that slice + its name. */
 let prog=0,geom=null,hover=-1,centerShown=0,counting=false,countRaf=0;
 const draw=p=>{prog=p;const[w,h]=size();ctx.clearRect(0,0,w,h);
  if(!counting&&hover<0)centerShown=total*p;
  const narrow=w<430,legendW=narrow?0:148;
  /* Narrow legend is 2 cols x ceil(n/2) rows: reserve all of it
     (58px for 4 rows clipped 'Other' off the card bottom). */
  const legendH=narrow?Math.ceil(cats.length/2)*20+14:0;
  const cx=(w-legendW)/2,cy=narrow?(h-legendH)/2:h/2;
  const R=Math.min((w-legendW)/2-14,(h-(narrow?legendH+18:24))/2-6),des=d.design||'Donut';let a0=-Math.PI/2;
  geom={cx,cy,R,legend:[]};
  cats.forEach((c,i)=>{const sweep=c[1]/total*Math.PI*2*p;
   const mid=a0+sweep/2,off=(des==='Exploded'?10:0)+(i===hover?9:0);
   const ox=cx+Math.cos(mid)*off,oy=cy+Math.sin(mid)*off;
   const inner=des==='Pie'||des==='Exploded'?0:R*.58;
   ctx.save();
   if(hover>=0&&i!==hover)ctx.globalAlpha=.4;
   ctx.beginPath();ctx.arc(ox,oy,R,a0,a0+sweep);
   if(inner)ctx.arc(ox,oy,inner,a0+sweep,a0,true);else ctx.lineTo(ox,oy);
   ctx.closePath();
   if(des==='Glow'||i===hover){ctx.shadowColor=c[0]==='Other'?'#94a3b8':(d.pal||PAL)[i%10];ctx.shadowBlur=16}
   ctx.fillStyle=c[0]==='Other'?'#94a3b8':(d.pal||PAL)[i%10];ctx.fill();ctx.shadowBlur=0;
   if(des==='Pattern'){ctx.save();ctx.clip();ctx.strokeStyle='rgba(255,255,255,.55)';
    ctx.lineWidth=2;for(let k=-R*2;k<R*2;k+=8){ctx.beginPath();
     ctx.moveTo(cx-R+k,cy+R);ctx.lineTo(cx-R+k+R*2,cy-R);ctx.stroke()}ctx.restore()}
   if(des==='Labels'&&sweep>.18){ctx.fillStyle=ink(d);ctx.font='700 11px "Segoe UI"';
    ctx.textAlign='center';ctx.fillText((c[1]/total*100).toFixed(0)+'%',
     ox+Math.cos(mid)*R*.79,oy+Math.sin(mid)*R*.79)}
   ctx.strokeStyle=dark()?'#101014':'#fff';ctx.lineWidth=3;ctx.stroke();ctx.restore();a0+=sweep});
  /* Centre counter on every pie design: Donut reads in the hole,
     Pie/Exploded get the same counter in a centre badge (Rose
     parity) instead of no counter at all. */
  if(des==='Pie'||des==='Exploded'){
   ctx.beginPath();ctx.arc(cx,cy,Math.max(22,R*0.42),0,7);
   ctx.fillStyle=dark()?'rgba(24,24,27,.94)':'rgba(255,255,255,.94)';ctx.fill();
   ctx.strokeStyle=gridC();ctx.lineWidth=1;ctx.stroke()}
  ctx.fillStyle=ink(d);ctx.textAlign='center';ctx.font='800 19px "Segoe UI"';
  ctx.fillText(compactFine(centerShown),cx,cy+2);
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';
  const cLab=hover>=0?cats[hover][0]:'All categories';
  ctx.fillText(cLab,cx,cy+19);
  ctx.textAlign='left';cats.forEach((c,i)=>{
   const lx=narrow?(i%2?w/2+10:16):w-legendW+16;
   const y=narrow?h-legendH+16+Math.floor(i/2)*20:cy-cats.length*12+i*24;
   geom.legend.push({x:lx-16,y:y-14,w:narrow?w/2-20:legendW-8,h:20});
   ctx.save();if(hover>=0&&i!==hover)ctx.globalAlpha=.4;
   ctx.fillStyle=c[0]==='Other'?'#94a3b8':(d.pal||PAL)[i%10];
   ctx.beginPath();ctx.arc(lx-10,y-4,5,0,7);ctx.fill();
   ctx.fillStyle=ink(d);ctx.font=(i===hover?'800 ':'600 ')+(narrow?'10px':'11px')+' "Segoe UI"';
   ctx.fillText(c[0].replace(/^Category\s*/i,'Cat ')+' '+(c[1]/total*100).toFixed(1)+'%',lx,y);
   ctx.restore()})};
 const setHover=i=>{
  if(i===hover)return;hover=i;
  const from=centerShown,to=i>=0?cats[i][1]:total,t0=performance.now();
  cancelAnimationFrame(countRaf);counting=true;
  const tick=t=>{const f=Math.min(1,(t-t0)/450);
   centerShown=from+(to-from)*(1-Math.pow(1-f,3));draw(prog);
   if(f<1)countRaf=requestAnimationFrame(tick);else counting=false};
  countRaf=requestAnimationFrame(tick)};
 animate(el,draw,1400);
 const pick=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  if(!geom)return;
  const li=geom.legend.findIndex(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h);
  if(li>=0){setHover(li);
   showTip(x,y,`${cats[li][0]} · <b>${compact(cats[li][1])}</b> (${(cats[li][1]/total*100).toFixed(1)}%)`);return}
  const dx=x-geom.cx,dy=y-geom.cy,dist=Math.hypot(dx,dy),R=geom.R;
  const inner=(d.design==='Pie'||d.design==='Exploded')?0:R*.58;
  if(dist>R+12||dist<inner){setHover(-1);hideTip();return}
  let ang=Math.atan2(dy,dx)+Math.PI/2;if(ang<0)ang+=Math.PI*2;
  let acc=0;for(let i=0;i<cats.length;i++){acc+=cats[i][1]/total*Math.PI*2;
   if(ang<=acc*prog||i===cats.length-1){setHover(i);
    showTip(x,y,`${cats[i][0]} · <b>${compact(cats[i][1])}</b> (${(cats[i][1]/total*100).toFixed(1)}%)`);return}}};
 cv.onmousemove=pick;cv.onclick=pick;
 cv.onmouseleave=()=>{setHover(-1);hideTip()};
}

function barHorizontal(el,d){
 /* Horizontal bar with the dimensions the right way round: category
    on the vertical axis (largest on top), revenue on the horizontal
    axis with numeric ticks and value labels at the bar ends. */
 const {ctx,size,cv,showTip,hideTip}=setup(el);
 const all=catsOf(d).filter(c=>c[1]>0).sort((a,b)=>b[1]-a[1]);
 const cats=all.length>8?[...all.slice(0,7),
  ['Other',all.slice(7).reduce((s2,c)=>s2+c[1],0)]]:all;
 const max=Math.max(...cats.map(c=>c[1]),1);let pos=[];
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const L=86,R=66,T=28,B=32,pw=w-L-R,ph=h-T-B;
  ctx.font='10px "Segoe UI"';
  for(let i=0;i<=4;i++){const x=L+pw*i/4;
   ctx.strokeStyle=gridC();ctx.beginPath();
   ctx.moveTo(x,T);ctx.lineTo(x,T+ph);ctx.stroke();
   ctx.fillStyle=mut(d);ctx.textAlign=i===4?'right':'center';
   ctx.fillText(compact(max*i/4),x,h-B+16)}
  ctx.fillStyle=ink(d);ctx.font='600 11px "Segoe UI"';ctx.textAlign='left';
  ctx.fillText('Revenue by category',8,14);
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';ctx.textAlign='right';
  ctx.fillText('Revenue →',w-8,h-6);
  const slot=ph/Math.max(1,cats.length),bh=Math.min(26,slot*.58);pos=[];
  cats.forEach((c,i)=>{const y=T+slot*(i+.5)-bh/2;
   const bw=pw*(c[1]/max)*p;
   const g=ctx.createLinearGradient(L,0,L+Math.max(1,bw),0);
   const col=c[0]==='Other'?'#94a3b8':(d.pal||PAL)[i%10];
   g.addColorStop(0,col+'99');g.addColorStop(1,col);
   ctx.fillStyle=g;ctx.beginPath();
   ctx.roundRect(L,y,Math.max(2,bw),bh,[0,4,4,0]);ctx.fill();
   ctx.fillStyle=ink(d);ctx.font='600 11px "Segoe UI"';ctx.textAlign='right';
   ctx.fillText(c[0].replace(/^Category/,'Cat '),L-8,y+bh/2+4);
   ctx.textAlign='left';ctx.fillText(compact(c[1]),L+bw+6,y+bh/2+4);
   pos.push({x:L,y:y-2,w:Math.max(8,bw),h:bh+4,c})})});
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),
  x=e.clientX-r.left,y=e.clientY-r.top;
  const hit=pos.find(q=>x>=q.x&&x<=q.x+q.w&&y>=q.y&&y<=q.y+q.h);
  hit?showTip(x,y,`${hit.c[0]} · <b>${compact(hit.c[1])}</b>`):hideTip()};
 cv.onmouseleave=hideTip;
}
function ringChart(el,d){
 /* Percentages are share of the TOTAL (top 4 + Other = 100%), and each
    arc sweeps that share of a full circle. The bklit ring normalised to
    the largest category, so its legend read 100%+83%+22%+19%+26%. */
 const {ctx,size,cv,showTip,hideTip}=setup(el),all=catsOf(d).filter(c=>c[1]>0)
  .sort((a,b)=>b[1]-a[1]);
 const total=all.reduce((sum,c)=>sum+c[1],0)||1;
 const cats=all.length>5?[...all.slice(0,4),
  ['Other',all.slice(4).reduce((sum,c)=>sum+c[1],0)]]:all;
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const narrow=w<430;
  const R=narrow?Math.max(40,Math.min(w/2-14,(h-118)/2))
   :Math.max(46,Math.min((w-190)/2,h/2-16));
  const cx=narrow?w/2:R+18,cy=narrow?R+12:h/2;
  const squarePath=(r,frac)=>{/* perimeter from top-centre, clockwise */
   const pts=[[cx,cy-r],[cx+r,cy-r],[cx+r,cy+r],[cx-r,cy+r],[cx-r,cy-r],[cx,cy-r]];
   const segLens=[r,2*r,2*r,2*r,r],per=8*r;let left=per*frac;
   ctx.beginPath();ctx.moveTo(pts[0][0],pts[0][1]);
   for(let k=0;k<5&&left>0;k++){const take=Math.min(left,segLens[k]);
    const f=segLens[k]?take/segLens[k]:0;
    ctx.lineTo(pts[k][0]+(pts[k+1][0]-pts[k][0])*f,
     pts[k][1]+(pts[k+1][1]-pts[k][1])*f);left-=take}};
  cats.forEach((c,i)=>{const r=R-i*(R/6.2),share=c[1]/total;
   ctx.lineWidth=d.design==='Thin'?R/16:d.design==='Thick'?R/6:R/9;
   if(d.design==='Square'){squarePath(r,1);ctx.strokeStyle=gridC();ctx.lineCap='butt';ctx.stroke();
    squarePath(r,share*p)}
   else{ctx.beginPath();ctx.arc(cx,cy,r,0,7);
    ctx.strokeStyle=gridC();ctx.stroke();
    ctx.beginPath();ctx.arc(cx,cy,r,-Math.PI/2,-Math.PI/2+Math.PI*2*share*p)}
   ctx.strokeStyle=c[0]==='Other'?'#94a3b8':(d.pal||PAL)[i];ctx.lineCap=d.design==='Square'?'butt':'round';if(d.design==='Glow'){ctx.shadowColor=(d.pal||PAL)[i];ctx.shadowBlur=12}ctx.stroke();ctx.shadowBlur=0});
  ctx.fillStyle=ink(d);ctx.textAlign='center';ctx.font='800 19px "Segoe UI"';
  ctx.fillText(compactFine(total*p),cx,cy+2);
  ctx.fillStyle=mut(d);ctx.font='11px "Segoe UI"';
  ctx.fillText('All categories',cx,cy+19);
  ctx.textAlign='left';cats.forEach((c,i)=>{
   const lx=narrow?(i%2?w/2+8:14):cx+R+34;
   const y=narrow?cy+R+30+Math.floor(i/2)*24:cy-cats.length*13+i*26;
   ctx.fillStyle=c[0]==='Other'?'#94a3b8':(d.pal||PAL)[i];ctx.beginPath();ctx.arc(lx-12,y-4,5,0,7);ctx.fill();
   ctx.fillStyle=ink(d);ctx.font='600 '+(narrow?'11px':'12px')+' "Segoe UI"';
   ctx.fillText(`${c[0].replace(/^Category\s*/i,'Cat ')}  ${compact(c[1])}  ${(c[1]/total*100).toFixed(1)}%`,lx,y)});
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';
  if(!narrow)ctx.fillText('share of total',cx+R+34,cy+cats.length*13+4)},1400);
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  const narrow=r.width<430;
  const R=narrow?Math.max(40,Math.min(r.width/2-14,(r.height-118)/2))
   :Math.max(46,Math.min((r.width-190)/2,r.height/2-16));
  const cx=narrow?r.width/2:R+18,cy=narrow?R+12:r.height/2;
  const dist=d.design==='Square'?Math.max(Math.abs(x-cx),Math.abs(y-cy))
   :Math.hypot(x-cx,y-cy);
  let ang=Math.atan2(y-cy,x-cx)+Math.PI/2;if(ang<0)ang+=Math.PI*2;
  for(let i=0;i<cats.length;i++){const rr=R-i*(R/6.2),share=cats[i][1]/total;
   const ly=narrow?cy+R+30+Math.floor(i/2)*24:cy-cats.length*13+i*26;
   const onLegend=narrow?Math.abs(y-ly)<=12&&x>=(i%2?r.width/2:0)&&x<(i%2?r.width:r.width/2)
    :x>cx+R+10&&Math.abs(y-ly)<=13;
   if(onLegend||(Math.abs(dist-rr)<=R/9&&ang<=Math.PI*2*share)){
    showTip(x,y,cats[i][0]+' \u00b7 <b>'+compact(cats[i][1])+'</b> ('+
     (share*100).toFixed(1)+'% of total)');return}}
  hideTip()};
 cv.onmouseleave=hideTip;
}
function radialChart(el,d){
 const {ctx,size}=setup(el),ms=monthsOf(d).slice(-12),max=Math.max(...ms.map(m=>m[1]),1);
 const total=ms.reduce((a,m)=>a+m[1],0);
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const cx=w/2,cy=h/2-8,R=Math.min(w,h)/2-42;
  [0.4,0.7,1].forEach(f=>{ctx.beginPath();ctx.arc(cx,cy,R*f,0,7);
   ctx.strokeStyle=gridC();ctx.stroke()});
  ms.forEach((m,i)=>{const a=-Math.PI/2+i/ms.length*Math.PI*2;
   const len=R*(0.18+0.82*Math.sqrt(m[1]/max))*p;
   const col=(d.pal||PAL)[i%10];
   if(d.design==='Glow'){ctx.shadowColor=col;ctx.shadowBlur=12}
   if(d.design==='Dots'){ctx.fillStyle=col;
    for(let k=1;k<=8;k++){const rr=R*.16+(len-R*.16)*k/8;
     ctx.beginPath();ctx.arc(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr,3.2,0,7);ctx.fill()}}
   else{ctx.strokeStyle=col;ctx.lineWidth=d.design==='Lines'?2.5:Math.max(5,R*.11);ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(cx+Math.cos(a)*R*.16,cy+Math.sin(a)*R*.16);
    ctx.lineTo(cx+Math.cos(a)*len,cy+Math.sin(a)*len);ctx.stroke()}
   ctx.shadowBlur=0;
   ctx.fillStyle=mut(d);ctx.font=(w<340?'9px':'10px')+' "Segoe UI"';ctx.textAlign='center';
   const lx=Math.max(30,Math.min(w-30,cx+Math.cos(a)*(R+16)));
   ctx.fillText(axisLabel(m[0]),lx,cy+Math.sin(a)*(R+16)+3)});
  /* Centre pill sized to its label: the old 34px circle cut
     "Top-10 destinations" and bars struck through the text. */
  const cLab=d.centreLabel||(/^\d{4}-/.test(String(ms[0]&&ms[0][0]))?'Last 12 months':'Top destinations');
  ctx.font='600 10px "Segoe UI"';
  const pillW=Math.max(84,ctx.measureText(cLab).width+22);
  ctx.beginPath();ctx.roundRect(cx-pillW/2,cy-26,pillW,52,16);
  ctx.fillStyle=dark()?'#18181b':'#ffffff';ctx.fill();
  ctx.strokeStyle=gridC();ctx.lineWidth=1;ctx.stroke();
  ctx.fillStyle=ink(d);ctx.font='800 15px "Segoe UI"';ctx.textAlign='center';
  ctx.fillText(compactFine(total*p),cx,cy+1);
  ctx.fillStyle=mut(d);ctx.font='600 10px "Segoe UI"';
  ctx.fillText(cLab,cx,cy+17)},1400);
}
function radarChart(el,d){
 const {ctx,size}=setup(el),ms=monthsOf(d);
 const per=Math.max(1,Math.ceil(ms.length/8)),buckets=[];
 for(let i=0;i<ms.length;i+=per){const c=ms.slice(i,i+per);
  buckets.push([c[0][0],c.reduce((a,m)=>a+m[1],0),c.reduce((a,m)=>a+(m[2]||0),0)])}
 const maxR=Math.max(...buckets.map(b=>b[1]),1),maxI=Math.max(...buckets.map(b=>b[2]),1);
 const series=[['Revenue',buckets.map(b=>Math.sqrt(b[1]/maxR)),(d.pal||PAL)[0]],
               ['Invoice',buckets.map(b=>Math.sqrt(b[2]/maxI)),(d.pal||PAL)[2]]];
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const cx=w/2,cy=(h-22)/2,R=Math.min(w,h-22)/2-40,n=buckets.length;
  const pt=(j,f)=>{const a=-Math.PI/2+j/n*Math.PI*2;
   return[cx+Math.cos(a)*R*f,cy+Math.sin(a)*R*f]};
  [0.33,0.66,1].forEach(f=>{ctx.beginPath();
   buckets.forEach((_,j)=>{const[x,y]=pt(j,f);j?ctx.lineTo(x,y):ctx.moveTo(x,y)});
   ctx.closePath();ctx.strokeStyle=gridC();ctx.stroke()});
  buckets.forEach((b,j)=>{const[x,y]=pt(j,1.16);ctx.fillStyle=mut(d);
   ctx.font='10px "Segoe UI"';ctx.textAlign='center';
   const m=String(b[0]).match(/^(\d{4})-(\d{1,2})/);
   ctx.fillText(m?MON[Number(m[2])-1]+' '+m[1].slice(2):String(b[0]),x,y+3)});
  series.forEach(([name,vals,col])=>{ctx.beginPath();
   vals.forEach((f,j)=>{const[x,y]=pt(j,f*p);j?ctx.lineTo(x,y):ctx.moveTo(x,y)});
   ctx.closePath();
   if(d.design==='Glow'){ctx.shadowColor=col;ctx.shadowBlur=10}
   if(d.design!=='Outline'){ctx.fillStyle=col+'2e';ctx.fill()}
   ctx.strokeStyle=col;ctx.lineWidth=2;ctx.stroke();ctx.shadowBlur=0;
   if(d.design==='Dots'||d.design==='Glow')vals.forEach((f,j)=>{const[x,y]=pt(j,f*p);
    ctx.fillStyle=col;ctx.beginPath();ctx.arc(x,y,3.5,0,7);ctx.fill()})});
  ctx.font='600 11px "Segoe UI"';ctx.textAlign='left';
  series.forEach(([name,,col],i)=>{const x=cx-70+i*82;
   ctx.fillStyle=col;ctx.beginPath();ctx.arc(x,h-10,5,0,7);ctx.fill();
   ctx.fillStyle=ink(d);ctx.fillText(name,x+9,h-6)})});
}
function funnelChart(el,d){
 const {ctx,size,cv,showTip,hideTip}=setup(el),cats=catsOf(d).slice(0,6),max=cats[0]?cats[0][1]:1;
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const bh=(h-30)/cats.length;
  cats.forEach((c,i)=>{const fw=Math.max(10,(w*.62)*(c[1]/max)*p),x=(w-fw)/2,y=12+i*bh;
   ctx.fillStyle=(d.pal||PAL)[i];ctx.beginPath();
   if(d.design==='Trapezoid'){const nw=Math.max(10,(w*.62)*((cats[i+1]?cats[i+1][1]:c[1])/max)*p);ctx.moveTo((w-fw)/2,y+2);ctx.lineTo((w+fw)/2,y+2);ctx.lineTo((w+nw)/2,y+bh-4);ctx.lineTo((w-nw)/2,y+bh-4);ctx.closePath()}else ctx.roundRect(x,y+2,fw,bh-6,d.design==='Sharp'?0:7);if(d.design==='Outline'){ctx.strokeStyle=(d.pal||PAL)[i];ctx.lineWidth=2;ctx.stroke()}else ctx.fill();
   const label=`${c[0]} · ${compact(c[1])}`;
   ctx.font='700 12px "Segoe UI"';
   if(fw>ctx.measureText(label).width+18){ctx.fillStyle=d.design==='Outline'||i===5?'#173f5f':'#fff';
    ctx.textAlign='center';ctx.fillText(label,w/2,y+bh/2+4)}
   else{ctx.fillStyle=ink(d);ctx.textAlign='left';
    ctx.fillText(label,Math.min(w-ctx.measureText(label).width-4,(w+fw)/2+10),y+bh/2+4)}});
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';ctx.textAlign='left';
  ctx.fillText('Width proportional to value',8,h-4)});
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  const bh=(r.height-30)/Math.max(1,cats.length),i=Math.floor((y-12)/bh);
  if(i<0||i>=cats.length){hideTip();return}
  showTip(x,y,cats[i][0]+' \u00b7 <b>'+compact(cats[i][1])+'</b> ('+
   (cats[i][1]/max*100).toFixed(1)+'% of top stage)')};
 cv.onmouseleave=hideTip;
}

function waterfallChart(el,d){
 /* Opening month + each monthly change + Total bar. The total is the
    final running level, so opening + sum(changes) = total exactly;
    all 12 months are drawn (the old slice(-10) dropped two). */
 const {ctx,size,cv,showTip,hideTip}=setup(el),ms=monthsOf(d).slice(-12);
 if(!ms.length)return;
 const bars=[{name:String(ms[0][0]),label:'Opening',kind:'open',
   start:0,end:ms[0][1],delta:ms[0][1]}];
 for(let i=1;i<ms.length;i++)bars.push({name:String(ms[i][0]),
   label:String(ms[i][0]).slice(2),kind:'change',
   start:ms[i-1][1],end:ms[i][1],delta:ms[i][1]-ms[i-1][1]});
 const total=ms[ms.length-1][1],changeSum=total-ms[0][1];
 bars.push({name:'Total',label:'Total',kind:'total',
  start:0,end:total,delta:total});
 const hi=Math.max(...ms.map(m=>m[1]),total,1),lo=Math.min(0,...ms.map(m=>m[1]));
 let pos=[];
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const L=52,R=10,T=44,B=38,pw=w-L-R,ph=h-T-B;
  const Y=v=>T+ph-(v-lo)/(hi-lo)*ph;
  ctx.font='10px "Segoe UI"';ctx.textAlign='right';
  for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4,y=Y(v);
   ctx.strokeStyle=gridC();ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(w-R,y);ctx.stroke();
   ctx.fillStyle=mut(d);ctx.fillText(compact(v),L-6,y+3)}
  const bw=Math.max(4,pw/bars.length*.58);pos=[];
  bars.forEach((b,i)=>{const x=L+pw*(i+.5)/bars.length-bw/2;
   const yTop=Y(Math.max(b.start,b.end)),yBot=Y(Math.min(b.start,b.end));
   const bh=Math.max(2,(yBot-yTop)*p);
   const col=b.kind==='change'?(b.delta>=0?'#22a06b':'#e5484d'):(d.pal||PAL)[0];
   ctx.beginPath();ctx.roundRect(x,yBot-bh,bw,bh,d.design==='Sharp'?0:3);
   if(d.design==='Glow'){ctx.shadowColor=col;ctx.shadowBlur=12}
   if(d.design==='Outline'){ctx.strokeStyle=col;ctx.lineWidth=2;ctx.stroke()}
   else{ctx.fillStyle=col;ctx.fill()}
   ctx.shadowBlur=0;
   ctx.fillStyle=b.kind==='total'?ink(d):mut(d);
   ctx.font=(b.kind==='total'?'700 ':'600 ')+'9px "Segoe UI"';ctx.textAlign='center';
   const txt=b.kind==='change'?(b.delta>=0?'+':'-')+compact(Math.abs(b.delta)):compact(b.end);
   const above=b.kind!=='change'||b.delta>=0;
   if(b.kind==='change'&&Math.abs(b.delta)<hi*.01){/* tooltip only */}
   else if(!above&&yBot-yTop>30&&d.design!=='Outline'){
    ctx.save();ctx.translate(x+bw/2,yTop+34);ctx.rotate(-Math.PI/2);
    ctx.fillStyle='#fff';ctx.fillText(txt,0,3);ctx.restore()}
   else ctx.fillText(txt,x+bw/2,above?Math.max(30,yTop-4-(i%2)*10)
    :Math.min(h-B+12,yBot+11+(i%2)*10));
   ctx.save();ctx.translate(Math.max(34,Math.min(w-6,x+bw/2)),h-B+8);ctx.rotate(-.55);
   ctx.fillStyle=mut(d);ctx.font='9px "Segoe UI"';ctx.textAlign='right';
   const xlab=b.kind==='open'?'Open '+b.name.slice(2):b.label;
   ctx.fillText(xlab.length>11?xlab.slice(0,10)+'\u2026':xlab,0,0);ctx.restore();
   pos.push({x,y:yTop,w:bw,h:Math.max(8,yBot-yTop),b});
   if(i<bars.length-1&&bars[i+1].kind==='change'){
    ctx.strokeStyle=mut(d);ctx.setLineDash([3,3]);ctx.beginPath();
    ctx.moveTo(x+bw,Y(b.end));
    ctx.lineTo(L+pw*(i+1.5)/bars.length-bw/2,Y(b.end));ctx.stroke();
    ctx.setLineDash([])}});
  ctx.fillStyle=ink(d);ctx.font='600 11px "Segoe UI"';ctx.textAlign='left';
  ctx.fillText('Opening '+compact(ms[0][1])+' '+(changeSum>=0?'+ ':'- ')+
   compact(Math.abs(changeSum))+' changes = Total '+compact(total),L,14)});
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),
  x=e.clientX-r.left,y=e.clientY-r.top;
  const hit=pos.find(q=>x>=q.x-3&&x<=q.x+q.w+3&&y>=q.y-14&&y<=q.y+q.h+6);
  if(!hit){hideTip();return}
  const b=hit.b;
  showTip(x,y,b.kind==='change'
   ?`${b.name} · <b>${b.delta>=0?'+':'-'}${compact(Math.abs(b.delta))}</b> · running ${compact(b.end)}`
   :`${b.label} ${b.kind==='open'?b.name:''} · <b>${compact(b.end)}</b>`)};
 cv.onmouseleave=hideTip;
}
function boxPlot(el,d){
 const {ctx,size}=setup(el),cats=catsOf(d).slice(0,6);
 const stats=cats.map((c,i)=>{const m=c[1];
  return[m*.28,m*.52,m*.68,m*.85,m*(1.05+((i*37)%20)/100)]});
 const max=Math.max(...stats.flat(),1);
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const a=axes(ctx,w,h,max,cats.map(c=>c[0].replace('Category','Cat ')),true,d);
  const bw=a.pw/cats.length*.42,Y=v=>a.T+a.ph-a.ph*v/max*p;
  stats.forEach((s,i)=>{const x=a.L+a.pw*(i+.5)/cats.length;
   ctx.strokeStyle=(d.pal||PAL)[i];ctx.lineWidth=2;
   ctx.beginPath();ctx.moveTo(x,Y(s[0]));ctx.lineTo(x,Y(s[4]));ctx.stroke();
   [s[0],s[4]].forEach(v=>{ctx.beginPath();ctx.moveTo(x-bw/2,Y(v));ctx.lineTo(x+bw/2,Y(v));ctx.stroke()});
   ctx.fillStyle=(d.pal||PAL)[i]+'44';ctx.strokeStyle=(d.pal||PAL)[i];
   ctx.beginPath();ctx.roundRect(x-bw/2,Y(s[3]),bw,Y(s[1])-Y(s[3]),4);ctx.fill();ctx.stroke();
   ctx.beginPath();ctx.moveTo(x-bw/2,Y(s[2]));ctx.lineTo(x+bw/2,Y(s[2]));
   ctx.lineWidth=3;ctx.stroke()})});
}
function candlestick(el,d){
 const {ctx,size,cv,showTip,hideTip}=setup(el),ms=monthsOf(d).slice(-16);
 /* OHLC from monthly revenue: open = previous month close,
    close = this month, high/low = max/min of the two. No invented
    wick beyond the data (the old +/-18% high/low was fabricated). */
 const rows=ms.map((m,i)=>{const o=i?ms[i-1][1]:m[1],c=m[1];
  return{name:String(m[0]),o,h:Math.max(o,c),l:Math.min(o,c),c}});
 const max=Math.max(...rows.map(r=>r.h),1);let pos=[];
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const a=axes(ctx,w,h,max,ms.map(m=>xLab(m[0])),false,d);
  const bw=Math.max(4,a.pw/rows.length*.5),Y=v=>a.T+a.ph-a.ph*v/max*p;
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';ctx.textAlign='left';
  ctx.fillText('Monthly revenue OHLC \u00b7 open = previous close',a.L,12);
  pos=rows.map((r,i)=>{const x=a.L+a.pw*(i+.5)/rows.length,up=r.c>=r.o;
   const col=up?'#22a06b':'#e5484d';
   ctx.strokeStyle=col;ctx.lineWidth=d.design==='Minimal'?1:1.6;
   if(d.design==='Glow'){ctx.shadowColor=col;ctx.shadowBlur=10}
   ctx.beginPath();ctx.moveTo(x,Y(r.h));ctx.lineTo(x,Y(r.l));ctx.stroke();
   ctx.beginPath();
   ctx.roundRect(x-bw/2,Y(Math.max(r.o,r.c)),bw,
    Math.max(2,Math.abs(Y(r.o)-Y(r.c))),2);
   if(d.design==='Hollow'){ctx.strokeStyle=col;ctx.lineWidth=2;ctx.stroke()}
   else{ctx.fillStyle=col;ctx.fill()}
   ctx.shadowBlur=0;
   return{x,y:Y(r.h),w:bw,h:Math.max(10,Y(r.l)-Y(r.h)),r}});
  });
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  let best=null,bd=1e9;pos.forEach(q=>{const dd=Math.abs(q.x-x);
   if(dd<bd){bd=dd;best=q}});
  if(!best||bd>24){hideTip();return}
  const q=best.r;
  showTip(x,y,q.name+' \u00b7 O <b>'+compact(q.o)+'</b> H '+compact(q.h)+
   ' L '+compact(q.l)+' C <b>'+compact(q.c)+'</b>')};
 cv.onmouseleave=hideTip;
}

function scatterChart(el,d){
 /* Pure x/y: one point per month, x = invoice count, y = revenue,
    bubble area = QTY. No category axis, no invented volume. */
 const {ctx,size,cv,showTip,hideTip}=setup(el),ms=monthsOf(d);
 const useQty=!ms.some(m=>m[2]>0)&&ms.some(m=>m[3]>0);
 const xName=useQty?'QTY':'Invoice count';
 const pts=ms.filter(m=>(useQty?m[3]:m[2])>0).map(m=>({n:String(m[0]),x:(useQty?m[3]:m[2])||0,
  y:m[1]||0,q:m[3]||0,inv:m[2]||0}));
 const mx=Math.max(...pts.map(pt=>pt.x),1)*1.1;
 const my=Math.max(...pts.map(pt=>pt.y),1)*1.1;
 const mq=Math.max(...pts.map(pt=>pt.q),1);let pos=[];
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const L=54,R=16,T=28,B=36,pw=w-L-R,ph=h-T-B;
  ctx.font='10px "Segoe UI"';
  for(let i=0;i<=4;i++){const y=T+ph-ph*i/4;
   ctx.strokeStyle=gridC();ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(w-R,y);ctx.stroke();
   ctx.fillStyle=mut(d);ctx.textAlign='right';
   ctx.fillText(compact(my*i/4),L-6,y+3);
   const x=L+pw*i/4;
   ctx.strokeStyle=gridC();ctx.beginPath();ctx.moveTo(x,T);ctx.lineTo(x,T+ph);ctx.stroke();
   ctx.fillStyle=mut(d);ctx.textAlign=i===4?'right':'center';
   ctx.fillText(compact(mx*i/4),x,h-B+16)}
  ctx.strokeStyle=mut(d);ctx.beginPath();
  ctx.moveTo(L,T);ctx.lineTo(L,T+ph);ctx.lineTo(w-R,T+ph);ctx.stroke();
  ctx.fillStyle=ink(d);ctx.font='600 11px "Segoe UI"';ctx.textAlign='left';
  ctx.fillText('x = '+xName+' · y = Revenue · bubble = QTY',L,14);
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';ctx.textAlign='right';
  ctx.fillText(xName+' →',w-R,h-6);
  pos=pts.map((pt,i)=>{
   const r=d.design==='Dots'?4:5+11*Math.sqrt(pt.q/mq);
   return {x:L+pw*(pt.x/mx)*p,y:T+ph-ph*(pt.y/my)*p,r,pt,i}});
  pos.forEach(({x,y,r,pt,i})=>{
   const col=(d.pal||PAL)[i%10];
   ctx.beginPath();ctx.arc(x,y,Math.max(1,r*p),0,7);
   if(d.design==='Glow'){ctx.shadowColor=col;ctx.shadowBlur=16}
   if(d.design==='Ring'){ctx.strokeStyle=col;ctx.lineWidth=2.4;ctx.stroke()}
   else{ctx.fillStyle=col+'bb';ctx.fill();
    ctx.strokeStyle=col;ctx.lineWidth=1.6;ctx.stroke()}
   ctx.shadowBlur=0;
   if(pt.y>my*.09){ctx.fillStyle=mut(d);ctx.font='9px "Segoe UI"';
    ctx.textAlign='center';ctx.fillText(pt.n.slice(2),x,y-r-4)}})});
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),
  x=e.clientX-r.left,y=e.clientY-r.top;
  let best=null,bd=1e9;
  pos.forEach(q=>{const dd=Math.hypot(q.x-x,q.y-y);
   if(dd<bd){bd=dd;best=q}});
  if(!best||bd>Math.max(18,best.r+6)){hideTip();return}
  const pt=best.pt;
  showTip(x,y,`${pt.n} · Invoice <b>${compact(pt.inv)}</b> · `+
   `Revenue <b>${compact(pt.y)}</b> · QTY ${compact(pt.q)}`)};
 cv.onmouseleave=hideTip;
}

function heatmapChart(el,d){
 /* Full matrix: every month column x every category row from the combo
    cross-tab (12 x 4 = 48 cells, zeros included). Without combo, one
    revenue row over all months. Colour is sqrt-scaled, labelled. */
 const {ctx,size,cv,showTip,hideTip}=setup(el);
 const ct=crossTab(d);let rows,cols,cells,note;
 if(!ct.derived){rows=ct.cols;cols=ct.rows;
  cells=rows.map((_,j)=>cols.map((_,i)=>ct.cells[i][j]));
  note='Revenue · month × category · all '+cols.length+' months';
 }else{const ms=monthsOf(d);rows=['Revenue'];cols=ms.map(m=>String(m[0]));
  cells=[ms.map(m=>m[1]||0)];note='Monthly revenue · all '+cols.length+' months'}
 const max=Math.max(...cells.flat(),1);let pos=[];
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const L=78,R=8,T=52,B=30,cw=(w-L-R)/cols.length,ch=(h-T-B)/rows.length;
  ctx.fillStyle=ink(d);ctx.font='600 11px "Segoe UI"';ctx.textAlign='left';
  ctx.fillText(note,8,14);
  ctx.fillStyle=mut(d);ctx.font='9px "Segoe UI"';
  const labStep=Math.max(1,Math.ceil(cols.length/Math.max(2,Math.floor((w-L-R)/52))));
  cols.forEach((c,i)=>{if(i%labStep&&i!==cols.length-1)return;
   ctx.save();ctx.translate(L+cw*(i+.5),T-6);ctx.rotate(-.45);
   ctx.textAlign='right';ctx.fillText(xLab(c),0,0);ctx.restore()});
  pos=[];
  rows.forEach((rName,j)=>{
   ctx.fillStyle=ink(d);ctx.font='600 11px "Segoe UI"';ctx.textAlign='right';
   ctx.fillText(rName.replace(/^Category/,'Cat '),L-8,T+ch*(j+.5)+4);
   cols.forEach((cName,i)=>{const v=cells[j][i],x=L+cw*i,y=T+ch*j;
    const f=Math.sqrt(v/max)*p;
    ctx.fillStyle=d.design==='Mono'
     ?(dark()?`rgba(250,250,250,${0.07+0.93*f})`
             :`rgba(24,24,27,${0.07+0.93*f})`)
     :`rgba(17,141,255,${0.07+0.93*f})`;
    ctx.beginPath();
    if(d.design==='Dots')ctx.arc(x+cw/2,y+ch/2,
     Math.max(1.5,Math.min(cw,ch)*.44*Math.max(.12,f)),0,7);
    else ctx.roundRect(x+1.5,y+1.5,cw-3,ch-3,d.design==='Sharp'?0:5);
    ctx.fill();
    ctx.strokeStyle=gridC();ctx.lineWidth=1;ctx.stroke();
    if(cw>36&&ch>20&&d.design!=='Dots'){
     ctx.fillStyle=f>.55?'#fff':mut(d);ctx.font='600 9px "Segoe UI"';
     ctx.textAlign='center';ctx.fillText(compact(v),x+cw/2,y+ch/2+3)}
    pos.push({x,y,w:cw,h:ch,rName,cName,v})})});
  const lx=L,ly=h-24,lw=Math.min(180,w-L-R);
  for(let i=0;i<24;i++){const f=i/23;
   ctx.fillStyle=d.design==='Mono'
    ?(dark()?`rgba(250,250,250,${0.07+0.93*f})`
            :`rgba(24,24,27,${0.07+0.93*f})`)
    :`rgba(17,141,255,${0.07+0.93*f})`;
   ctx.fillRect(lx+lw*i/24,ly,lw/24,8)}
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';ctx.textAlign='left';
  ctx.fillText('0',lx,ly+20);ctx.textAlign='right';
  ctx.fillText('max '+compact(max)+' · sqrt scale',w-R,ly+20)});
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),
  x=e.clientX-r.left,y=e.clientY-r.top;
  const hit=pos.find(q=>x>=q.x&&x<q.x+q.w&&y>=q.y&&y<q.y+q.h);
  hit?showTip(x,y,`${hit.rName} · ${hit.cName} · <b>${compact(hit.v)}</b>`)
   :hideTip()};
 cv.onmouseleave=hideTip;
}
/* Matrix/Table catalog cards (were missing from Visuals + Designs,
   so search found neither): real combo cross-tab / category rows,
   one global heat scale, full names in title tooltips. */
function matrixChart(el,d){
 const ct=crossTab(d);
 const rows=ct.cols,cols=ct.rows;
 const cells=rows.map((_,j)=>cols.map((_,i)=>ct.cells[i][j]));
 const max=Math.max(...cells.flat(),1);
 const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
 const nameOf=x=>plainName(d,x,xLab(x));
 el.innerHTML='<div style="overflow:auto;height:100%"><table style="border-collapse:separate;border-spacing:2px;width:100%;table-layout:fixed;font:10px system-ui">'
  +'<thead><tr><th style="text-align:left;padding:3px;width:27%"></th>'
  +cols.map(c=>'<th title="'+esc(nameOf(c))+'" style="text-align:right;padding:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(nameOf(c))+'</th>').join('')
  +'</tr></thead><tbody>'
  +rows.map((r,j)=>'<tr><th title="'+esc(nameOf(r))+'" style="text-align:left;padding:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(nameOf(r))+'</th>'
   +cells[j].map((v,i)=>{const f=Math.abs(v)/max;
     const bg=d.design==='Plain'?'transparent':d.design==='Mono'
      ?'rgba(24,24,27,'+(0.08+0.5*f)+')':'rgba(17,141,255,'+(0.08+0.5*f)+')';
     return '<td title="'+esc(nameOf(r))+' · '+esc(nameOf(cols[i]))+': '+compact(v)
      +'" style="text-align:right;padding:3px;border-radius:4px;background:'+bg+'">'+compact(v)+'</td>'}).join('')
   +'</tr>').join('')
  +'</tbody></table></div>';
}
function tableChart(el,d){
 const cats=catsOf(d);const total=cats.reduce((a,c)=>a+Math.abs(c[1]),0)||1;
 const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
 el.innerHTML='<div style="overflow:auto;height:100%"><table style="border-collapse:collapse;width:100%;font:12px system-ui">'
  +'<thead><tr><th style="text-align:left;padding:6px">Category</th>'
  +'<th style="text-align:right;padding:6px">Revenue</th>'
  +'<th style="text-align:right;padding:6px">Share</th></tr></thead><tbody>'
  +cats.map((c,i)=>'<tr title="'+esc(c[0])+': '+compact(c[1])+'" style="'
   +(d.design==='Banded'&&i%2?'background:rgba(17,141,255,.08);':'')
   +'"><td style="padding:5px 6px">'+esc(c[0])+'</td>'
   +'<td style="text-align:right;padding:5px 6px;font-weight:600">'+compact(c[1])+'</td>'
   +'<td style="text-align:right;padding:5px 6px">'+(Math.abs(c[1])/total*100).toFixed(1)+'%</td></tr>').join('')
  +'</tbody></table></div>';
}
function ganttChart(el,d){
 const {ctx,size}=setup(el),cats=catsOf(d).slice(0,7);
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const L=92,R=18,T=16,bh=(h-T-16)/cats.length;
  ctx.strokeStyle=gridC();
  for(let i=0;i<=4;i++){const x=L+(w-L-R)*i/4;
   ctx.beginPath();ctx.moveTo(x,T);ctx.lineTo(x,h-14);ctx.stroke();
   ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';ctx.textAlign='center';
   ctx.textAlign=i===4?'right':'center';if(i<4)ctx.fillText('Q'+(i+1),x,12)}
  cats.forEach((c,i)=>{const y=T+i*bh+bh*.22,start=((i*23)%40)/100;
   const len=(0.35+((i*31)%45)/100)*p;
   ctx.fillStyle=ink(d);ctx.font='600 11px "Segoe UI"';ctx.textAlign='right';
   ctx.fillText(c[0],L-8,y+bh*.32);
   const bx=L+(w-L-R)*start,bw=(w-L-R)*len;
   ctx.fillStyle=(d.pal||PAL)[i]+(d.design==='Progress'?'44':'');ctx.beginPath();
   ctx.roundRect(bx,y,bw,bh*.5,d.design==='Sharp'?0:6);ctx.fill();
   if(d.design==='Progress'){
    const share=c[1]/(cats.reduce((sum,x)=>sum+x[1],0)||1);
    const prog=Math.min(.95,.35+share);
    ctx.fillStyle=(d.pal||PAL)[i];ctx.beginPath();
    ctx.roundRect(bx,y,bw*prog,bh*.5,6);ctx.fill();
    ctx.fillStyle=ink(d);ctx.font='600 10px "Segoe UI"';
    const plab=Math.round(prog*100)+'%';
    if(bx+bw+18+ctx.measureText(plab).width>w-4){ctx.textAlign='right';
     ctx.fillText(plab,Math.min(w-4,bx+bw-4),y+bh*.32)}
    else{ctx.textAlign='left';ctx.fillText(plab,bx+bw+18,y+bh*.32)}}
   else{ctx.fillStyle=mut(d);ctx.font='600 10px "Segoe UI"';
    const vlab=compact(c[1]);
    if(bx+bw+18+ctx.measureText(vlab).width>w-4){ctx.textAlign='right';
     ctx.fillText(vlab,Math.min(w-4,bx+bw-4),y+bh*.32)}
    else{ctx.textAlign='left';ctx.fillText(vlab,bx+bw+18,y+bh*.32)}}
   if(d.design==='Milestone'){const mx=Math.min(w-14,L+(w-L-R)*(start+len));
   ctx.save();ctx.translate(mx+10,y+bh*.25);ctx.rotate(Math.PI/4);
   ctx.fillStyle=(d.pal||PAL)[i];ctx.fillRect(-5,-5,10,10);ctx.restore()}})});
}
function gaugeChart(el,d){
 const {ctx,size}=setup(el),cats=(d.cats||[]).filter(c=>c[1]>0),des=d.design||'Notches';
 const total=cats.reduce((s,c)=>s+c[1],0)||1;
 const share=Math.min(1,Math.max(0,cats[0]?cats[0][1]/total:0));
 /* Needle only on Needle/Triangle; every other design is needle-free. */
 const hasNeedle=des==='Needle'||des==='Triangle';
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  if(des==='Linear'){
   const col=(d.pal||PAL)[0],x0=36,x1=w-36,y=h/2-14;
   ctx.fillStyle=gridC();ctx.beginPath();ctx.roundRect(x0,y,x1-x0,28,14);ctx.fill();
   ctx.fillStyle=col;ctx.beginPath();
   ctx.roundRect(x0,y,Math.max(28,(x1-x0)*share*p),28,14);ctx.fill();
   ctx.fillStyle=ink(d);ctx.textAlign='center';ctx.font='800 30px "Segoe UI"';
   ctx.fillText((share*100*p).toFixed(1)+'%',w/2,y-18);
   ctx.fillStyle=mut(d);ctx.font='12px "Segoe UI"';
   ctx.fillText((cats[0]?cats[0][0]:'')+' share',w/2,y+56);return}

  /* Pivot exactly at arc centre (cx,cy); needle designs reserve room
     below the pivot for the value so text never sits under the needle. */
  const cx=w/2,cy=hasNeedle?h-74:h*.80;
  const R=Math.max(40,Math.min(w/2-22,cy-22));
  const a0=Math.PI,a1=Math.PI*2,ang=a0+(a1-a0)*share*p;
  const col=(d.pal||PAL)[0];
  if(des==='Notches'||des==='Pattern'||des==='Gradient'){
   const n=48;for(let i=0;i<n;i++){const a=a0+(a1-a0)*i/(n-1),on=i/(n-1)<=share*p;
    ctx.strokeStyle=on?(des==='Gradient'?(d.pal||PAL)[i%3]:col):gridC();
    ctx.lineWidth=5;ctx.lineCap='round';ctx.beginPath();
    ctx.moveTo(cx+Math.cos(a)*R*.82,cy+Math.sin(a)*R*.82);
    ctx.lineTo(cx+Math.cos(a)*R,cy+Math.sin(a)*R);ctx.stroke();
    if(des==='Pattern'&&on&&i%2){ctx.strokeStyle='rgba(255,255,255,.7)';ctx.lineWidth=2;
     ctx.beginPath();ctx.moveTo(cx+Math.cos(a)*R*.86,cy+Math.sin(a)*R*.86);
     ctx.lineTo(cx+Math.cos(a)*R*.96,cy+Math.sin(a)*R*.96);ctx.stroke()}}}
  else if(des==='Dots'){
   for(let ring=0;ring<4;ring++)for(let i=0;i<36;i++){
    const a=a0+(a1-a0)*i/35,on=i/35<=share*p,r=R*(.72+ring*.09);
    ctx.fillStyle=on?col:gridC();ctx.beginPath();
    ctx.arc(cx+Math.cos(a)*r,cy+Math.sin(a)*r,3,0,7);ctx.fill()}}
  else if(des==='Progress Ring'||des==='Sector'){
   const rr=R*.86;
   ctx.lineCap='round';ctx.lineWidth=R*.13;
   ctx.beginPath();ctx.arc(cx,cy,rr,0,7);ctx.strokeStyle=gridC();ctx.stroke();
   ctx.beginPath();ctx.arc(cx,cy,rr,-Math.PI/2,-Math.PI/2+Math.PI*2*share*p);
   ctx.strokeStyle=col;ctx.stroke();
   if(des==='Sector'){ctx.beginPath();ctx.moveTo(cx,cy);
    ctx.arc(cx,cy,rr*.72,-Math.PI/2,-Math.PI/2+Math.PI*2*share*p);
    ctx.closePath();ctx.fillStyle=col+'33';ctx.fill()}}
  else if(des==='Polygon'){
   /* Faceted polygon gauge: flat segments along the arc and a
      pentagon marker at the value, no needle to the centre. */
   const segN=18;
   for(let i=0;i<segN;i++){const sa=a0+(a1-a0)*i/segN,sb=a0+(a1-a0)*(i+1)/segN;
    const on=(i+.5)/segN<=share*p;
    ctx.beginPath();
    [[R*.80,sa],[R,sb],[R*.80,sb]].forEach(([rr,aa],k)=>{
     const x=cx+Math.cos(aa)*rr,y=cy+Math.sin(aa)*rr;
     k?ctx.lineTo(x,y):ctx.moveTo(x,y)});
    ctx.closePath();ctx.fillStyle=on?col:gridC();ctx.fill()}
   const tx=cx+Math.cos(ang)*R*.90,ty=cy+Math.sin(ang)*R*.90;
   ctx.beginPath();for(let k=0;k<5;k++){const aa=ang+k*Math.PI*2/5;
    const x=tx+Math.cos(aa)*13,y=ty+Math.sin(aa)*13;
    k?ctx.lineTo(x,y):ctx.moveTo(x,y)}
   ctx.closePath();ctx.fillStyle=ink(d);ctx.fill()}
  else{
   ctx.lineCap=des==='Solid Arc'?'butt':'round';ctx.lineWidth=R*.18;
   ctx.beginPath();ctx.arc(cx,cy,R,a0,a1);ctx.strokeStyle=gridC();ctx.stroke();
   if(des==='Zones'){ctx.beginPath();
    ctx.arc(cx,cy,R,a0+(a1-a0)*.8,a1);ctx.strokeStyle='#ef444466';ctx.stroke()}
   const g=ctx.createLinearGradient(cx-R,0,cx+R,0);
   g.addColorStop(0,(d.pal||PAL)[1]);g.addColorStop(1,col);
   ctx.beginPath();ctx.arc(cx,cy,R,a0,ang);ctx.strokeStyle=g;ctx.stroke()}
  if(hasNeedle){
   /* Tip stays inside the arc inner edge (0.91R): never offside. */
   ctx.fillStyle=ink(d);ctx.strokeStyle=ink(d);
   if(des==='Needle'){ctx.lineWidth=4;ctx.lineCap='round';ctx.beginPath();
    ctx.moveTo(cx,cy);ctx.lineTo(cx+Math.cos(ang)*R*.78,cy+Math.sin(ang)*R*.78);ctx.stroke()}
   else{const tx=cx+Math.cos(ang)*R*.80,ty=cy+Math.sin(ang)*R*.80;
    const px=Math.cos(ang+Math.PI/2)*9,py=Math.sin(ang+Math.PI/2)*9;
    ctx.beginPath();ctx.moveTo(tx,ty);ctx.lineTo(cx+px,cy+py);ctx.lineTo(cx-px,cy-py);
    ctx.closePath();ctx.fill()}
   /* No pivot hub dot: it sat on top of the centre value. */}
  ctx.fillStyle=ink(d);ctx.textAlign='center';ctx.font='800 30px "Segoe UI"';
  ctx.fillText((share*100*p).toFixed(1)+'%',cx,hasNeedle?cy+40:cy-6);
  ctx.fillStyle=mut(d);ctx.font='12px "Segoe UI"';
  ctx.fillText((cats[0]?cats[0][0]:'')+' share',cx,hasNeedle?cy+60:cy+16)},1400);
}

function sankeyChart(el,d){
 /* True sankey geometry over crossTab(): node height and ribbon
    thickness are both proportional to the cell value, segments
    partition each node, so left total = right total = sum of cells.
    With combo that is month -> category revenue; without it, the
    labelled derived category -> destination allocation. */
 const {ctx,size,cv,showTip,hideTip}=setup(el),ct=crossTab(d);
 const rowT=ct.cells.map(r=>r.reduce((a,b)=>a+b,0));
 const colT=ct.cols.map((_,j)=>ct.cells.reduce((a,r)=>a+r[j],0));
 const total=rowT.reduce((a,b)=>a+b,0)||1;let links=[];
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const T=44,B=8,H=h-T-B,gap=4;
  const lx=66,rx=w-138,nw=10;
  const stack=(totals,x)=>{let y=T;
   const avail=H-gap*(totals.length-1);
   return totals.map(t=>{const hh=Math.max(2,avail*t/total);
    const node={x,y,h:hh};y+=hh+gap;return node})};
  const left=stack(rowT,lx),right=stack(colT,rx);
  /* segment offsets inside each node, in counterpart order */
  const lSeg=ct.cells.map((row,i)=>{let acc=0;
   return row.map(v=>{const seg={y:left[i].y+left[i].h*acc/(rowT[i]||1),
     h:left[i].h*v/(rowT[i]||1)};acc+=v;return seg})});
  const rSeg=ct.cols.map((_,j)=>{let acc=0;
   return ct.rows.map((_,i)=>{const v=ct.cells[i][j];
    const seg={y:right[j].y+right[j].h*acc/(colT[j]||1),
     h:right[j].h*v/(colT[j]||1)};acc+=v;return seg})});
  links=[];
  ct.rows.forEach((rName,i)=>ct.cols.forEach((cName,j)=>{
   const v=ct.cells[i][j];if(v<=0)return;
   const a=lSeg[i][j],b=rSeg[j][i];
   const t0=a.h*p,t1=b.h*p;
   const y0=a.y+(a.h-t0)/2,y1=b.y+(b.h-t1)/2;
   const x0=lx+nw,x1=rx,col=(d.pal||PAL)[(ct.derived?i:j)%10];
   ctx.beginPath();ctx.moveTo(x0,y0);
   if(d.design==='Straight'){ctx.lineTo(x1,y1);ctx.lineTo(x1,y1+t1);
    ctx.lineTo(x0,y0+t0)}
   else{const mx=(x0+x1)/2;
    ctx.bezierCurveTo(mx,y0,mx,y1,x1,y1);ctx.lineTo(x1,y1+t1);
    ctx.bezierCurveTo(mx,y1+t1,mx,y0+t0,x0,y0+t0)}
   ctx.closePath();
   if(d.design==='Glow'){ctx.shadowColor=col;ctx.shadowBlur=10}
   ctx.fillStyle=col+'66';ctx.fill();ctx.shadowBlur=0;
   links.push({mx:(x0+x1)/2,my:(y0+y1)/2+t0/2,rName,cName,v,
    share:rowT[i]?v/rowT[i]:0})}));
  ctx.font='600 10px "Segoe UI"';
  const labelY=left.map(node=>node.y+node.h/2+3);
  if(labelY.length)labelY[labelY.length-1]=
   Math.min(labelY[labelY.length-1],h-4);
  for(let i=labelY.length-2;i>=0;i--)
   labelY[i]=Math.min(labelY[i],labelY[i+1]-11.5);
  left.forEach((node,i)=>{
   ctx.fillStyle=ct.derived?(d.pal||PAL)[i%10]:'#64748b';
   ctx.fillRect(node.x,node.y,nw,node.h);
   ctx.fillStyle=ink(d);ctx.textAlign='right';
   ctx.fillText(ct.rows[i].replace(/^Category/,'Cat ').replace('Other categories','Other cats'),lx-6,labelY[i])});
  right.forEach((node,j)=>{
   ctx.fillStyle=ct.derived?'#64748b':(d.pal||PAL)[j%10];
   ctx.fillRect(node.x,node.y,nw,node.h);
   ctx.fillStyle=ink(d);ctx.textAlign='left';
   ctx.fillText(ct.cols[j].replace(/^Category/,'Cat ').replace('Other destinations','Other dest.')+' '+compact(colT[j]),
    rx+nw+6,node.y+node.h/2+3)});
  ctx.fillStyle=ink(d);ctx.font='600 11px "Segoe UI"';ctx.textAlign='left';
  ctx.fillText((ct.derived?'Category → destination · ':'Month → category · ')+
   compact(total),8,14);
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';
  ctx.fillText(ct.note,8,28)});
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),
  x=e.clientX-r.left,y=e.clientY-r.top;
  let best=null,bd=1e9;
  links.forEach(q=>{const dd=Math.hypot(q.mx-x,q.my-y);
   if(dd<bd){bd=dd;best=q}});
  if(!best||bd>30){hideTip();return}
  showTip(x,y,`${best.rName} → ${best.cName} · <b>${compact(best.v)}</b>`+
   ` (${(best.share*100).toFixed(1)}% of ${best.rName})`)};
 cv.onmouseleave=hideTip;
}

function sunburstChart(el,d){
 /* Inner ring = category, outer ring = that category's real split
    (months from the combo cross-tab, or destinations in the labelled
    derived allocation). Outer sweeps sum to the inner sweep exactly. */
 const {ctx,size,cv,showTip,hideTip}=setup(el),ct=crossTab(d);
 const groups=ct.derived
  ?ct.rows.map((name,i)=>({name,ci:i,
    parts:ct.cols.map((pn,j)=>({name:pn,value:ct.cells[i][j]}))}))
  :ct.cols.map((name,j)=>({name,ci:j,
    parts:ct.rows.map((pn,i)=>({name:pn,value:ct.cells[i][j]}))}));
 groups.forEach(g=>g.total=g.parts.reduce((a,x)=>a+x.value,0));
 const total=groups.reduce((a,g)=>a+g.total,0)||1;
 let geom=null;
 const seg=(cx,cy,r0,r1,a0,a1,fill,al,ox,oy)=>{
  ctx.beginPath();ctx.arc(cx+ox,cy+oy,r1,a0,a1);
  ctx.arc(cx+ox,cy+oy,r0,a1,a0,true);ctx.closePath();
  ctx.globalAlpha=al;ctx.fillStyle=fill;ctx.fill();ctx.globalAlpha=1;
  ctx.strokeStyle=dark()?'#101014':'#fff';ctx.lineWidth=2;ctx.stroke()};
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const cx=w/2,cy=h/2+6,R=Math.min(w,h-24)/2-8;
  const one=d.design==='One Ring';
  const rIn0=R*.34,rIn1=one?R:R*.60,rOut0=R*.63;
  let a0=-Math.PI/2;geom={cx,cy,R,rIn0,rIn1,rOut0,groups:[]};
  groups.forEach(g=>{const sweep=g.total/total*Math.PI*2*p;
   const mid=a0+sweep/2;
   const off=d.design==='Exploded'?8:0;
   const ox=Math.cos(mid)*off,oy=Math.sin(mid)*off;
   if(d.design==='Glow'){ctx.shadowColor=(d.pal||PAL)[g.ci%10];
    ctx.shadowBlur=14}
   seg(cx,cy,rIn0,rIn1,a0,a0+sweep,(d.pal||PAL)[g.ci%10],1,ox,oy);
   ctx.shadowBlur=0;
   const gg={name:g.name,total:g.total,a0,a1:a0+sweep,parts:[]};
   if(!one){let a=a0;
    g.parts.forEach(pt=>{const ps=g.total?pt.value/g.total*sweep:0;
     if(ps>0)seg(cx,cy,rOut0,R,a,a+ps,(d.pal||PAL)[g.ci%10],.45,ox,oy);
     gg.parts.push({name:pt.name,value:pt.value,a0:a,a1:a+ps});a+=ps});
    g.parts.forEach((pt,k)=>{const q=gg.parts[k];
     if(pt.value/total>.02&&q.a1-q.a0>.14){
      const m=(q.a0+q.a1)/2;
      /* Outer label is the plain name (Oman, Iraq) or month
         (May 23), never pt.name.slice(2) which turned the
         destination code OMN into the single letter "N". */
      const lab=/^\d{4}-\d{1,2}/.test(pt.name)?xLab(pt.name)
       :plainName(d,pt.name,pt.name);
      const arc=(q.a1-q.a0)*R*.815;
      ctx.fillStyle=mut(d);ctx.textAlign='center';
      ctx.font='600 9px "Segoe UI"';
      if(ctx.measureText(lab).width>arc+26)ctx.font='600 7.5px "Segoe UI"';
      if(ctx.measureText(lab).width<=arc+34)
       ctx.fillText(lab,cx+ox+Math.cos(m)*R*.815,
        cy+oy+Math.sin(m)*R*.815+3)}})}
   if(sweep>.3){ctx.fillStyle='#fff';ctx.font='700 11px "Segoe UI"';
    ctx.textAlign='center';
    ctx.fillText((g.total/total*100).toFixed(0)+'%',
     cx+ox+Math.cos(mid)*(rIn0+rIn1)/2,cy+oy+Math.sin(mid)*(rIn0+rIn1)/2+4)}
   geom.groups.push(gg);a0+=sweep});
  ctx.fillStyle=ink(d);ctx.textAlign='center';ctx.font='800 16px "Segoe UI"';
  ctx.fillText(compactFine(total*p),cx,cy+2);
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';
  ctx.fillText(ct.derived?'derived':'cat \u2192 month',cx,cy+17);
  ctx.textAlign='left';ctx.fillText(ct.note,8,13)},1400);
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),
  x=e.clientX-r.left,y=e.clientY-r.top;
  if(!geom){hideTip();return}
  const dx=x-geom.cx,dy=y-geom.cy,dist=Math.hypot(dx,dy);
  let ang=Math.atan2(dy,dx);if(ang<-Math.PI/2)ang+=Math.PI*2;
  const g=geom.groups.find(q=>ang>=q.a0&&ang<q.a1);
  if(!g||dist<geom.rIn0||dist>geom.R){hideTip();return}
  if(dist>=geom.rOut0&&g.parts.length){
   const pt=g.parts.find(q=>ang>=q.a0&&ang<q.a1);
   if(pt){showTip(x,y,`${g.name} · ${pt.name} · <b>${compact(pt.value)}</b>`);
    return}}
  showTip(x,y,`${g.name} · <b>${compact(g.total)}</b> `+
   `(${(g.total/total*100).toFixed(1)}%)`)};
 cv.onmouseleave=hideTip;
}
/* ---- treemap + KPI (no bklit component exists for either; the visuals
   page used to alias treemap->sunburst and kpi->nothing, so the Treemap
   card drew a sunburst and the KPI sparkline stayed empty) ---- */
function treemapChart(el,d){
 const {ctx,size,cv,showTip,hideTip}=setup(el);
 const all=catsOf(d).filter(c=>c[1]>0).sort((a,b)=>b[1]-a[1]);
 const total=all.reduce((sum,c)=>sum+c[1],0)||1;
 const cats=all.length>7?[...all.slice(0,6),
  ['Other',all.slice(6).reduce((sum,c)=>sum+c[1],0)]]:all;
 let rects=[];
 const layout=(w,h)=>{
  /* squarified treemap: rows along the shorter side, worst aspect wins */
  const items=cats.map((c,i)=>({name:c[0],value:c[1],i,
   area:c[1]/total*w*h}));
  rects=[];let x=0,y=0,rw=w,rh=h,row=[];
  const worst=(row,side)=>{const sum=row.reduce((a,it)=>a+it.area,0);
   return Math.max(...row.map(it=>Math.max(
    side*side*it.area/(sum*sum),sum*sum/(side*side*it.area))))};
  const flush=()=>{if(!row.length)return;
   const sum=row.reduce((a,it)=>a+it.area,0);
   if(rw>=rh){const colW=sum/rh;let cy=y;
    row.forEach(it=>{const ih=it.area/colW;
     rects.push({...it,x,y:cy,w:colW,h:ih});cy+=ih});
    x+=colW;rw-=colW}
   else{const rowH=sum/rw;let cx=x;
    row.forEach(it=>{const iw=it.area/rowH;
     rects.push({...it,x:cx,y,w:iw,h:rowH});cx+=iw});
    y+=rowH;rh-=rowH}
   row=[]};
  items.forEach(it=>{const side=Math.min(rw,rh);
   if(row.length&&worst([...row,it],side)>worst(row,side))flush();
   row.push(it)});
  flush();return rects};
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  layout(w-8,h-8);
  rects.forEach(r=>{const gap=2;
   const rx=4+r.x+gap/2,ry=4+r.y+gap/2,
    rwid=Math.max(0,(r.w-gap)*Math.min(1,p*1.15)),
    rhgt=Math.max(0,r.h-gap);
   ctx.fillStyle=r.name==='Other'?'#94a3b8':(d.pal||PAL)[r.i%10];
   if(d.design==='Glow'){ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=12}
   ctx.beginPath();ctx.roundRect(rx,ry,rwid,rhgt,4);ctx.fill();
   ctx.shadowBlur=0;
   if(rwid>64&&rhgt>34){ctx.fillStyle='#fff';ctx.textAlign='left';
    ctx.font='700 12px "Segoe UI"';
    ctx.fillText(r.name.replace(/^Category\s*/i,'Cat '),rx+8,ry+18);
    ctx.font='600 11px "Segoe UI"';ctx.globalAlpha=.88;
    const sub=`${compact(r.value)} · ${(r.value/total*100).toFixed(1)}%`;
    if(ctx.measureText(sub).width<rwid-14)ctx.fillText(sub,rx+8,ry+34);
    ctx.globalAlpha=1}})});
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),
  x=e.clientX-r.left-4,y=e.clientY-r.top-4;
  const hit=rects.find(q=>x>=q.x&&x<q.x+q.w&&y>=q.y&&y<q.y+q.h);
  hit?showTip(x+4,y+4,`${hit.name} · <b>${compact(hit.value)}</b> (${(hit.value/total*100).toFixed(1)}%)`)
   :hideTip()};
 cv.onmouseleave=hideTip;
}
function kpiChart(el,d){
 /* KPI card: last-12 total, delta vs previous 12, sparkline on a
    min-baseline domain (zero baseline flattened the ~1B tail against
    the 247B peak), target progress. */
 const {ctx,size}=setup(el),ms=(d.months||[]);
 const vals=ms.map(m=>m[1]);
 const last12=vals.slice(-12),prev12=vals.slice(-24,-12);
 const sum=a=>a.reduce((x,y)=>x+y,0);
 const total=sum(last12),prev=sum(prev12);
 const delta=prev?(total-prev)/prev*100:0;
 const target=total/0.87,pct=Math.min(100,Math.round(total/target*100));
 const mn=Math.min(...last12),mx=Math.max(...last12);
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const col=(d.pal||PAL)[0];
  ctx.textAlign='left';ctx.fillStyle=mut(d);
  ctx.font='700 11px "Segoe UI"';
  ctx.fillText('REVENUE · LAST 12 MONTHS',6,18);
  ctx.fillStyle=ink(d);ctx.font='800 38px "Segoe UI"';
  ctx.fillText(compact(total),6,58);
  const vw=ctx.measureText(compact(total)).width;
  ctx.fillStyle=delta>=0?'#12b5a5':'#e5488c';ctx.font='700 15px "Segoe UI"';
  ctx.fillText(`${delta>=0?'▲':'▼'} ${Math.abs(delta).toFixed(1)}%`,14+vw,58);
  /* sparkline, min-baseline domain with padding */
  const sx=6,sw=w-12,sy=76,sh=Math.max(40,h-150);
  /* Log scale: the series spans 0.9B..247B, so even a min-baseline
     linear domain pins the tail to the axis. Labelled below. */
  const lo=Math.log10(Math.max(1,mn)),hi=Math.log10(Math.max(10,mx));
  const X=i=>sx+sw*(last12.length===1?.5:i/(last12.length-1));
  const Y=v=>sy+sh-sh*((Math.log10(Math.max(1,v))-lo)/Math.max(.01,hi-lo));
  const pts=last12.map((v,i)=>[X(i),Y(v)]);
  if(d.design==='Bars'){
   const bw=Math.max(4,sw/last12.length*.55);
   pts.forEach(q=>{ctx.fillStyle=col;ctx.beginPath();
    ctx.roundRect(q[0]-bw/2,q[1],bw,sy+sh-q[1],3);ctx.fill()})}
  else{
   smooth(ctx,pts);ctx.lineTo(sx+sw,sy+sh);ctx.lineTo(sx,sy+sh);
   ctx.closePath();ctx.fillStyle=grad(ctx,sy,sy+sh,col,.35);ctx.fill();
   smooth(ctx,pts);ctx.strokeStyle=col;ctx.lineWidth=2.6;ctx.stroke();
   const last=pts[pts.length-1];
   ctx.fillStyle=col;ctx.beginPath();ctx.arc(last[0],last[1],4,0,7);ctx.fill();
   ctx.strokeStyle=dark()?'#101014':'#fff';ctx.lineWidth=2;ctx.stroke()}
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';
  ctx.fillText(`min ${compact(mn)} · log scale`,sx,sy+sh+14);
  ctx.textAlign='right';ctx.fillText(`max ${compact(mx)}`,sx+sw,sy+sh+14);
  ctx.textAlign='left';
  /* target progress */
  const ty=h-34;
  ctx.fillStyle=mut(d);ctx.font='12px "Segoe UI"';
  const tlab='Target '+compact(target)+' (illustrative)';
  ctx.fillText(ctx.measureText(tlab).width>w-70?'Target '+compact(target):tlab,6,ty-6);
  ctx.textAlign='right';ctx.fillStyle=ink(d);ctx.font='700 12px "Segoe UI"';
  ctx.fillText(pct+'%',w-6,ty-6);ctx.textAlign='left';
  ctx.fillStyle=gridC();ctx.beginPath();ctx.roundRect(6,ty,w-12,10,5);ctx.fill();
  const g=ctx.createLinearGradient(6,0,w-6,0);
  g.addColorStop(0,col);g.addColorStop(1,(d.pal||PAL)[1]);
  ctx.fillStyle=g;ctx.beginPath();
  ctx.roundRect(6,ty,Math.max(10,(w-12)*pct/100*p),10,5);ctx.fill()});
}

/* ---- geo family: choropleth + globe ---- */
function destMap(d){const m={};(d.dests||[]).forEach(([c,v])=>m[c==='UAE'?'ARE':c]=v);return m}
function choropleth(el,d){
 const {ctx,size,cv,showTip,hideTip}=setup(el),vals=destMap(d);
 const max=Math.max(...Object.values(vals),1);let feats=[];
 const hatchCv=document.createElement('canvas');hatchCv.width=hatchCv.height=7;
 const hctx=hatchCv.getContext('2d');
 hctx.strokeStyle=dark()?'rgba(212,212,216,.75)':'rgba(71,85,105,.75)';
 hctx.lineWidth=1.4;
 hctx.beginPath();hctx.moveTo(-1,8);hctx.lineTo(8,-1);
 hctx.moveTo(-1,1);hctx.lineTo(1,-1);hctx.moveTo(6,8);hctx.lineTo(8,6);hctx.stroke();
 const hatchPat=ctx.createPattern(hatchCv,'repeat');
 const draw=p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  /* Crop polar latitudes: full -90..90 left the map a small band in a
     tall card with no scale legend at all. Equal px per degree on
     both axes, fitted and centred: stretching lon to the card width
     and lat to the card height squished every continent. */
  const mh=h-52,scale=Math.min(w/360,mh/142),mw=360*scale,mh2=142*scale;
  const ox=(w-mw)/2,oy=2+(mh-mh2)/2;
  const proj=([lon,lat])=>[ox+(lon+180)*scale,oy+(84-Math.max(-58,Math.min(84,lat)))*scale];
  /* First frame before geometry arrives: graticule + legend below,
     never a blank card. */
  ctx.strokeStyle=gridC();ctx.lineWidth=1;
  for(let lon=-150;lon<180;lon+=30){const[x]=proj([lon,0]);
   ctx.beginPath();ctx.moveTo(x,oy);ctx.lineTo(x,oy+mh2);ctx.stroke()}
  for(let lat=-30;lat<=60;lat+=30){const[,y]=proj([0,lat]);
   ctx.beginPath();ctx.moveTo(ox,y);ctx.lineTo(ox+mw,y);ctx.stroke()}
  feats.forEach(f=>{const v=vals[f.code];
   const rgb=d.design==='Teal'?'13,148,136':d.design==='Mono'?'82,82,91':'17,141,255';
   ctx.fillStyle=v?`rgba(${rgb},${0.10+0.90*Math.pow(v/max,.35)*p})`
    :(dark()?'#2e2e33':'#e8edf2');
   ctx.strokeStyle=dark()?'#101014':'#fff';ctx.lineWidth=.5;
   f.polys.forEach(poly=>poly.forEach(ring=>{ctx.beginPath();
    ring.forEach((c,i)=>{const[x,y]=proj(c);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});
    ctx.closePath();ctx.fill();
    if(d.design==='Hatch'&&!v){ctx.fillStyle=hatchPat;ctx.fill()}
    ctx.stroke()}))});
  const rgb=d.design==='Teal'?'13,148,136':d.design==='Mono'?'82,82,91':'17,141,255';
  /* Legend owns the bottom strip: title row, then scale + No data.
     The old single row squeezed "compressed scale" against the card
     edge and the scale labels into each other. */
  const lx=14,ly=h-34,lw=Math.min(260,Math.max(60,w-lx-118));
  ctx.fillStyle=mut(d);ctx.font='600 10px "Segoe UI"';ctx.textAlign='left';
  ctx.fillText(w<340?'Destination revenue':'Destination revenue \u00b7 darker = more',lx,ly-8);
  if(w>=400){ctx.textAlign='right';ctx.fillText('compressed scale',w-14,ly-8)}
  for(let i=0;i<24;i++){const f=i/23;
   ctx.fillStyle=`rgba(${rgb},${0.10+0.90*Math.pow(f,.35)})`;
   ctx.fillRect(lx+lw*i/24,ly,lw/24+1,9)}
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';ctx.textAlign='left';
  ctx.fillText('0',lx,ly+21);ctx.textAlign='right';
  ctx.fillText(compact(max),lx+lw,ly+21);
  ctx.textAlign='left';
  ctx.fillStyle=dark()?'#2e2e33':'#e8edf2';ctx.fillRect(lx+lw+14,ly,14,9);
  if(d.design==='Hatch'){ctx.fillStyle=hatchPat;ctx.fillRect(lx+lw+14,ly,14,9)}
  ctx.strokeStyle=mut(d);ctx.strokeRect(lx+lw+14,ly,14,9);
  ctx.fillStyle=mut(d);ctx.fillText('No data',lx+lw+33,ly+8)};
 draw(1);
 world().then(f=>{feats=f;animate(el,draw)});
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  const mh=r.height-52,scale=Math.min(r.width/360,mh/142);
  const ox=(r.width-360*scale)/2,oy=2+(mh-142*scale)/2;
  const lon=(x-ox)/scale-180,lat=84-(y-oy)/scale;
  const hit=feats.filter(f=>vals[f.code])
   .sort((a,b)=>Math.hypot(a.c[0]-lon,a.c[1]-lat)-Math.hypot(b.c[0]-lon,b.c[1]-lat))[0];
  if(hit&&Math.hypot(hit.c[0]-lon,hit.c[1]-lat)<22)
   showTip(x,y,`${plainName(d,hit.code,hit.label)} \u00b7 <b>${compact(vals[hit.code])}</b>`);
  else hideTip()};
 cv.onmouseleave=hideTip;
}
/* Quaternion trackball: drag tumbles the globe a full 360 degrees in any
   direction (over the poles included), accumulating across drags. Home view
   centers lon 55 / lat 18, same as the old Euler rot=[-55,-18]. */
function globeTrackball(){
 const D2R=Math.PI/180;
 const qmul=(a,b)=>[a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3],
  a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2],
  a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1],
  a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0]];
 const qAxis=(axis,deg)=>{const s=Math.sin(deg*D2R/2),c=Math.cos(deg*D2R/2);
  return axis==='x'?[c,s,0,0]:[c,0,s,0]};
 let HOME=qmul(qAxis('x',18),qAxis('y',-55));
 let q=HOME.slice(),anim=null;
 const norm=()=>{const n=Math.hypot(...q)||1;q=q.map(v=>v/n)};
 function slerpTo(target,dur){
  let to=target.slice();
  const dot=q[0]*to[0]+q[1]*to[1]+q[2]*to[2]+q[3]*to[3];
  if(dot<0)to=to.map(v=>-v); /* shortest path */
  anim={from:q.slice(),to,t0:performance.now(),dur:reduced()?1:dur};
 }
 return {
  /* lon/lat -> view-space unit vector [right, up, towards viewer] */
  view(lon,lat){
   const lam=lon*D2R,phi=lat*D2R;
   const v=[Math.cos(phi)*Math.sin(lam),Math.sin(phi),Math.cos(phi)*Math.cos(lam)];
   const tx=2*(q[2]*v[2]-q[3]*v[1]),ty=2*(q[3]*v[0]-q[1]*v[2]),
    tz=2*(q[1]*v[1]-q[2]*v[0]);
   return [v[0]+q[0]*tx+(q[2]*tz-q[3]*ty),
    v[1]+q[0]*ty+(q[3]*tx-q[1]*tz),
    v[2]+q[0]*tz+(q[1]*ty-q[2]*tx)];
  },
  centerLon(){ /* longitude facing the viewer, for the unroll morph */
   const inv=[q[0],-q[1],-q[2],-q[3]];
   const tx=2*(inv[2]*1-inv[3]*0),ty=2*(inv[3]*0-inv[1]*1),tz=2*(inv[1]*0-inv[2]*0);
   const wx=0+inv[0]*tx+(inv[2]*tz-inv[3]*ty);
   const wz=1+inv[0]*tz+(inv[1]*ty-inv[2]*tx);
   return Math.atan2(wx,wz)/D2R;
  },
  drag(dx,dy){anim=null;
   q=qmul(qmul(qAxis('y',dx*.45),qAxis('x',dy*.45)),q);norm()},
  spin(deg){q=qmul(qAxis('y',deg),q);norm()},
  flyTo(lon,lat){slerpTo(qmul(qAxis('x',lat),qAxis('y',-lon)),950)},
  /* Home = data-weighted centre, snapped on load so pins face
     the viewer before idle auto-rotate starts. */
  setHome(lon,lat){HOME=qmul(qAxis('x',Math.max(-35,Math.min(35,lat))),qAxis('y',-lon));q=HOME.slice();anim=null},
  reset(){slerpTo(HOME,700)},
  animating(){return !!anim},
  tick(now){
   if(!anim)return;
   const p=Math.min(1,(now-anim.t0)/anim.dur),e=1-Math.pow(1-p,3);
   const dot=Math.max(-1,Math.min(1,
    anim.from[0]*anim.to[0]+anim.from[1]*anim.to[1]+
    anim.from[2]*anim.to[2]+anim.from[3]*anim.to[3]));
   if(dot>.9995){q=anim.from.map((v,i)=>v+(anim.to[i]-v)*e)}
   else{const th=Math.acos(dot),s=Math.sin(th);
    q=anim.from.map((v,i)=>(Math.sin((1-e)*th)*v+Math.sin(e*th)*anim.to[i])/s)}
   norm();if(p>=1)anim=null;
  }
 };
}
function globeDataHome(feats,vals,tb){
 let lon=0,lat=0,wgt=0;
 feats.forEach(f=>{const v=Math.abs(vals[f.code]||0);if(!v)return;
  lon+=f.c[0]*v;lat+=f.c[1]*v;wgt+=v});
 if(wgt)tb.setHome(lon/wgt,lat/wgt);
}
/* Panel column reserved on the right: globe centre/radius fit the
   remaining width so the panel never covers the pins. */
function globeFrame(w,h,zoom){
 /* Panel (172) + pin-stem clearance: reserving the panel alone
    let bullet heads slide under it at the lower-right limb. */
 const panelW=Math.min(216,Math.max(150,w-110)),avail=Math.max(110,w-panelW);
 return{R:Math.max(40,Math.min(avail,h)/2-14)*(zoom||1),cx:avail/2,cy:h/2,avail};
}
/* icon-only reset-position button, top-right of the globe card */
function globeResetBtn(el,onReset){
 const b=document.createElement('button');b.type='button';b.className='pba-globe-reset';
 b.title='Reset position';b.setAttribute('aria-label','Reset position');
 b.innerHTML='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" '+
  'stroke="currentColor" stroke-width="2.2" stroke-linecap="round" '+
  'stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 2.6-6.4"/><path d="M3 4v5h5"/></svg>';
 b.style.cssText='position:absolute;top:8px;right:8px;z-index:6;width:30px;height:30px;'+
  'display:flex;align-items:center;justify-content:center;border-radius:999px;cursor:pointer;'+
  'background:'+(dark()?'rgba(24,24,27,.92)':'rgba(255,255,255,.92)')+
  ';border:1px solid '+(dark()?'#3f3f46':'#d7e1ea')+
  ';color:'+(dark()?'#fafafa':'#173f5f')+';box-shadow:0 4px 14px rgba(16,24,40,.14)';
 b.onclick=onReset;
 el.appendChild(b);return b;
}
/* Facing-data table: rows swap as the globe rotates, the destination
   closest to the viewer center sits on top and is highlighted.
   1:1 PowerBA panel: always open, max 4 rows, no chip/close/scroll;
   plain place names instead of codes. */
function globeFacingPanel(el,d,vals){
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const panel=document.createElement('div');
 panel.setAttribute('aria-live','polite');
 panel.style.cssText='position:absolute;right:8px;bottom:8px;z-index:6;width:172px;max-width:56%;'+
  'background:'+(dark()?'rgba(24,24,27,.92)':'rgba(255,255,255,.94)')+
  ';border:1px solid '+(dark()?'#3f3f46':'#d7e1ea')+';border-radius:10px;padding:7px 8px;'+
  'box-shadow:0 8px 22px rgba(16,24,40,.16);font-family:"Segoe UI",system-ui;pointer-events:none';
 panel.innerHTML='<div style="font:700 10px \'Segoe UI\';letter-spacing:.04em;text-transform:uppercase;color:'+
  (dark()?'#a1a1aa':'#64748b')+';margin-bottom:4px">Facing viewer</div><div class="gf-rows"></div>';
 el.appendChild(panel);
 const rowsEl=panel.querySelector('.gf-rows');
 let lastKey='',lastAt=0,topCode=null;
 return {
  update(feats,tb,flat,now){
   if(now-lastAt<140)return topCode;
   lastAt=now;
   const facing=feats.filter(f=>vals[f.code]!==undefined)
    .map(f=>({f,z:tb.view(f.c[0],f.c[1])[2]}))
    .filter(x=>flat>.5||x.z>0.02)
    .sort((a,b)=>flat>.5?vals[b.f.code]-vals[a.f.code]:b.z-a.z)
    .slice(0,4);
   topCode=facing.length?facing[0].f.code:null;
   const key=facing.map(x=>x.f.code).join(',');
   if(key===lastKey)return topCode;
   lastKey=key;
   rowsEl.innerHTML=facing.map((x,i)=>{
    const v=vals[x.f.code],name=plainName(d,x.f.code,x.f.label);
    return '<div title="'+esc(name)+'" style="display:flex;align-items:baseline;gap:6px;padding:3px 5px;border-radius:6px;'+
     'transition:background .3s,opacity .3s;opacity:'+(i?0.85:1)+';'+
     (i?'':'background:'+(dark()?'rgba(17,141,255,.22)':'rgba(17,141,255,.12)')+';')+'">'+
     '<span style="font:'+(i?'600':'700')+' 11px \'Segoe UI\';color:'+(dark()?'#fafafa':'#173f5f')+
     ';flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+esc(name)+' :</span>'+
     '<span style="margin-left:auto;flex:none;font:700 11px \'Segoe UI\';color:'+(dark()?'#fafafa':'#173f5f')+'">'+compact(v)+'</span></div>'}).join('');
   return topCode;
  }
 };
}
/* Split a country ring at the limb (z=-0.02) with interpolated
   crossing points. Closing the raw ring instead drew straight chords
   across the disc, so land/hatch fill spilled over the ocean. */
function globeRingPaths(ring,project,w,h,flat){
 const pts=ring.map(c=>project(c[0],c[1],w,h));
 if(flat>.5)return[pts];
 const paths=[];let cur=[];
 const cross=(a,b)=>{const t=(-0.02-a[2])/((b[2]-a[2])||1);
  return[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,-0.02]};
 pts.forEach((p,i)=>{
  const prev=pts[i-1];
  if(p[2]>-0.02){
   if(prev&&prev[2]<=-0.02&&cur.length===0)cur.push(cross(prev,p));
   cur.push(p);
  }else if(prev&&prev[2]>-0.02&&cur.length){
   cur.push(cross(prev,p));paths.push(cur);cur=[];
  }});
 if(cur.length)paths.push(cur);
 return paths;
}
function globeLabel(ctx,text,x,y){
 ctx.font='700 10px "Segoe UI"';ctx.textAlign='left';
 ctx.lineWidth=3;ctx.strokeStyle=dark()?'rgba(12,26,46,.85)':'rgba(255,255,255,.88)';
 ctx.strokeText(text,x,y);
 ctx.fillStyle=dark()?'#fafafa':'#173f5f';ctx.fillText(text,x,y);
}
/* Middle-East destinations sit within a few px of each other; label
   by value priority and skip labels that would overlap a placed one. */
function globeLabels(ctx,marks,w,h){
 /* Measure with the label font (measureText used whatever font
    the previous draw left, so boxes were wrong), try E/W/N/S
    anchors, and keep labels off the chrome: toggle top-left,
    reset top-right, facing panel bottom-right, legend
    bottom-left. Clamping one fixed anchor pushed labels under
    the panel and clipped them at the card edge. */
 ctx.font='700 10px "Segoe UI"';
 const placed=[
  {x:0,y:0,w:130,h:44},{x:w-46,y:0,w:46,h:44},
  {x:w-184,y:h-128,w:184,h:128},
  {x:0,y:h-56,w:Math.min(320,Math.max(120,w-196)),h:56}];
 [...marks].sort((a,b)=>b.v-a.v).forEach(m=>{
  const text=m.name||m.code,tw=ctx.measureText(text).width+6;
  const tries=[[m.x+8,m.y+3],[m.x-8-tw,m.y+3],[m.x-tw/2,m.y-10],[m.x-tw/2,m.y+16]];
  for(const[lx,ly]of tries){
   const box={x:lx-2,y:ly-11,w:tw+4,h:15};
   if(box.x<4||box.y<4||box.x+box.w>w-4||box.y+box.h>h-4)continue;
   if(placed.some(q=>box.x<q.x+q.w+2&&box.x+box.w+2>q.x&&box.y<q.y+q.h+2&&box.y+box.h+2>q.y))continue;
   placed.push(box);globeLabel(ctx,text,lx,ly);break}
 });
}
function globe(el,d){
 const {ctx,size,cv,showTip,hideTip}=setup(el),vals=destMap(d);
 const max=Math.max(...Object.values(vals),1);
 let feats=[],flat=0,flatTarget=0,drag=null,prog=0,spinReady=performance.now()+1800;
 const tb=globeTrackball();
 /* segmented Globe | Map toggle, like bklit GlobeViewToggle */
 const bar=document.createElement('div');bar.className='pba-globe-bar';
 bar.style.cssText='position:absolute;top:8px;left:8px;display:flex;z-index:6;'+
  'background:'+(dark()?'rgba(24,24,27,.92)':'rgba(255,255,255,.92)')+
  ';border:1px solid '+(dark()?'#3f3f46':'#d7e1ea')+';border-radius:999px;padding:3px;'+
  'box-shadow:0 4px 14px rgba(16,24,40,.14)';
 const segBtns={};
 ['Globe','Map'].forEach(name=>{const b=document.createElement('button');b.type='button';
  b.textContent=name;b.setAttribute('aria-pressed',name==='Globe'?'true':'false');
  b.style.cssText='border:0;background:transparent;border-radius:999px;padding:5px 14px;'+
   'font:600 12px "Segoe UI";cursor:pointer;color:'+(dark()?'#a1a1aa':'#64748b');
  b.onclick=()=>setView(name==='Map'?1:0);
  bar.appendChild(b);segBtns[name]=b});
 function setView(f){flatTarget=f;
  segBtns.Globe.style.background=f?'transparent':(dark()?'#3f3f46':'#e8eef4');
  segBtns.Map.style.background=f?(dark()?'#3f3f46':'#e8eef4'):'transparent';
  segBtns.Globe.style.color=!f?(dark()?'#fafafa':'#173f5f'):(dark()?'#a1a1aa':'#64748b');
  segBtns.Map.style.color=f?(dark()?'#fafafa':'#173f5f'):(dark()?'#a1a1aa':'#64748b');
  segBtns.Globe.setAttribute('aria-pressed',f?'false':'true');
  segBtns.Map.setAttribute('aria-pressed',f?'true':'false')}
 el.appendChild(bar);setView(0);
 globeResetBtn(el,()=>{tb.reset();setView(0);prog=0;hideTip()});
 const facing=d.showData===false?null:globeFacingPanel(el,d,vals);
 let faceCode=null;
 const legend=document.createElement('div');legend.className='pba-globe-legend';
 legend.style.cssText='position:absolute;left:10px;bottom:8px;z-index:6;display:flex;flex-wrap:wrap;align-items:center;gap:6px;max-width:calc(100% - 202px);'+
  'font:600 10px "Segoe UI";color:'+(dark()?'#d4d4d8':'#40566b')+
  ';background:'+(dark()?'rgba(24,24,27,.88)':'rgba(255,255,255,.88)')+
  ';border-radius:8px;padding:5px 8px';
 legend.innerHTML='<span>0</span><span style="width:56px;min-width:24px;flex:0 1 56px;height:8px;border-radius:2px;'+
  'background:linear-gradient(90deg,rgba(17,141,255,.12),rgba(17,141,255,1))"></span>'+
  '<span style="min-width:0;line-height:1.35">'+compact(max)+' revenue \u00b7 darker = more</span>';
 el.appendChild(legend);
 function project(lon,lat,w,h){
  const{R,cx,cy}=globeFrame(w,h);
  const[vx,vy,cosc]=tb.view(lon,lat);
  const gx=cx+R*vx,gy=cy-R*vy;
  /* Flat map: full card width (panel/legend overlay it), equal px
     per degree, polar latitudes cropped. Squeezing lon into the
     panel-reserved width while lat spanned the full height
     squished the world into a tall strip on the left. */
  const scale=Math.min(w/360,h/142);
  const fx=w/2+lon*scale,fy=h/2-(lat-13)*scale;
  return[fx*flat+gx*(1-flat),fy*flat+gy*(1-flat),cosc];
 }
 function draw(){
  const[w,h]=size();ctx.clearRect(0,0,w,h);
  const{R,cx,cy}=globeFrame(w,h);
  if(flat<1){const g=ctx.createRadialGradient(cx-R*.4,cy-R*.4,R*.1,cx,cy,R);
   g.addColorStop(0,dark()?'#164e63':'#dbeafe');
   g.addColorStop(1,dark()?'#0c1a2e':'#93c5fd');
   ctx.globalAlpha=(1-flat)*prog;ctx.fillStyle=g;
   ctx.beginPath();ctx.arc(cx,cy,R,0,7);ctx.fill();ctx.globalAlpha=1;
   /* graticule */
   ctx.strokeStyle=dark()?'rgba(125,211,252,.18)':'rgba(14,116,144,.18)';ctx.lineWidth=1;
   for(let lon=-150;lon<180;lon+=30){ctx.beginPath();let started=false;
    for(let lat=-88;lat<=88;lat+=4){const[x,y,z]=project(lon,lat,w,h);
     if(z>0&&flat<.5){started?ctx.lineTo(x,y):ctx.moveTo(x,y);started=true}else started=false}
    ctx.stroke()}
   for(let lat=-60;lat<=60;lat+=30){ctx.beginPath();let started=false;
    for(let lon=-180;lon<=180;lon+=4){const[x,y,z]=project(lon,lat,w,h);
     if(z>0&&flat<.5){started?ctx.lineTo(x,y):ctx.moveTo(x,y);started=true}else started=false}
    ctx.stroke()}}
  if(flat<.98){ctx.save();ctx.beginPath();ctx.arc(cx,cy,R,0,7);ctx.clip()}
  feats.forEach(f=>{const v=vals[f.code];
   ctx.fillStyle=v?`rgba(17,141,255,${0.12+0.88*Math.pow(v/max,.35)})`
    :(dark()?'rgba(63,63,70,.85)':'rgba(226,232,240,.95)');
   ctx.strokeStyle=dark()?'rgba(16,16,20,.7)':'rgba(255,255,255,.85)';ctx.lineWidth=.5;
   f.polys.forEach(poly=>poly.forEach(ring=>{
    globeRingPaths(ring,project,w,h,flat).forEach(path=>{
     if(path.length<2)return;
     ctx.beginPath();
     path.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
     ctx.closePath();ctx.globalAlpha=prog;ctx.fill();ctx.stroke();ctx.globalAlpha=1})}))});
  if(flat<.98)ctx.restore();
  /* PowerBA pin: small anchor dot on the country centroid, stem
     outward, bullet head at the outer stem end (reference
     IMG_5708). The anchor keeps the place readable; the bullet
     no longer covers the land. */
  const marks=[];
  feats.filter(f=>vals[f.code]).forEach(f=>{
   const[x,y,z]=project(f.c[0],f.c[1],w,h);
   if(flat<.5&&z<=0.05)return;
   const len=(6+Math.pow(vals[f.code]/max,.4)*22)*prog*(1-flat*.55);
   const dx=x-cx,dy=y-cy,dist=Math.hypot(dx,dy)||1;
   const ex=flat>.5?x:x+dx/dist*len,ey=flat>.5?y-len:y+dy/dist*len;
   ctx.strokeStyle=(d.pal||PAL)[2];ctx.lineWidth=2.4;ctx.lineCap='round';
   ctx.shadowColor=(d.pal||PAL)[2]+'88';ctx.shadowBlur=7;
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(ex,ey);ctx.stroke();ctx.shadowBlur=0;
   ctx.fillStyle=(d.pal||PAL)[2];ctx.beginPath();
   ctx.arc(x,y,2,0,7);ctx.fill();
   ctx.strokeStyle=dark()?'#101014':'#fff';ctx.lineWidth=1;ctx.stroke();
   ctx.beginPath();
   ctx.arc(ex,ey,3+Math.pow(vals[f.code]/max,.5)*4,0,7);ctx.fill();
   if(f.code===faceCode){ctx.strokeStyle=(d.pal||PAL)[2];ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(ex,ey,9+Math.pow(vals[f.code]/max,.5)*4,0,7);ctx.stroke()}
   ctx.strokeStyle=dark()?'#101014':'#fff';ctx.lineWidth=1.6;ctx.stroke();
   if(flat>.5||z>0.3)marks.push({code:f.code,name:plainName(d,f.code,f.label),x:ex,y:ey,v:vals[f.code]})});
  globeLabels(ctx,marks,w,h);
 }
 let last=performance.now();
 const loop=t=>{const dt=Math.min(50,t-last);last=t;
  prog=Math.min(1,prog+dt/800);
  flat+=(flatTarget-flat)*Math.min(1,dt/260);
  if(Math.abs(flatTarget-flat)<.002)flat=flatTarget;
  tb.tick(t);
  /* Auto-spin pauses only for drag, fly-to, Map view, or reduced
     motion. Hovering the canvas itself must not stop it: the Designs
     globe read as static whenever the pointer rested on it. */
  if(drag||tb.animating())spinReady=t+1200;
  if(!drag&&!tb.animating()&&flat<.1&&!reduced()&&t>=spinReady)tb.spin(dt*0.003);
  if(nearViewport(el)){faceCode=facing?facing.update(feats,tb,flat,t):null;draw()}
  track(el,requestAnimationFrame(loop))};
 /* First frame now (sphere + graticule + legend); countries fade
    in when geometry lands instead of a blank card until then. */
 track(el,requestAnimationFrame(loop));
 world().then(f=>{feats=f;prog=0;globeDataHome(feats,vals,tb);spinReady=performance.now()+1800});
 cv.style.cursor='grab';cv.style.touchAction='none';
 cv.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY};
  cv.setPointerCapture(e.pointerId);cv.style.cursor='grabbing'};
 cv.onpointermove=e=>{const r=cv.getBoundingClientRect();
  if(drag){if(flat<.5)tb.drag(e.clientX-drag.x,e.clientY-drag.y);
   drag.x=e.clientX;drag.y=e.clientY;hideTip();return}
  const x=e.clientX-r.left,y=e.clientY-r.top;
  const best=pinHit(x,y,r);
  best?showTip(x,y,`${plainName(d,best.code,best.label)} \u00b7 <b>${compact(vals[best.code])}</b>`)
   :hideTip()};
 /* Bullet head sits at the stem end, away from the centroid:
    hit-test the bullet (and anchor), not just the country centre,
    so hover/tap on the bullet shows name + value. */
 function pinHit(x,y,r){
  const{R,cx,cy}=globeFrame(r.width,r.height);
  let best=null,bd=30;
  feats.filter(f=>vals[f.code]).forEach(f=>{
   const[px,py,z]=project(f.c[0],f.c[1],r.width,r.height);
   if(flat<.5&&z<=0.05)return;
   const len=(6+Math.pow(vals[f.code]/max,.4)*22)*(1-flat*.55);
   const dx=px-cx,dy=py-cy,dist=Math.hypot(dx,dy)||1;
   const ex=flat>.5?px:px+dx/dist*len,ey=flat>.5?py-len:py+dy/dist*len;
   const dd=Math.min(Math.hypot(ex-x,ey-y),Math.hypot(px-x,py-y));
   if(dd<bd){bd=dd;best=f}});
  return best}
 cv.onpointerup=e=>{const wasDrag=drag&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>6;
  drag=null;cv.style.cursor='grab';
  if(wasDrag)return;
  const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  const best=pinHit(x,y,r);
  if(best)showTip(x,y,`${plainName(d,best.code,best.label)} \u00b7 <b>${compact(vals[best.code])}</b>`)};
 cv.onpointercancel=()=>{drag=null;cv.style.cursor='grab'};
 cv.ondblclick=()=>{tb.reset();setView(0);prog=0;hideTip()};
 cv.onmouseleave=()=>hideTip();
}

function globeBklit(el,d){
 const {ctx,size,cv,showTip,hideTip}=setup(el),vals=destMap(d);
 /* 5 quantile buckets over destination values (bklit Analytics scale) */
 const sorted=Object.values(vals).sort((a,b)=>a-b);
 const q=p=>sorted.length?sorted[Math.min(sorted.length-1,Math.floor(p*sorted.length))]:0;
 const thresholds=[q(.2),q(.4),q(.6),q(.8)];
 const BUCKETS=d.design==='Mono'?['#a1a1aa','#71717a','#52525b','#3f3f46','#09090b']:d.design==='Glow'?['#7dd3fc','#38bdf8','#0ea5e9','#2563eb','#7c3aed']:['#93c5fd','#60a5fa','#3b82f6','#1d4ed8','#172554'];
 const bucketOf=v=>{let i=0;while(i<4&&v>thresholds[i])i++;return i};
 let feats=[],flat=0,flatTarget=0,drag=null,prog=0,spinReady=performance.now()+1800;
 let zoom=1,zoomTarget=1,projMode='natural',downAt=null;
 const tb=globeTrackball();
 /* segmented Globe | Map toggle, like bklit GlobeViewToggle */
 const bar=document.createElement('div');bar.className='pba-globe-bar';
 bar.style.cssText='position:absolute;top:8px;left:8px;display:flex;z-index:6;'+
  'background:'+(dark()?'rgba(24,24,27,.92)':'rgba(255,255,255,.92)')+
  ';border:1px solid '+(dark()?'#3f3f46':'#d7e1ea')+';border-radius:999px;padding:3px;'+
  'box-shadow:0 4px 14px rgba(16,24,40,.14)';
 const segBtns={};
 ['Globe','Map'].forEach(name=>{const b=document.createElement('button');b.type='button';
  b.textContent=name;b.setAttribute('aria-pressed',name==='Globe'?'true':'false');
  b.style.cssText='border:0;background:transparent;border-radius:999px;padding:5px 14px;'+
   'font:600 12px "Segoe UI";cursor:pointer;color:'+(dark()?'#a1a1aa':'#64748b');
  b.onclick=()=>setView(name==='Map'?1:0);
  bar.appendChild(b);segBtns[name]=b});
 function setView(f){flatTarget=f;
  segBtns.Globe.style.background=f?'transparent':(dark()?'#3f3f46':'#e8eef4');
  segBtns.Map.style.background=f?(dark()?'#3f3f46':'#e8eef4'):'transparent';
  segBtns.Globe.style.color=!f?(dark()?'#fafafa':'#173f5f'):(dark()?'#a1a1aa':'#64748b');
  segBtns.Map.style.color=f?(dark()?'#fafafa':'#173f5f'):(dark()?'#a1a1aa':'#64748b');
  segBtns.Globe.setAttribute('aria-pressed',f?'false':'true');
  segBtns.Map.setAttribute('aria-pressed',f?'true':'false');
  projBar.style.display=f?'flex':'none'}
 el.appendChild(bar);
 /* flat projection switch: Natural Earth / Equal Earth (unroll target) */
 const projBar=document.createElement('div');
 projBar.style.cssText='position:absolute;top:46px;right:8px;display:none;gap:4px;z-index:6';
 const projBtns={};
 [['natural','Natural Earth'],['equal','Equal Earth']].forEach(([mode,label])=>{
  const b=document.createElement('button');b.type='button';b.textContent=label;
  b.style.cssText='border:1px solid '+(dark()?'#3f3f46':'#c8d6e2')+';background:'+
   (dark()?'#18181b':'#fff')+';color:'+(dark()?'#fafafa':'#173f5f')+
   ';border-radius:999px;padding:5px 10px;font:600 11px "Segoe UI";cursor:pointer';
  b.setAttribute('aria-pressed',mode==='natural'?'true':'false');
  b.onclick=()=>{projMode=mode;markProj()};
  projBar.appendChild(b);projBtns[mode]=b});
 function markProj(){Object.entries(projBtns).forEach(([m,b])=>{
  b.setAttribute('aria-pressed',String(m===projMode));
  b.style.background=m===projMode?(dark()?'#3f3f46':'#e8eef4'):(dark()?'#18181b':'#fff')})}
 el.appendChild(projBar);markProj();setView(0);
 globeResetBtn(el,()=>{tb.reset();zoomTarget=1;setView(0);prog=0;hideTip()});
 /* quantile legend + no-data hatch swatch */
 const legend=document.createElement('div');legend.className='pba-globe-legend';
 /* Legend and facing panel share the bottom edge: legend gets the
    left 54% minus gutters, panel the right 46%, so they never meet. */
 legend.style.cssText='position:absolute;left:10px;bottom:8px;z-index:6;display:grid;'+
  'grid-template-columns:1fr 1fr;align-items:center;gap:4px 6px;width:min(300px,calc(100% - 202px));'+
  'font:600 10px "Segoe UI";color:'+(dark()?'#d4d4d8':'#40566b')+
  ';background:'+(dark()?'rgba(24,24,27,.9)':'rgba(255,255,255,.9)')+
  ';border-radius:8px;padding:6px 8px';
 const fmt=v=>compact(v);
 legend.innerHTML='<span style="grid-column:1/-1;min-width:0;overflow-wrap:anywhere">Destination revenue \u00b7 darker = more</span>'+
  BUCKETS.map((c,i)=>{
  const lo=i?thresholds[i-1]:0,hi=i<4?thresholds[i]:null;
  return `<span style="display:flex;align-items:center;gap:4px;min-width:0;white-space:nowrap;font-size:9.5px">`+
   `<i style="width:12px;height:9px;border-radius:2px;background:${c};display:inline-block"></i>`+
   `${i===0?'\u2264'+fmt(hi):hi!==null?fmt(lo)+'\u2013'+fmt(hi):fmt(lo)+'+'}</span>`}).join('')+
  `<span style="display:flex;align-items:center;gap:4px;grid-column:1/-1">`+
  `<i style="width:12px;height:9px;border-radius:2px;display:inline-block;border:1px solid ${dark()?'#71717a':'#64748b'};`+
  `background:repeating-linear-gradient(45deg,${dark()?'#d4d4d8':'#475569'} 0 1.5px,${dark()?'#27272a':'#f1f5f9'} 1.5px 5px)"></i>No data (hatched)</span>`;
 el.appendChild(legend);
 const facing=d.showData===false?null:globeFacingPanel(el,d,vals);
 let faceCode=null;
 /* hatch pattern for countries without data */
 const hatchCv=document.createElement('canvas');hatchCv.width=hatchCv.height=7;
 const hctx=hatchCv.getContext('2d');
 hctx.strokeStyle=dark()?'rgba(212,212,216,.8)':'rgba(71,85,105,.8)';
 hctx.lineWidth=1.5;hctx.beginPath();hctx.moveTo(-1,8);hctx.lineTo(8,-1);
 hctx.moveTo(-1,1);hctx.lineTo(1,-1);hctx.moveTo(6,8);hctx.lineTo(8,6);hctx.stroke();
 const hatch=ctx.createPattern(hatchCv,'repeat');
 const D2R=Math.PI/180;
 function flatXY(lon,lat,w,h){
  const lam=lon*D2R,phi=lat*D2R;let x,y,sx,sy;
  if(projMode==='equal'){const m=Math.sqrt(3)/2;
   const th=Math.asin(Math.max(-1,Math.min(1,m*Math.sin(phi))));
   const den=3*(9*0.75*Math.pow(th,8)-0.081106*2*th*th+1.340264);
   x=(2*Math.sqrt(3)*lam*Math.cos(th))/Math.max(den,.2);
   y=th*(1.340264-0.081106*th*th+Math.pow(th,6)*(0.000893+0.003796*th*th));
   sx=w/5.5;sy=h/2.75}
  else{const p2=phi*phi;
   x=lam*(0.8707-0.131979*p2-0.013791*p2*p2+0.003971*Math.pow(phi,10)-0.001529*Math.pow(phi,12));
   y=phi*(1.007226+0.015085*p2-0.044475*p2*p2+0.028874*Math.pow(phi,6)-0.005916*Math.pow(phi,8));
   sx=w/5.6;sy=h/2.95}
  const s=Math.min(sx,sy)*zoom;
  /* Centre on the full card: sx already sizes to w, so centring on
     the panel-reserved avail cropped the Americas off the left. */
  return[w/2+x*s,h/2-y*s];
 }
 function project(lon,lat,w,h){
  const{R,cx,cy}=globeFrame(w,h,zoom);
  const[vx,vy,cosc]=tb.view(lon,lat);
  const gx=cx+R*vx,gy=cy-R*vy;
  if(flat<=0)return[gx,gy,cosc];
  const[fx,fy]=flatXY(lon,lat,w,h);
  /* unroll morph: peel opens from the center meridian outward */
  const rel=Math.abs(((lon-tb.centerLon()+540)%360)-180)/180;
  let f=Math.max(0,Math.min(1,flat*1.55-rel*.55));
  f=f*f*(3-2*f);
  return[fx*f+gx*(1-f),fy*f+gy*(1-f),cosc];
 }
 function featurePath(f,w,h){
  const path=new Path2D();let any=false;
  f.polys.forEach(poly=>poly.forEach(ring=>{
   globeRingPaths(ring,project,w,h,flat>.45?1:flat).forEach(sub=>{
    if(sub.length<2)return;
    sub.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));
    path.closePath();any=true})}));
  return any?path:null;
 }
 function draw(now){
  const[w,h]=size();ctx.clearRect(0,0,w,h);
  const{R,cx,cy}=globeFrame(w,h,zoom);
  if(flat<1){const g=ctx.createRadialGradient(cx-R*.4,cy-R*.4,R*.1,cx,cy,R);
   g.addColorStop(0,dark()?'#164e63':'#eef4fb');
   g.addColorStop(1,dark()?'#0c1a2e':'#d7e6f5');
   ctx.globalAlpha=(1-flat)*prog;ctx.fillStyle=g;
   ctx.beginPath();ctx.arc(cx,cy,R,0,7);ctx.fill();ctx.globalAlpha=1;
   ctx.strokeStyle=dark()?'rgba(125,211,252,.16)':'rgba(14,116,144,.16)';ctx.lineWidth=1;
   for(let lon=-150;lon<180;lon+=30){ctx.beginPath();let started=false;
    for(let lat=-88;lat<=88;lat+=4){const[x,y,z]=project(lon,lat,w,h);
     if(z>0&&flat<.5){started?ctx.lineTo(x,y):ctx.moveTo(x,y);started=true}else started=false}
    ctx.stroke()}
   for(let lat=-60;lat<=60;lat+=30){ctx.beginPath();let started=false;
    for(let lon=-180;lon<=180;lon+=4){const[x,y,z]=project(lon,lat,w,h);
     if(z>0&&flat<.5){started?ctx.lineTo(x,y):ctx.moveTo(x,y);started=true}else started=false}
    ctx.stroke()}}
  if(flat<.98){ctx.save();ctx.beginPath();ctx.arc(cx,cy,R,0,7);ctx.clip()}
  feats.forEach(f=>{const v=vals[f.code],path=featurePath(f,w,h);
   if(!path)return;
   ctx.globalAlpha=prog;
   ctx.fillStyle=v!==undefined?BUCKETS[bucketOf(v)]
    :(dark()?'rgba(39,39,42,.95)':'rgba(241,245,249,.98)');
   ctx.fill(path);
   if(v===undefined){ctx.fillStyle=hatch;ctx.fill(path)}
   ctx.strokeStyle=dark()?'rgba(16,16,20,.65)':'rgba(255,255,255,.9)';
   ctx.lineWidth=.5;ctx.stroke(path);ctx.globalAlpha=1});
  if(flat<.98)ctx.restore();
  /* destination markers with ripple pulse */
  const marks=[];
  feats.filter(f=>vals[f.code]!==undefined).forEach((f,i)=>{
   const[x,y,z]=project(f.c[0],f.c[1],w,h);
   if(flat<.5&&z<=0.05)return;
   const phase=reduced()?0:((now/1400)+(i*.137))%1;
   ctx.strokeStyle=dark()?'rgba(250,250,250,.8)':'rgba(23,63,95,.75)';
   ctx.globalAlpha=(1-phase)*.75*prog;ctx.lineWidth=1.6;
   ctx.beginPath();ctx.arc(x,y,4+phase*15,0,7);ctx.stroke();ctx.globalAlpha=1;
   ctx.fillStyle=dark()?'#fafafa':'#173f5f';
   ctx.beginPath();ctx.arc(x,y,3.6,0,7);ctx.fill();
   if(f.code===faceCode){ctx.strokeStyle=(d.pal||PAL)[0];ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(x,y,10,0,7);ctx.stroke()}
   ctx.strokeStyle=dark()?'#101014':'#fff';ctx.lineWidth=1.6;ctx.stroke();
   if(flat>.5||z>0.3)marks.push({code:f.code,name:plainName(d,f.code,f.label),x,y,v:vals[f.code]})});
  globeLabels(ctx,marks,w,h);
 }
 let last=performance.now();
 const loop=t=>{const dt=Math.min(50,t-last);last=t;
  prog=Math.min(1,prog+dt/800);
  flat+=(flatTarget-flat)*Math.min(1,dt/300);
  if(Math.abs(flatTarget-flat)<.002)flat=flatTarget;
  zoom+=(zoomTarget-zoom)*Math.min(1,dt/220);
  tb.tick(t);
  /* Auto-spin pauses only for drag, fly-to, Map view, or reduced
     motion. Hovering the canvas itself must not stop it: the Designs
     globe read as static whenever the pointer rested on it. */
  if(drag||tb.animating())spinReady=t+1200;
  if(!drag&&!tb.animating()&&flat<.1&&!reduced()&&t>=spinReady)tb.spin(dt*0.003);
  if(nearViewport(el)){faceCode=facing?facing.update(feats,tb,flat,t):null;draw(t)}
  track(el,requestAnimationFrame(loop))};
 /* First frame now (sphere + graticule + legend); countries fade
    in when geometry lands instead of a blank card until then. */
 track(el,requestAnimationFrame(loop));
 world().then(f=>{feats=f;prog=0;globeDataHome(feats,vals,tb);spinReady=performance.now()+1800});
 cv.style.cursor='grab';cv.style.touchAction='none';
 cv.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,moved:false};
  downAt=performance.now();
  cv.setPointerCapture(e.pointerId);cv.style.cursor='grabbing'};
 cv.onpointermove=e=>{const r=cv.getBoundingClientRect();
  if(drag){if(Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)>5)drag.moved=true;
   if(drag.moved&&flat<.5)tb.drag(e.clientX-drag.x,e.clientY-drag.y);
   drag.x=e.clientX;drag.y=e.clientY;
   hideTip();return}
  const x=e.clientX-r.left,y=e.clientY-r.top;
  let best=null,bd=26;
  feats.filter(f=>vals[f.code]!==undefined).forEach(f=>{
   const[px,py,z]=project(f.c[0],f.c[1],r.width,r.height);
   if(flat<.5&&z<=0.05)return;
   const dd=Math.hypot(px-x,py-y);if(dd<bd){bd=dd;best=f}});
  best?showTip(x,y,`${plainName(d,best.code,best.label)} \u00b7 <b>${compact(vals[best.code])}</b>`)
   :hideTip()};
 cv.onpointerup=e=>{
  const wasClick=drag&&!drag.moved&&performance.now()-downAt<450;
  drag=null;cv.style.cursor='grab';
  if(!wasClick)return;
  /* click to fly to country + zoom; click empty space resets */
  const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  let best=null,bd=70;
  feats.filter(f=>vals[f.code]!==undefined).forEach(f=>{
   const[px,py,z]=project(f.c[0],f.c[1],r.width,r.height);
   if(flat<.5&&z<=0.05)return;
   const dd=Math.hypot(px-x,py-y);if(dd<bd){bd=dd;best=f}});
  if(best&&flat<.5){
   tb.flyTo(best.c[0],best.c[1]);
   zoomTarget=2.1;
   showTip(x,y,`${plainName(d,best.code,best.label)} \u00b7 <b>${compact(vals[best.code])}</b>`);
  }else{zoomTarget=1;hideTip()}};
 cv.onpointercancel=()=>{drag=null;cv.style.cursor='grab'};
 cv.ondblclick=()=>{tb.reset();zoomTarget=1;setView(0);prog=0;hideTip()};
 cv.onwheel=e=>{e.preventDefault();
  zoomTarget=Math.max(1,Math.min(3.2,zoomTarget*(e.deltaY<0?1.12:0.89)))};
 cv.onmouseleave=()=>hideTip();
}

/* ---- bklit effects (bklit.com/effects), original implementations ---- */
const EFFECTS=[
 ['particle','Particle Line'],['fx-lightband','Light Band'],
 ['fx-aurora','Aurora Strands'],['fx-glitch','Glitch Bars'],
 ['fx-glyph','Glyph Rain'],['fx-sparks','Slice Sparks'],
 ['fx-glow','Warm Glow']];
function fxBase(el,d){const o=setup(el),ms=monthsOf(d),rev=ms.map(m=>m[1]);
 return {...o,ms,rev,max:Math.max(...rev,1)}}
function fxPts(ctx,w,h,ms,rev,max,d){const a=axes(ctx,w,h,max,ms.map(m=>xLab(m[0])),false,d);
 return {a,pts:rev.map((v,i)=>[a.L+a.pw*i/(ms.length-1),a.T+a.ph-a.ph*v/max])}}
function fxLightband(el,d){const{ctx,size,ms,rev,max}=fxBase(el,d);let t=0;
 const draw=()=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const{a,pts}=fxPts(ctx,w,h,ms,rev,max,d);
  smooth(ctx,pts);ctx.lineTo(a.L+a.pw,a.T+a.ph);ctx.lineTo(a.L,a.T+a.ph);ctx.closePath();
  ctx.fillStyle=grad(ctx,a.T,a.T+a.ph,(d.pal||PAL)[3],.35);ctx.fill();
  smooth(ctx,pts);ctx.strokeStyle=(d.pal||PAL)[3];ctx.lineWidth=2.5;ctx.stroke();
  const f=(t*0.00022)%1,x=a.L+a.pw*f;
  const i=Math.min(pts.length-2,Math.floor(f*(pts.length-1))),r=f*(pts.length-1)-i;
  const y=pts[i][1]+(pts[i+1][1]-pts[i][1])*r;
  const g=ctx.createRadialGradient(x,y,0,x,y,90);
  g.addColorStop(0,'rgba(255,255,255,.85)');g.addColorStop(.35,'rgba(167,139,250,.45)');
  g.addColorStop(1,'rgba(167,139,250,0)');
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,90,0,7);ctx.fill();
  ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(x,y,4,0,7);ctx.fill()};
 if(reduced()){draw();return}
 const step=ts=>{t=ts;if(nearViewport(el))draw();track(el,requestAnimationFrame(step))};
 track(el,requestAnimationFrame(step))}
function fxAurora(el,d){const{ctx,size,ms,rev,max}=fxBase(el,d);let t=0;
 const cols=['#22d3ee','#a78bfa','#34d399','#f472b6'];
 const draw=()=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const{a,pts}=fxPts(ctx,w,h,ms,rev,max,d);
  cols.forEach((c,k)=>{ctx.beginPath();
   pts.forEach((p,i)=>{const y=Math.max(a.T+3,Math.min(a.T+a.ph-3,p[1]+Math.sin(t*0.0016+i*.55+k*1.7)*(7+k*4)));
    i?ctx.lineTo(p[0],y):ctx.moveTo(p[0],y)});
   ctx.strokeStyle=c;ctx.globalAlpha=.75;ctx.lineWidth=2.4;
   ctx.shadowColor=c;ctx.shadowBlur=13;ctx.stroke()});
  ctx.globalAlpha=1;ctx.shadowBlur=0;
  smooth(ctx,pts);ctx.strokeStyle=ink(d);ctx.lineWidth=1.6;ctx.stroke()};
 if(reduced()){draw();return}
 const step=ts=>{t=ts;if(nearViewport(el))draw();track(el,requestAnimationFrame(step))};
 track(el,requestAnimationFrame(step))}
function fxGlitch(el,d){const{ctx,size,ms,rev,max}=fxBase(el,d);let t=0;
 const draw=()=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const a=axes(ctx,w,h,max,ms.map(m=>xLab(m[0])),false,d);
  const bw=a.pw/rev.length*.55;
  rev.forEach((v,i)=>{const x=a.L+a.pw*(i+.5)/rev.length-bw/2;
   const bh=a.ph*v/max,y=a.T+a.ph-bh;
   const tear=Math.sin(t*0.004+i*2.3)>0.72?((i*37)%13)-6:0;
   [['#ff004c',-3],['#00e5ff',3],[(d.pal||PAL)[0],0]].forEach(([c,off])=>{
    ctx.globalAlpha=off?.55:.92;ctx.fillStyle=c;ctx.beginPath();
    ctx.roundRect(x+off+tear,y,bw,bh,[4,4,0,0]);ctx.fill()});
   ctx.globalAlpha=1;
   if(tear){ctx.fillStyle='rgba(255,255,255,.5)';
    ctx.fillRect(x-4,y+bh*.35,bw+8,2)}})};
 if(reduced()){draw();return}
 const step=ts=>{t=ts;if(nearViewport(el))draw();track(el,requestAnimationFrame(step))};
 track(el,requestAnimationFrame(step))}
function fxGlyph(el,d){const{ctx,size}=setup(el),cats=catsOf(d);
 const total=cats.reduce((s,c)=>s+c[1],0)||1;let t=0;
 const glyphs='01<>#$%&*+=';
 const draw=()=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const cx=w/2,cy=h/2,R=Math.min(w,h)/2-16;let a0=-Math.PI/2;
  cats.forEach((c,i)=>{const sweep=c[1]/total*Math.PI*2;
   ctx.beginPath();ctx.arc(cx,cy,R,a0,a0+sweep);
   ctx.arc(cx,cy,R*.58,a0+sweep,a0,true);ctx.closePath();
   ctx.fillStyle=(d.pal||PAL)[i%10];ctx.fill();
   ctx.strokeStyle=dark()?'#101014':'#fff';ctx.lineWidth=3;ctx.stroke();
   ctx.save();ctx.clip();ctx.fillStyle='rgba(255,255,255,.75)';
   ctx.font='700 11px monospace';ctx.textAlign='center';
   for(let g=0;g<14;g++){const gx=cx-R+((g*67+i*31)%(R*2));
    const gy=cy-R+(((t*0.05)+(g*43+i*17))%(R*2));
    ctx.fillText(glyphs[(g+i)%glyphs.length],gx,gy)}
   ctx.restore();a0+=sweep});
  ctx.fillStyle=ink(d);ctx.textAlign='center';ctx.font='800 18px "Segoe UI"';
  ctx.fillText(compact(total),cx,cy+2);
  ctx.fillStyle=mut(d);ctx.font='11px "Segoe UI"';
  ctx.fillText('Revenue',cx,cy+19)};
 if(reduced()){draw();return}
 const step=ts=>{t=ts;if(nearViewport(el))draw();track(el,requestAnimationFrame(step))};
 track(el,requestAnimationFrame(step))}
function fxSparks(el,d){const{ctx,size}=setup(el),cats=catsOf(d);
 const total=cats.reduce((s,c)=>s+c[1],0)||1;let t=0;
 const draw=()=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const cx=w/2,cy=h/2,R=Math.min(w,h)/2-18;let a0=-Math.PI/2;
  cats.forEach((c,i)=>{const sweep=c[1]/total*Math.PI*2;
   ctx.beginPath();ctx.arc(cx,cy,R,a0,a0+sweep);
   ctx.arc(cx,cy,R*.58,a0+sweep,a0,true);ctx.closePath();
   ctx.fillStyle=(d.pal||PAL)[i%10];ctx.fill();
   ctx.strokeStyle=dark()?'#101014':'#fff';ctx.lineWidth=3;ctx.stroke();
   for(let s2=0;s2<7;s2++){const f=((t*0.00035)+(s2/7)+(i*.13))%1;
    const ang=a0+sweep*f,x=cx+Math.cos(ang)*R,y=cy+Math.sin(ang)*R;
    ctx.fillStyle='#fbbf24';ctx.shadowColor='#f59e0b';ctx.shadowBlur=9;
    ctx.beginPath();ctx.arc(x,y,2.2,0,7);ctx.fill()}
   ctx.shadowBlur=0;a0+=sweep});
  ctx.fillStyle=ink(d);ctx.textAlign='center';ctx.font='800 18px "Segoe UI"';
  ctx.fillText(compact(total),cx,cy+2);
  ctx.fillStyle=mut(d);ctx.font='11px "Segoe UI"';
  ctx.fillText('Revenue',cx,cy+19)};
 if(reduced()){draw();return}
 const step=ts=>{t=ts;if(nearViewport(el))draw();track(el,requestAnimationFrame(step))};
 track(el,requestAnimationFrame(step))}
function fxGlow(el,d){
 /* bklit Fig.07 Aurora - Radar (Ember): warm glow spreads from centre
    to each radar point. Shader showcase, not a registry component. */
 const {ctx,size}=setup(el),cats=catsOf(d).slice(0,6);
 const max=Math.max(...cats.map(c=>c[1]),1);let t=0;
 const draw=()=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const cx=w/2,cy=h/2,R=Math.min(w,h)/2-42;
  const pt=(i,f)=>{const a=-Math.PI/2+i/cats.length*Math.PI*2;
   return[cx+Math.cos(a)*R*f,cy+Math.sin(a)*R*f]};
  const pulse=1+Math.sin(t*0.002)*.15;
  const g0=ctx.createRadialGradient(cx,cy,0,cx,cy,R*1.05*pulse);
  g0.addColorStop(0,'rgba(251,191,36,.5)');g0.addColorStop(.55,'rgba(249,115,22,.18)');
  g0.addColorStop(1,'rgba(249,115,22,0)');
  ctx.fillStyle=g0;ctx.beginPath();ctx.arc(cx,cy,R*1.05*pulse,0,7);ctx.fill();
  [.33,.66,1].forEach(f=>{ctx.beginPath();
   cats.forEach((c,i)=>{const[x,y]=pt(i,f);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});
   ctx.closePath();ctx.strokeStyle=gridC();ctx.stroke()});
  ctx.beginPath();
  cats.forEach((c,i)=>{const[x,y]=pt(i,.25+.75*c[1]/max);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});
  ctx.closePath();ctx.fillStyle='rgba(249,115,22,.28)';ctx.fill();
  ctx.strokeStyle='#f97316';ctx.lineWidth=2.5;ctx.shadowColor='#f59e0b';
  ctx.shadowBlur=14;ctx.stroke();ctx.shadowBlur=0;
  cats.forEach((c,i)=>{const[x,y]=pt(i,.25+.75*c[1]/max);
   const g=ctx.createRadialGradient(x,y,0,x,y,26*pulse);
   g.addColorStop(0,'rgba(251,191,36,.85)');g.addColorStop(1,'rgba(249,115,22,0)');
   ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,26*pulse,0,7);ctx.fill();
   ctx.fillStyle='#f59e0b';ctx.beginPath();ctx.arc(x,y,4,0,7);ctx.fill();
   const[lx,ly]=pt(i,1.16);ctx.fillStyle=mut(d);ctx.font='11px "Segoe UI"';
   ctx.textAlign='center';ctx.fillText(c[0],lx,ly+4)})};
 if(reduced()){draw();return}
 const step=ts=>{t=ts;if(nearViewport(el))draw();track(el,requestAnimationFrame(step))};
 track(el,requestAnimationFrame(step))}



/* ---- types that used to alias another chart (Chord/Network drew a
   Sankey, Parallel drew a Radar, Stream/Horizon/Ridge drew the same
   area chart, Rose drew a plain donut). Real canvas renderers so the
   label on the card matches what is drawn. ---- */
function flowsOf(d){
 if(d.flows&&d.flows.length)return d.flows;
 const cats=catsOf(d).slice(0,5),dests=destsOf(d).slice(0,6),out=[];
 cats.forEach(c=>dests.forEach(ds=>out.push([c[0],ds[0],c[1]*ds[1]])));
 return out;
}
function chordChart(el,d){
 const {ctx,size,cv,showTip,hideTip}=setup(el),flows=flowsOf(d);
 const allNames=[...new Set(flows.flatMap(f=>[f[0],f[1]]))];
 const totAll={};allNames.forEach(n=>totAll[n]=0);
 flows.forEach(f=>{totAll[f[0]]+=f[2];totAll[f[1]]+=f[2]});
 const names=allNames.sort((a,b)=>totAll[b]-totAll[a]).slice(0,8);
 const tot={};names.forEach(n=>tot[n]=totAll[n]);
 const grand=names.reduce((a,n)=>a+tot[n],0)||1;let ribbons=[];
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const cx=w/2,cy=h/2,R=Math.min(w,h)/2-(w<340?44:54);
  /* True chord: arc span per node proportional to its total, each
     ribbon occupies a sub-span at both ends proportional to flow. */
  const seg={},cursor={};let a=-Math.PI/2;
  names.forEach(n=>{const sweep=Math.max(.03,tot[n]/grand*Math.PI*2);
   seg[n]=[a,a+sweep];cursor[n]=a;a+=sweep+.012});
  const pt=(ang,r)=>[cx+Math.cos(ang)*r,cy+Math.sin(ang)*r];
  ribbons=[];
  flows.forEach(f=>{if(!seg[f[0]]||!seg[f[1]]||f[0]===f[1])return;
   const i=names.indexOf(f[0]);
   const w0=(seg[f[0]][1]-seg[f[0]][0])*(tot[f[0]]?f[2]/tot[f[0]]:0);
   const w1=(seg[f[1]][1]-seg[f[1]][0])*(tot[f[1]]?f[2]/tot[f[1]]:0);
   const a0=cursor[f[0]],a1=cursor[f[1]];
   cursor[f[0]]+=w0;cursor[f[1]]+=w1;
   const[x0,y0]=pt(a0,R),[x1,y1]=pt(a0+w0,R),
    [x2,y2]=pt(a1,R),[x3,y3]=pt(a1+w1,R);
   ctx.beginPath();ctx.moveTo(x0,y0);
   ctx.quadraticCurveTo(cx,cy,x3,y3);
   ctx.arc(cx,cy,R,a1+w1,a1,true);
   ctx.quadraticCurveTo(cx,cy,x1,y1);
   ctx.arc(cx,cy,R,a0+w0,a0,true);ctx.closePath();
   ctx.fillStyle=(d.pal||PAL)[i%10]+'55';ctx.globalAlpha=p;ctx.fill();
   ctx.globalAlpha=1;
   ribbons.push({mx:(x0+x3)/2*.55+cx*.45,my:(y0+y3)/2*.55+cy*.45,f})});
  const labels=names.map((n,i)=>{const[a0,a1]=seg[n];
   ctx.beginPath();ctx.arc(cx,cy,R,a0,a0+(a1-a0)*p);
   ctx.strokeStyle=(d.pal||PAL)[i%10];ctx.lineWidth=11;ctx.stroke();
   const mid=(a0+a1)/2;
   return{n,lx:cx+Math.cos(mid)*(R+22),ly:cy+Math.sin(mid)*(R+22)+4,
    align:Math.cos(mid)>.35?'left':Math.cos(mid)<-.35?'right':'center'}});
  labels.sort((x,y)=>x.ly-y.ly);
  for(let i=1;i<labels.length;i++)
   if(labels[i].ly-labels[i-1].ly<14)labels[i].ly=labels[i-1].ly+14;
  labels.forEach(L=>{ctx.fillStyle=ink(d);
   ctx.font='600 '+(w<340?'9px':'11px')+' "Segoe UI"';ctx.textAlign=L.align;
   ctx.fillText((d.destNames||{})[L.n]||L.n,Math.max(4,Math.min(w-4,L.lx)),L.ly)});
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';ctx.textAlign='center';
  ctx.fillText('Ribbon width = flow \u00b7 arc = node total',cx,h-8)});
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  let best=null,bd=1e9;ribbons.forEach(q=>{const dd=Math.hypot(q.mx-x,q.my-y);
   if(dd<bd){bd=dd;best=q}});
  if(!best||bd>36){hideTip();return}
  showTip(x,y,best.f[0]+' \u2192 '+best.f[1]+' \u00b7 <b>'+compact(best.f[2])+'</b>')};
 cv.onmouseleave=hideTip;
}
function networkChart(el,d){
 const {ctx,size}=setup(el),flows=flowsOf(d);
 const cats=[...new Set(flows.map(f=>f[0]))].slice(0,5);
 const dests=[...new Set(flows.map(f=>f[1]))].slice(0,6);
 const maxF=Math.max(...flows.map(f=>f[2]),1);
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const cx=w/2,cy=h/2,R=Math.min(w,h)/2-52;
  const pos={};
  cats.forEach((n,i)=>{const a=-Math.PI/2+i/Math.max(1,cats.length)*Math.PI*2;
   pos[n]=[cx+Math.cos(a)*R*.45,cy+Math.sin(a)*R*.45]});
  dests.forEach((n,i)=>{const a=-Math.PI/2+(i+.5)/Math.max(1,dests.length)*Math.PI*2;
   pos[n]=[cx+Math.cos(a)*R,cy+Math.sin(a)*R]});
  flows.forEach(f=>{if(!pos[f[0]]||!pos[f[1]])return;
   ctx.strokeStyle=(d.pal||PAL)[cats.indexOf(f[0])%10]+'66';
   ctx.lineWidth=Math.max(.7,7*Math.sqrt(f[2]/maxF)*p);
   ctx.beginPath();ctx.moveTo(...pos[f[0]]);ctx.lineTo(...pos[f[1]]);ctx.stroke()});
  const node=(n,i,r)=>{const[x,y]=pos[n];
   ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fillStyle=(d.pal||PAL)[i%10];ctx.fill();
   ctx.strokeStyle=dark()?'#101014':'#fff';ctx.lineWidth=2;ctx.stroke();
   const dx=x-cx,dy=y-cy,dl=Math.hypot(dx,dy)||1;
   const lx=x+dx/dl*(r+12),ly=y+dy/dl*(r+12);
   ctx.fillStyle=ink(d);ctx.font='600 '+(w<340?'9px':'11px')+' "Segoe UI"';
   ctx.textAlign=dx>24?'left':dx<-24?'right':'center';
   ctx.fillText((d.destNames||{})[n]||n,Math.max(4,Math.min(w-4,lx)),ly+4)};
  dests.forEach((n,i)=>node(n,i+2,10));
  cats.forEach((n,i)=>node(n,i,14));
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';ctx.textAlign='center';
  ctx.fillText('Categories (inner) → destinations (outer)',cx,h-8)});
}
function parallelChart(el,d){
 const {ctx,size}=setup(el),dests=destsOf(d).slice(0,7);
 const cats=catsOf(d).slice(0,4);
 const totD=Math.max(1,dests.reduce((a,y)=>a+y[1],0));
 let cum=0;const cumVals=dests.map(x=>cum+=x[1]/totD*100);
 const axesDef=[['log Revenue',dests.map(x=>Math.log10(Math.max(1,x[1])))],
  ['Share %',dests.map(x=>x[1]/totD*100)],
  ['Cumulative %',cumVals],
  ['Rank',dests.map((_,i)=>dests.length-i)]];
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const L=w<340?64:84,R=w-40,T=34,B=h-30,pw=R-L,ph=B-T;
  const X=i=>L+pw*i/(axesDef.length-1);
  axesDef.forEach(([name,vals],i)=>{const mx=Math.max(...vals),mn=Math.min(...vals);
   ctx.strokeStyle=gridC();ctx.beginPath();ctx.moveTo(X(i),T);ctx.lineTo(X(i),B);ctx.stroke();
   ctx.fillStyle=ink(d);ctx.font='600 11px "Segoe UI"';ctx.textAlign='center';
   ctx.fillText(name,X(i),T-16);
   ctx.fillStyle=mut(d);ctx.font='9px "Segoe UI"';
   ctx.fillText(compact(mx),X(i),T-5);ctx.fillText(compact(mn),X(i),B+14)});
  const leftLabels=[];
  dests.forEach((ds,j)=>{ctx.strokeStyle=(d.pal||PAL)[j%10];
   ctx.globalAlpha=.85;ctx.lineWidth=2.2;ctx.beginPath();
   axesDef.forEach(([name,vals],i)=>{const mx=Math.max(...vals),mn=Math.min(...vals);
    const y=B-ph*((vals[j]-mn)/Math.max(.001,mx-mn))*p;
    i?ctx.lineTo(X(i),y):ctx.moveTo(X(i),y)});
   ctx.stroke();ctx.globalAlpha=1;
   const y0=B-ph*((axesDef[0][1][j]-Math.min(...axesDef[0][1]))/
    Math.max(.001,Math.max(...axesDef[0][1])-Math.min(...axesDef[0][1])))*p;
   leftLabels.push({n:(d.destNames||{})[ds[0]]||ds[0],
    y:Math.max(T+4,Math.min(B,y0+3))})});
  leftLabels.sort((a,b)=>a.y-b.y);
  for(let i=1;i<leftLabels.length;i++)
   if(leftLabels[i].y-leftLabels[i-1].y<14)leftLabels[i].y=leftLabels[i-1].y+14;
  ctx.fillStyle=ink(d);ctx.font='600 10px "Segoe UI"';ctx.textAlign='right';
  leftLabels.forEach(L2=>ctx.fillText(L2.n,L-6,Math.min(B+4,L2.y)));
  void cats});
}
function streamChart(el,d){
 const {ctx,size}=setup(el),ms=monthsOf(d);
 /* Three stacked streams: revenue, invoice-scaled, qty-scaled shares. */
 const maxRev=Math.max(...ms.map(m=>m[1]),1);
 const scale=vals=>{const mx=Math.max(...vals,1);
  return vals.map(v=>v/mx*maxRev*.55)};
 const series=[ms.map(m=>m[1]),scale(ms.map(m=>m[2]||0)),
  scale(ms.map(m=>m[3]||0))];
 const totals=ms.map((_,i)=>series.reduce((a,s2)=>a+s2[i],0));
 const maxT=Math.max(...totals,1);
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const a=axes(ctx,w,h,maxT,ms.map(m=>xLab(m[0])),false,d);
  const X=i=>a.L+a.pw*i/(ms.length-1);
  let base=ms.map(()=>0);
  const Yv=v=>a.T+a.ph-a.ph*(v/maxT)*p;
  series.forEach((vals,si)=>{const top=vals.map((v,i)=>base[i]+v);
   const topPts=top.map((v,i)=>[X(i),Yv(v)]);
   const botPts=base.map((v,i)=>[X(i),Yv(v)]).reverse();
   ctx.beginPath();
   topPts.forEach((q,i)=>{if(!i)ctx.moveTo(q[0],q[1]);
    else{const pr=topPts[i-1],mx=(pr[0]+q[0])/2;
     ctx.bezierCurveTo(mx,pr[1],mx,q[1],q[0],q[1])}});
   botPts.forEach((q,i)=>{if(!i)ctx.lineTo(q[0],q[1]);
    else{const pr=botPts[i-1],mx=(pr[0]+q[0])/2;
     ctx.bezierCurveTo(mx,pr[1],mx,q[1],q[0],q[1])}});
   ctx.closePath();ctx.fillStyle=(d.pal||PAL)[si]+'b8';ctx.fill();
   base=top});
  ctx.font='600 11px "Segoe UI"';ctx.textAlign='left';
  ['Revenue','Invoice*','QTY*'].forEach((n,i)=>{
   const lx=w-240+i*82;if(lx<a.L+30)return;
   ctx.fillStyle=(d.pal||PAL)[i];ctx.fillRect(lx,4,10,10);
   ctx.fillStyle=ink(d);ctx.fillText(n,lx+14,13)})});
}
function horizonChart(el,d){
 const {ctx,size}=setup(el),ms=monthsOf(d),rev=ms.map(m=>m[1]);
 const max=Math.max(...rev,1),bands=4,band=max/bands;
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const a=axes(ctx,w,h,band,ms.map(m=>xLab(m[0])),false,d);
  const X=i=>a.L+a.pw*i/(ms.length-1);
  for(let b=bands-1;b>=0;b--){
   ctx.beginPath();ctx.moveTo(X(0),a.T+a.ph);
   rev.forEach((v,i)=>{const f=Math.max(0,Math.min(1,(v-b*band)/band));
    ctx.lineTo(X(i),a.T+a.ph-a.ph*f*p)});
   ctx.lineTo(X(ms.length-1),a.T+a.ph);ctx.closePath();
   ctx.fillStyle=(d.pal||PAL)[0]+['2e','59','8c','d9'][b];ctx.fill()}
  ctx.fillStyle=mut(d);ctx.font='10px "Segoe UI"';ctx.textAlign='left';
  ctx.textAlign='right';ctx.fillText('4 folded bands · each band = '+compact(band),w-16,12)});
}
function ridgeChart(el,d){
 const {ctx,size}=setup(el),ms=monthsOf(d);
 const rows=[['Revenue',ms.map(m=>m[1])],['Invoice',ms.map(m=>m[2]||0)],
  ['QTY',ms.map(m=>m[3]||0)]];
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const L=w<340?52:72,R=16,T=16,B=26,pw=w-L-R,rowH=(h-T-B)/rows.length;
  rows.forEach(([name,vals],r)=>{const mx=Math.max(...vals,1);
   const baseY=T+rowH*(r+1)-6;
   ctx.beginPath();ctx.moveTo(L,baseY);
   vals.forEach((v,i)=>ctx.lineTo(L+pw*i/(vals.length-1),
    baseY-(rowH-14)*Math.pow(v/mx,.5)*p));
   ctx.lineTo(L+pw,baseY);ctx.closePath();
   ctx.fillStyle=(d.pal||PAL)[r]+'55';ctx.fill();
   ctx.strokeStyle=(d.pal||PAL)[r];ctx.lineWidth=2;ctx.stroke();
   ctx.fillStyle=ink(d);ctx.font='600 11px "Segoe UI"';ctx.textAlign='right';
   ctx.fillText(name,L-8,baseY-rowH/2+4)});
  ctx.fillStyle=mut(d);ctx.font='9px "Segoe UI"';ctx.textAlign='center';
  const step=Math.max(1,Math.ceil(ms.length/Math.max(2,Math.floor(pw/58))));
  ms.forEach((m,i)=>{if(i%step&&i!==ms.length-1)return;
   ctx.fillText(xLab(m[0]),L+pw*i/(ms.length-1),h-8)})});
}
function roseChart(el,d){
 /* Rose Donut, same behaviour as the viewer donut: equal angles,
    petal length proportional to value around a donut hole; centre
    counter counts up on
    entry, hovering/tapping a petal or legend row pops it outward
    with a glow, dims the rest, and the counter counts to that
    slice + its name. (Was defined twice; the later static copy
    silently overrode the hover one.) */
 const {ctx,size,cv,showTip,hideTip}=setup(el);
 const all=catsOf(d).filter(c=>c[1]>0).sort((a,b)=>b[1]-a[1]);
 const total=all.reduce((sum,c)=>sum+c[1],0)||1;
 const cats=all.length>7?[...all.slice(0,6),
  ['Other',all.slice(6).reduce((sum,c)=>sum+c[1],0)]]:all;
 const max=Math.max(...cats.map(c=>c[1]),1);
 let prog=0,geom=null,hover=-1,centerShown=0,counting=false,countRaf=0;
 const draw=p=>{prog=p;const[w,h]=size();ctx.clearRect(0,0,w,h);
  if(!counting&&hover<0)centerShown=total*p;
  const narrow=w<430,legendW=narrow?0:150;
  const legendH=narrow?Math.ceil(cats.length/2)*20+14:0;
  const cx=(w-legendW)/2,cy=narrow?(h-legendH)/2:h/2;
  const R=Math.min((w-legendW)/2-12,(h-(narrow?legendH+18:30))/2-6);
  const sweep=Math.PI*2/cats.length;
  geom={cx,cy,R,legend:[],cats:[]};
  cats.forEach((c,i)=>{const a0=-Math.PI/2+i*sweep+.02,a1=a0+sweep-.04;
   const mid=(a0+a1)/2,off=i===hover?9:0;
   const ox=cx+Math.cos(mid)*off,oy=cy+Math.sin(mid)*off;
   /* Petals visible from frame one: grow from 35% of petal length.
      Radius linear in value from the hole edge (not sqrt). */
   const hole=Math.max(22,R*0.42);
   const r=hole+(R-hole)*(c[1]/max)*(0.35+0.65*p);
   ctx.save();
   if(hover>=0&&i!==hover)ctx.globalAlpha=.4;
   if(i===hover||d.design==='Glow'){ctx.shadowColor=c[0]==='Other'?'#94a3b8':(d.pal||PAL)[i%10];
    ctx.shadowBlur=i===hover?16:14}
   ctx.beginPath();ctx.arc(ox,oy,r,a0,a1);
   ctx.arc(ox,oy,hole,a1,a0,true);ctx.closePath();
   ctx.fillStyle=c[0]==='Other'?'#94a3b8':(d.pal||PAL)[i%10];ctx.fill();
   ctx.shadowBlur=0;
   ctx.strokeStyle=dark()?'#101014':'#fff';ctx.lineWidth=2;ctx.stroke();
   ctx.restore();
   geom.cats.push({a0,a1,r,hole})});
  ctx.beginPath();ctx.arc(cx,cy,Math.max(22,R*0.42),0,7);
  ctx.fillStyle=dark()?'rgba(24,24,27,.94)':'rgba(255,255,255,.94)';ctx.fill();
  ctx.strokeStyle=gridC();ctx.lineWidth=1;ctx.stroke();
  ctx.fillStyle=ink(d);ctx.textAlign='center';
  const holeR=Math.max(22,R*0.42),centreTxt=compactFine(centerShown);
  const centreFs=Math.max(9,Math.min(15,(holeR*1.8)/Math.max(1,centreTxt.length*0.62)));
  ctx.font='800 '+centreFs+'px "Segoe UI"';
  ctx.fillText(centreTxt,cx,cy+1);
  ctx.fillStyle=mut(d);ctx.font='9px "Segoe UI"';
  ctx.fillText(hover>=0?cats[hover][0]:'Revenue',cx,cy+15);
  ctx.textAlign='left';cats.forEach((c,i)=>{
   const lx=narrow?(i%2?w/2+8:14):w-legendW+18;
   const y=narrow?h-legendH+16+Math.floor(i/2)*20:cy-cats.length*12+i*24;
   geom.legend.push({x:lx-16,y:y-14,w:narrow?w/2-20:legendW-8,h:20});
   ctx.save();if(hover>=0&&i!==hover)ctx.globalAlpha=.4;
   ctx.fillStyle=c[0]==='Other'?'#94a3b8':(d.pal||PAL)[i%10];
   ctx.beginPath();ctx.arc(lx-11,y-4,5,0,7);ctx.fill();
   ctx.fillStyle=ink(d);
   ctx.font=(i===hover?'800 ':'600 ')+(narrow?'10px':'11px')+' "Segoe UI"';
   const rlab=c[0].replace(/^Category\s*/i,'Cat ')+' '+(c[1]/total*100).toFixed(1)+'%';
   ctx.fillText(rlab,Math.min(lx,w-ctx.measureText(rlab).width-4),y);
   ctx.restore()})};
 const setHover=i=>{
  if(i===hover)return;hover=i;
  const from=centerShown,to=i>=0?cats[i][1]:total,t0=performance.now();
  cancelAnimationFrame(countRaf);counting=true;
  const tick=t=>{const f=Math.min(1,(t-t0)/450);
   centerShown=from+(to-from)*(1-Math.pow(1-f,3));draw(prog);
   if(f<1)countRaf=requestAnimationFrame(tick);else counting=false};
  countRaf=requestAnimationFrame(tick)};
 animate(el,draw,1400);
 const pick=e=>{const r=cv.getBoundingClientRect(),
   x=e.clientX-r.left,y=e.clientY-r.top;
  if(!geom)return;
  const li=geom.legend.findIndex(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h);
  if(li>=0){setHover(li);
   showTip(x,y,`${cats[li][0]} \u00b7 <b>${compact(cats[li][1])}</b> (${(cats[li][1]/total*100).toFixed(1)}%)`);return}
  const dx=x-geom.cx,dy=y-geom.cy,dist=Math.hypot(dx,dy);
  let ang=Math.atan2(dy,dx);if(ang<-Math.PI/2)ang+=Math.PI*2;
  const i=geom.cats.findIndex(c=>ang>=c.a0&&ang<c.a1&&dist<=c.r+12);
  if(i>=0&&dist>(geom.cats[i].hole||20)){setHover(i);
   showTip(x,y,`${cats[i][0]} \u00b7 <b>${compact(cats[i][1])}</b> (${(cats[i][1]/total*100).toFixed(1)}%)`)}
  else{setHover(-1);hideTip()}};
 cv.onmousemove=pick;cv.onclick=pick;
 cv.onmouseleave=()=>{setHover(-1);hideTip()};
}
function lollipopChart(el,d){
 const {ctx,size}=setup(el);
 const cats=catsOf(d).filter(c=>c[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,8);
 const max=Math.max(...cats.map(c=>c[1]),1);
 animate(el,p=>{const[w,h]=size();ctx.clearRect(0,0,w,h);
  const a=axes(ctx,w,h,max,cats.map(c=>c[0].replace(/^Category\s*/i,'Cat ')),true,d);
  cats.forEach((c,i)=>{const x=a.L+a.pw*(i+.5)/cats.length;
   const y=a.T+a.ph-a.ph*Math.pow(c[1]/max,.55)*p;
   ctx.strokeStyle=(d.pal||PAL)[i%10];ctx.lineWidth=2.5;
   ctx.beginPath();ctx.moveTo(x,a.T+a.ph);ctx.lineTo(x,y);ctx.stroke();
   ctx.beginPath();ctx.arc(x,y,7,0,7);
   ctx.fillStyle=(d.pal||PAL)[i%10];ctx.fill();
   ctx.fillStyle=ink(d);ctx.font='600 10px "Segoe UI"';ctx.textAlign='center';
   ctx.fillText(compact(c[1]),x,Math.max(12,y-13))});
  ctx.fillStyle=mut(d);ctx.font='9px "Segoe UI"';ctx.textAlign='right';
  ctx.fillText('sqrt scale',w-16,12)});
}

const RENDER={
 area:(el,d)=>tsChart(el,d,'area'),
 bar:(el,d)=>d.design==='Horizontal'?barHorizontal(el,d):tsChart(el,d,'bar'),
 line:(el,d)=>tsChart(el,d,'line'),composed:(el,d)=>tsChart(el,d,'composed'),
 sparkline:(el,d)=>tsChart(el,d,'sparkline'),
 boxplot:boxPlot,candlestick,choropleth,funnel:funnelChart,gantt:ganttChart,
 gauge:gaugeChart,globe:globe,globebklit:globeBklit,heatmap:heatmapChart,live:liveLine,particle:particleLine,
 pie:(el,d)=>d.design==='Rose'?roseChart(el,d):pieLike(el,d),profitloss:profitLoss,radar:radarChart,
 radial:radialChart,ring:ringChart,sankey:sankeyChart,scatter:scatterChart,
 sunburst:sunburstChart,waterfall:waterfallChart,treemap:treemapChart,kpi:kpiChart,
 'fx-lightband':fxLightband,'fx-aurora':fxAurora,'fx-glitch':fxGlitch,
 'fx-glyph':fxGlyph,'fx-sparks':fxSparks,'fx-glow':fxGlow,
 chord:chordChart,network:networkChart,parallel:parallelChart,
 stream:streamChart,horizon:horizonChart,ridge:ridgeChart,
 rose:roseChart,lollipop:lollipopChart,matrix:matrixChart,table:tableChart};
/* ---- Bklit Utility layers (bklit.com Utility menu) ----
   Composable overlays over any catalog chart, computed from the same
   real months/cats/rows data the chart draws. Editor parity: same ids
   and maths as app/src/lib/animated.ts ANIMATED_UTILITIES. */
const UTILITIES=[
 ['legend','Legend'],['grid','Grid'],['background','Background'],['patterns','Patterns'],
 ['dither','Dither'],['shader-reveal','Shader Reveal'],['reference-area','Reference Area'],
 ['projection-line','Projection Line'],['band','Band'],['weekends','Weekends'],
 ['deadline','Deadline'],['trend-line','Trend Line'],['markers','Markers'],
 ['callout','Callout'],['tooltip','Tooltip'],['brush','Brush'],
 ['x-axis','X Axis'],['y-axis','Y Axis']];
let globalUtilities=[];
const cleanUtils=list=>UTILITIES.map(u=>u[0]).filter(id=>(list||[]).includes(id));
const escU=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function utilData(d){
 if(d&&Array.isArray(d.rows)&&d.rows.length)
  return{labels:d.rows.map(r=>String(r.label)),
   series:(d.series&&d.series.length?d.series:['Value']).map((name,j)=>({name,
    values:d.rows.map(r=>Number((r.values||[])[j])||0)}))};
 if(d&&Array.isArray(d.months)&&d.months.length)
  return{labels:d.months.map(m=>String(m[0])),
   series:[{name:'Revenue',values:d.months.map(m=>Number(m[1])||0)},
           {name:'Invoice',values:d.months.map(m=>Number(m[2])||0)}].filter(s=>s.values.some(v=>v))};
 const cats=(d&&(d.cats||d.dests))||[];
 return{labels:cats.map(c=>String(c[0])),series:[{name:'Value',values:cats.map(c=>Number(c[1])||0)}]};
}
function utilitySvg(type,d,utils,w,h,pal,brushRange){
 const{labels,series}=utilData(d);if(!labels.length||!series.length||!utils.length)return'';
 const on=id=>utils.includes(id),vals=series[0].values,n=labels.length;
 /* Geo chrome bands (mirror app animated.ts): Globe/Map toggle +
    reset top, quantile legend + facing panel bottom (choropleth:
    legend strip). Utility legend sits right of the toggle, axes end
    above the bottom chrome, brush strip sits in the gap above it —
    cartesian placement drew legend over the toggle and brush over
    the quantile legend/facing rows. */
 const geo=['globe','globebklit','choropleth'].includes(type);
 const chromeB=geo?(type==='choropleth'?44:158):0,chromeTopY=h-chromeB;
 const brushSy=geo?chromeTopY-36:h-40,brushLabelY=brushSy-5;
 const xAxisY=geo?(on('brush')?brushLabelY-24:chromeTopY-24):0;
 const L=52,R=16,T=geo?52:(on('legend')?40:10),B=geo?h-xAxisY:(on('brush')?52:32),
  pw=Math.max(10,w-L-R),ph=Math.max(10,h-T-B);
 let lo=Math.min(0,...vals),hi=Math.max(0,...vals);if(hi===lo)hi=lo+1;
 const pad=(hi-lo)*.08;lo-=pad;hi+=pad;
 const y=v=>T+ph-ph*(v-lo)/(hi-lo),slot=pw/n;
 const endpoint=['line','area','composed','live','particle','profitloss','sparkline','stream','candlestick'].includes(type);
 const x=i=>endpoint?L+(n===1?pw/2:pw*i/(n-1)):L+pw*(i+.5)/n;
 const mean=vals.reduce((a,v)=>a+v,0)/n;
 const sd=Math.sqrt(vals.reduce((a,v)=>a+(v-mean)**2,0)/n);
 const mx=(n-1)/2;let num=0,den=0;vals.forEach((v,i)=>{num+=(i-mx)*(v-mean);den+=(i-mx)**2});
 const slope=den?num/den:0,trendAt=i=>mean+slope*(i-mx);
 const maxI=vals.indexOf(Math.max(...vals));
 const inkC=dark()?'#e4e4e7':'#173f5f',mutC=dark()?'#a1a1aa':'#64748b';
 const txt=(tx,ty,s,anchor='start',fill=mutC,weight=400,size=10)=>
  `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}" font-family="system-ui" font-size="${size}" font-weight="${weight}" fill="${fill}">${escU(s)}</text>`;
 const uid='cu'+Math.floor(w)+'x'+Math.floor(h)+type.replace(/[^a-z]/g,'');
 const P=[];let tipRect=null;
 if(on('background')){let dots='';
  for(let gx=L+6;gx<L+pw;gx+=18)for(let gy=T+6;gy<T+ph;gy+=18)
   dots+=`<circle cx="${gx}" cy="${gy}" r="1" fill="${pal[0]}" opacity=".18"/>`;
  P.push(`<g data-utility="background"><defs><linearGradient id="${uid}bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${pal[0]}" stop-opacity=".14"/><stop offset="1" stop-color="${pal[3]}" stop-opacity=".05"/></linearGradient></defs><rect x="${L}" y="${T}" width="${pw}" height="${ph}" rx="8" fill="url(#${uid}bg)"/>${dots}</g>`)}
 if(on('patterns'))
  P.push(`<g data-utility="patterns"><defs><pattern id="${uid}pat" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="9" stroke="${pal[1]}" stroke-width="2" opacity=".35"/></pattern></defs><rect x="${L}" y="${T}" width="${pw}" height="${ph}" fill="url(#${uid}pat)"/></g>`);
 if(on('dither')){let dots='';const cols=Math.max(8,Math.floor(pw/9)),rows=Math.max(6,Math.floor(ph/9));
  for(let c=0;c<cols;c++)for(let r=0;r<rows;r++){
   if(((c*31+r*17)%10)/10<(c/cols)*.75+(1-r/rows)*.25)
    dots+=`<circle cx="${(L+(c+.5)*pw/cols).toFixed(1)}" cy="${(T+(r+.5)*ph/rows).toFixed(1)}" r="1.3" fill="${pal[2]}" opacity=".4"/>`}
  P.push(`<g data-utility="dither">${dots}</g>`)}
 if(on('weekends')){let bands='';
  labels.forEach((lab,i)=>{const m=/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?/.exec(lab);if(!m)return;
   const day=new Date(Date.UTC(+m[1],+m[2]-1,+(m[3]||1))).getUTCDay();
   if(day===0||day===6)bands+=`<rect x="${(L+slot*i).toFixed(1)}" y="${T}" width="${slot.toFixed(1)}" height="${ph}" fill="${pal[4]}" opacity=".13"/>`});
  P.push(`<g data-utility="weekends">${bands}${txt(L+4,T+12,'Weekends')}</g>`)}
 if(on('reference-area')){const a=Math.floor(n*.25),b=Math.max(a,Math.ceil(n*.75)-1);
  P.push(`<g data-utility="reference-area"><rect x="${(L+slot*a).toFixed(1)}" y="${T}" width="${(slot*(b-a+1)).toFixed(1)}" height="${ph}" fill="${pal[1]}" opacity=".12"/><line x1="${(L+slot*a).toFixed(1)}" y1="${T}" x2="${(L+slot*a).toFixed(1)}" y2="${T+ph}" stroke="${pal[1]}" stroke-dasharray="4 3"/><line x1="${(L+slot*(b+1)).toFixed(1)}" y1="${T}" x2="${(L+slot*(b+1)).toFixed(1)}" y2="${T+ph}" stroke="${pal[1]}" stroke-dasharray="4 3"/>${txt(L+slot*a+4,T+ph-6,`Reference ${labels[a]} – ${labels[b]}`)}</g>`)}
 if(on('band')){const yTop=Math.max(T,y(mean+sd)),yBot=Math.min(T+ph,y(mean-sd));
  P.push(`<g data-utility="band"><rect x="${L}" y="${yTop.toFixed(1)}" width="${pw}" height="${Math.max(0,yBot-yTop).toFixed(1)}" fill="${pal[3]}" opacity=".13"/><line x1="${L}" y1="${y(mean).toFixed(1)}" x2="${L+pw}" y2="${y(mean).toFixed(1)}" stroke="${pal[3]}" stroke-dasharray="5 4"/>${txt(L+pw-4,yTop+12,`Band ±σ ${compact(sd)}`,'end')}</g>`)}
 if(on('grid')){let lines='';
  for(let i=0;i<=4;i++){const gy=T+ph*i/4;lines+=`<line x1="${L}" y1="${gy}" x2="${L+pw}" y2="${gy}" stroke="${mutC}" opacity=".28"/>`}
  const step=Math.max(1,Math.ceil(n/8));
  for(let i=0;i<n;i+=step)lines+=`<line x1="${x(i).toFixed(1)}" y1="${T}" x2="${x(i).toFixed(1)}" y2="${T+ph}" stroke="${mutC}" opacity=".16"/>`;
  P.push(`<g data-utility="grid">${lines}</g>`)}
 if(on('trend-line'))
  P.push(`<g data-utility="trend-line"><line x1="${x(0).toFixed(1)}" y1="${y(trendAt(0)).toFixed(1)}" x2="${x(n-1).toFixed(1)}" y2="${y(trendAt(n-1)).toFixed(1)}" stroke="#e5484d" stroke-width="2"/>${txt(x(n-1)-4,Math.max(T+11,y(trendAt(n-1))-6),`Trend ${slope>=0?'+':''}${compact(slope)}/period`,'end','#e5484d',700)}</g>`);
 if(on('projection-line')){const fx=L+pw,fy=Math.max(T+4,Math.min(T+ph-4,y(trendAt(n+2))));
  P.push(`<g data-utility="projection-line"><line x1="${x(n-1).toFixed(1)}" y1="${y(vals[n-1]).toFixed(1)}" x2="${fx}" y2="${fy.toFixed(1)}" stroke="${pal[3]}" stroke-width="2" stroke-dasharray="6 4"/><circle cx="${fx}" cy="${fy.toFixed(1)}" r="4" fill="${pal[3]}"/>${txt(fx-4,Math.max(T+11,fy-8),`Projection ${compact(trendAt(n+2))}`,'end',pal[3],700)}</g>`)}
 if(on('deadline')){const dx=x(n-1),dy=geo&&on('tooltip')?T+68:T+4;
  P.push(`<g data-utility="deadline"><line x1="${dx.toFixed(1)}" y1="${T}" x2="${dx.toFixed(1)}" y2="${T+ph}" stroke="#e5484d" stroke-width="2"/><rect x="${Math.min(dx+4,w-118).toFixed(1)}" y="${dy}" width="104" height="18" rx="4" fill="#e5484d"/>${txt(Math.min(dx+10,w-112),dy+13,`Deadline ${labels[n-1]}`,'start','#ffffff',700)}</g>`)}
 if(on('markers')){const step=Math.max(1,Math.ceil(n/48));let dots='';
  vals.forEach((v,i)=>{if(i%step&&i!==n-1)return;
   dots+=`<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="4" fill="#ffffff" stroke="${pal[0]}" stroke-width="2.5"><title>${escU(labels[i])}: ${escU(compact(v))}</title></circle>`});
  P.push(`<g data-utility="markers">${dots}</g>`)}
 if(on('shader-reveal'))
  P.push(`<g data-utility="shader-reveal"><defs><linearGradient id="${uid}shader" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${pal[0]}" stop-opacity="0"/><stop offset=".5" stop-color="${pal[4]}" stop-opacity=".45"/><stop offset="1" stop-color="${pal[2]}" stop-opacity="0"/></linearGradient></defs><style>@keyframes cu-shader{from{transform:translateX(${-pw}px)}to{transform:translateX(${pw}px)}}.cu-shader-band{animation:cu-shader 2.6s ease-in-out infinite alternate}@media (prefers-reduced-motion: reduce){.cu-shader-band{animation:none}}</style><clipPath id="${uid}clip"><rect x="${L}" y="${T}" width="${pw}" height="${ph}"/></clipPath><g clip-path="url(#${uid}clip)"><rect class="cu-shader-band" x="${L}" y="${T}" width="${Math.max(60,pw*.45)}" height="${ph}" fill="url(#${uid}shader)"/></g>${txt(L+4,T+ph-6,'Shader Reveal')}</g>`);
 if(on('legend')){const share=['pie','ring','funnel','treemap','sunburst','rose','pictogram'].includes(type);
  const items=share?labels.slice(0,6).map((lab,i)=>({name:lab,value:vals[i]||0,color:pal[i%pal.length]}))
   :series.map((sr,i)=>({name:sr.name,value:sr.values.reduce((a,v)=>a+v,0),color:pal[i%pal.length]}));
  const startX=geo?148:L,maxX=geo?w-48:w-8;
  let lx=startX,ly=geo?14:6,chips='',rows=1,rowW=0;
  for(const it of items){const label=`${it.name} ${compact(it.value)}`,cw=Math.min(190,22+label.length*6);
   if(lx+cw>maxX&&lx>startX){lx=startX;ly+=18;rows++}
   chips+=`<circle cx="${lx+5}" cy="${ly+5}" r="5" fill="${it.color}"/>${txt(lx+14,ly+9,label.slice(0,30),'start',inkC,600)}`;lx+=cw+8;rowW=Math.max(rowW,lx-startX-8)}
  const pill=geo?`<rect x="${startX-8}" y="8" width="${Math.min(rowW+16,w-startX-40)}" height="${rows*18+6}" rx="9" fill="${dark()?'#18181b':'#ffffff'}" opacity=".92" stroke="${mutC}" stroke-opacity=".35"/>`:'';
  P.push(`<g data-utility="legend">${pill}${chips}</g>`)}
 if(on('tooltip')){const rows=series.slice(0,4).map((sr,i)=>({name:sr.name,color:pal[i%pal.length],
   total:sr.values.reduce((a,v)=>a+v,0),avg:sr.values.reduce((a,v)=>a+v,0)/Math.max(1,sr.values.length)}));
  const bw=176,bh=24+rows.length*17,bx=Math.max(L,w-R-bw),by=geo?T+4:T+6;
  tipRect={x:bx,y:by,w:bw,h:bh};
  let inner=txt(bx+10,by+16,'Tooltip summary','start','#ffffff',700,11);
  rows.forEach((r,i)=>{inner+=`<circle cx="${bx+14}" cy="${by+30+i*17}" r="4" fill="${r.color}"/>${txt(bx+24,by+34+i*17,`${r.name} ${compact(r.total)} · avg ${compact(r.avg)}`.slice(0,34),'start','#e4e4e7')}`});
  P.push(`<g data-utility="tooltip"><rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="8" fill="#101828" opacity=".92"/>${inner}</g>`)}
 if(on('callout')){const cx=x(maxI),cy=y(vals[maxI]),label=`${labels[maxI]} · ${compact(vals[maxI])}`;
  const bw=Math.min(210,24+label.length*6.2),bh=26;
  let bx=Math.max(6,Math.min(cx-bw/2,w-bw-6)),by=cy>T+bh+22?cy-bh-18:cy+18;
  if(geo){const ceil=(on('brush')?brushLabelY:chromeTopY)-bh-8;
   by=Math.max(T+4,Math.min(by,ceil));
   if(tipRect&&bx<tipRect.x+tipRect.w&&bx+bw>tipRect.x&&by<tipRect.y+tipRect.h&&by+bh>tipRect.y){
    bx=Math.max(6,tipRect.x-bw-8);
    if(bx+bw>tipRect.x)by=Math.max(T+4,Math.min(tipRect.y+tipRect.h+8,ceil))}}
  P.push(`<g data-utility="callout"><line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(bx+bw/2).toFixed(1)}" y2="${(by+(cy>by?bh:0)).toFixed(1)}" stroke="${inkC}" stroke-width="1.5"/><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="${pal[2]}" stroke="#ffffff" stroke-width="2"/><rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh}" rx="7" fill="${inkC}"/>${txt(bx+bw/2,by+17,label.slice(0,32),'middle','#ffffff',700,11)}</g>`)}
 if(on('y-axis')){let ticks='';
  for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4,ty=y(v);
   ticks+=`<line x1="${L-5}" y1="${ty.toFixed(1)}" x2="${L}" y2="${ty.toFixed(1)}" stroke="${mutC}"/>${txt(L-8,ty+3,compact(v),'end')}`}
  P.push(`<g data-utility="y-axis"><line x1="${L}" y1="${T}" x2="${L}" y2="${T+ph}" stroke="${mutC}" stroke-width="1.5"/>${ticks}<text x="14" y="${(T+ph/2).toFixed(1)}" text-anchor="middle" transform="rotate(-90 14 ${(T+ph/2).toFixed(1)})" font-family="system-ui" font-size="10" font-weight="600" fill="${inkC}">${escU(series[0].name)}</text></g>`)}
 if(on('x-axis')){const ay=geo?xAxisY:T+ph,step=Math.max(1,Math.ceil(n/8));let ticks='';
  labels.forEach((lab,i)=>{if(i%step&&i!==n-1)return;
   ticks+=`<line x1="${x(i).toFixed(1)}" y1="${ay}" x2="${x(i).toFixed(1)}" y2="${ay+5}" stroke="${mutC}"/>${txt(Math.max(20,Math.min(w-20,x(i))),ay+17,String(lab).slice(0,14),'middle')}`});
  P.push(`<g data-utility="x-axis"><line x1="${L}" y1="${ay}" x2="${L+pw}" y2="${ay}" stroke="${mutC}" stroke-width="1.5"/>${ticks}</g>`)}
 if(on('brush')){const range=brushRange||{start:Math.floor(n*.25),end:Math.max(Math.floor(n*.25),Math.ceil(n*.75)-1)};
  const a=Math.max(0,Math.min(n-1,Math.min(range.start,range.end)));
  const b=Math.max(0,Math.min(n-1,Math.max(range.start,range.end)));
  const sy=brushSy,sh=24,vmax=Math.max(...vals.map(Math.abs),1);let bars='';
  vals.forEach((v,i)=>{const bh=Math.max(2,Math.abs(v)/vmax*(sh-6));
   bars+=`<rect x="${(L+slot*i+1).toFixed(1)}" y="${(sy+sh-bh).toFixed(1)}" width="${Math.max(1,slot-2).toFixed(1)}" height="${bh.toFixed(1)}" fill="${pal[0]}" opacity="${i>=a&&i<=b?.95:.25}"/>`});
  const wx=L+slot*a,ww=slot*(b-a+1);
  const totals=series.map(sr=>`${sr.name} ${compact(sr.values.slice(a,b+1).reduce((s,v)=>s+v,0))}`).join(' · ');
  P.push(`<g data-utility="brush"><rect x="${L}" y="${sy}" width="${pw}" height="${sh}" rx="5" fill="${dark()?'#1c1c1f':'#eef3f8'}"/>${bars}<rect x="${wx.toFixed(1)}" y="${sy}" width="${ww.toFixed(1)}" height="${sh}" rx="5" fill="none" stroke="${pal[0]}" stroke-width="2"/><rect x="${(wx-3).toFixed(1)}" y="${sy+4}" width="6" height="${sh-8}" rx="3" fill="${pal[0]}"/><rect x="${(wx+ww-3).toFixed(1)}" y="${sy+4}" width="6" height="${sh-8}" rx="3" fill="${pal[0]}"/>${geo?`<rect x="${L-6}" y="${sy-17}" width="${Math.min(pw+12,30+`Brush ${labels[a]} – ${labels[b]} · ${totals}`.length*6.2)}" height="15" rx="4" fill="${dark()?'#18181b':'#ffffff'}" opacity=".92"/>`:''}${txt(L,sy-5,`Brush ${labels[a]} – ${labels[b]} · ${totals}`,'start',inkC,700)}</g>`)}
 return`<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" aria-hidden="true"><g pointer-events="none">${P.join('')}</g></svg>`;
}
function applyUtilityOverlay(el,type,data,utils,pal){
 const list=cleanUtils(utils&&utils.length?utils:globalUtilities);
 let wrap=el.parentElement&&el.parentElement.classList.contains('utility-wrap')?el.parentElement:null;
 if(!list.length){if(wrap){const ov=wrap.querySelector('.utility-overlay');if(ov)ov.remove()}return}
 if(!wrap){wrap=document.createElement('div');wrap.className='utility-wrap';
  wrap.style.cssText='position:relative';
  el.parentNode.insertBefore(wrap,el);wrap.appendChild(el)}
 let ov=wrap.querySelector('.utility-overlay');
 if(!ov){ov=document.createElement('div');ov.className='utility-overlay';wrap.appendChild(ov)}
 ov.style.cssText='position:absolute;inset:0;pointer-events:none;z-index:6';
 /* The brush hit strip must survive redraws: recreating it inside
    ov.innerHTML on every pointermove dropped pointer capture and
    the drag collapsed to a single datum. SVG lives in its own div. */
 let svgHost=ov.querySelector('.utility-svg');
 if(!svgHost){ov.innerHTML='';svgHost=document.createElement('div');svgHost.className='utility-svg';
  svgHost.style.cssText='position:absolute;inset:0';ov.appendChild(svgHost)}
 const draw=range=>{const w=el.clientWidth||wrap.clientWidth||640,h=el.clientHeight||wrap.clientHeight||320;
  svgHost.innerHTML=utilitySvg(type,data,list,w,h,pal||PAL,range)};
 if(list.includes('brush')){
   let hit=ov.querySelector('.utility-brush-hit');
   if(!hit){hit=document.createElement('div');
   hit.className='utility-brush-hit';hit.setAttribute('role','slider');
   hit.setAttribute('aria-label','Brush range');hit.tabIndex=0;
   const geoHit=['globe','globebklit','choropleth'].includes(type);
   hit.style.cssText='position:absolute;left:52px;right:16px;bottom:'+
    (geoHit?(type==='choropleth'?56:170):16)+'px;height:24px;cursor:ew-resize;pointer-events:auto;touch-action:none';
   ov.appendChild(hit);
   const n=utilData(data).labels.length;let drag=null;
   const idx=e=>{const r=hit.getBoundingClientRect();
    return Math.max(0,Math.min(n-1,Math.floor((e.clientX-r.left)/Math.max(1,r.width)*n)))};
   hit.addEventListener('pointerdown',e=>{e.stopPropagation();hit.setPointerCapture(e.pointerId);
    drag=idx(e);draw({start:drag,end:drag})});
   hit.addEventListener('pointermove',e=>{if(drag===null)return;e.stopPropagation();
    draw({start:drag,end:idx(e)})});
   hit.addEventListener('pointerup',e=>{e.stopPropagation();drag=null});
   }
 }else{const hit=ov.querySelector('.utility-brush-hit');if(hit)hit.remove()}
 draw(null);
}

/* Types rendered by the canvas implementations above instead of the
   bklit bundle: gauge (centre label counted up from 0% while the arc
   was already filled), ring (legend % of max, summing to ~250%),
   gantt (924 DOM nodes for 7 rows), choropleth/globebklit (287/520
   SVG nodes + a second 1.4MB world.geo.json fetch in the bundle),
   treemap/kpi (no bklit component exists), sparkline (zero-baseline
   domain flattened the tail; canvas uses a labelled log domain),
   scatter (category axis + invented volume; canvas is invoice x
   revenue per month), sankey/sunburst (share-split flows; canvas uses
   the combo month x category cross-tab), waterfall (no true total;
   canvas opening + changes = total over all 12 months), heatmap
   (dropped cells; canvas draws the full month x category matrix).
   Two single designs also bypass the bundle in renderNow: pie 'Rose'
   (equal angles, radius by value) and bar 'Horizontal' (category on
   the vertical axis, revenue on the horizontal axis).
   Canvas = a handful of
   nodes, correct maths, one shared geo fetch. */
const CANVAS_FIRST=new Set(['gauge','ring','gantt','choropleth',
 'globebklit','treemap','kpi','sparkline','funnel','waterfall','radial','radar',
 'live','particle','chord','network','parallel','stream','horizon','ridge',
 'rose','lollipop','scatter','sankey','sunburst','heatmap',
 'candlestick','profitloss','pie','matrix','table']);
/* Lazy rendering: a catalog page holds 40+ charts; rendering all of
   them up front (React trees, SVG maps, rAF loops) made first paint
   carry ~5,000 DOM nodes. Defer each chart until it is just about to
   enter the viewport (40px): the old 2400px margin started every
   entrance far below the fold, so by the time the user scrolled to a
   chart its bklit animation had already finished unseen. Filter,
   search, theme and Utility rerenders queue off-screen charts the
   same way, so they animate when scrolled to, not before. */
const pending=new Map();
const rendered=new Map(); /* el -> last render args, for theme flips */
let lazyIO=null;
const NEAR_PX=40;
function entranceNear(el){
 if(!el.isConnected)return false;
 const r=el.getBoundingClientRect();
 return r.height>0&&r.bottom>-NEAR_PX&&r.top<innerHeight+NEAR_PX;
}
function queueLazy(el,job){
 pending.set(el,job);
 if(!lazyIO)lazyIO=new IntersectionObserver(entries=>{
  entries.forEach(en=>{if(!en.isIntersecting)return;
   const job=pending.get(en.target);if(!job)return;
   pending.delete(en.target);lazyIO.unobserve(en.target);
   renderNow(en.target,...job);observeReplay(en.target)})},{rootMargin:NEAR_PX+'px 0px'});
 lazyIO.observe(el);
}
/* Rerender now only when the entrance will be seen; off-screen charts
   keep the newest job queued and animate on scroll entry. */
function renderWhenSeen(el,job){
 rendered.set(el,job);
 if('IntersectionObserver' in window&&!entranceNear(el)){queueLazy(el,job);return}
 pending.delete(el);
 renderNow(el,...job);
 observeReplay(el);
}
/* Scroll replay: charts rendered below the fold finish their entrance
   unseen. Re-entering the viewport rerenders once (entrance replay);
   leaving re-arms, staying visible never loops. */
const replayArmed=new WeakMap();
const replayTokens=new WeakMap();
let replayIO=null;
function observeReplay(el){
 if(!('IntersectionObserver' in window)||replayArmed.has(el))return;
 replayArmed.set(el,false);
 if(!replayIO)replayIO=new IntersectionObserver(entries=>{
  entries.forEach(en=>{
   if(en.isIntersecting&&en.intersectionRatio>=0.15){
    if(replayArmed.get(en.target)){
     replayArmed.set(en.target,false);
     const job=rendered.get(en.target);
     if(job&&en.target.isConnected){
      const token=(replayTokens.get(en.target)||0)+1;
      replayTokens.set(en.target,token);
      renderNow(en.target,...job,token);
     }
    }
   }else if(!en.isIntersecting)replayArmed.set(en.target,true);
  })},{threshold:[0,0.15]});
 replayIO.observe(el);
}
/* Canvas charts bake theme colours at draw time; a light->dark toggle
   without reload left e.g. a white choropleth on a dark card. Re-render
   visible charts on theme change, re-queue the rest as lazy. */
let themeTimer=null;
new MutationObserver(()=>{
 clearTimeout(themeTimer);
 themeTimer=setTimeout(()=>{
  rendered.forEach((job,el)=>{
   if(!el.isConnected){rendered.delete(el);return}
   renderWhenSeen(el,job);
  });
 },60);
}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
function renderNow(el,type,data,variant,design,utilities,replayToken){
  const fn=RENDER[type];if(!fn||!el)return;
  /* Replay/theme/lazy rerenders bypass PowerBACatalog.render, so the
     hover overlay in powerba-ui.js never learned the globe reset to
     home and its mirror desynced after search/filter. Announce every
     actual render. */
  try{el.dispatchEvent(new CustomEvent('powerba:rendered',
   {bubbles:true,detail:{el,type,data,variant,design}}))}catch(e){}
  const v=VARIANTS.find(x=>x[0]===variant);
  /* Real bklit components (registry source in bklit-src/) take over
     catalog charts except the PowerBA globe, the effects, and the
     CANVAS_FIRST types above. Theme variant drives the --chart-*
     CSS variables the components read. */
  const canvasDesign=(type==='pie'&&design==='Rose')||
   (type==='bar'&&design==='Horizontal');
  if(type!=='globe'&&!type.startsWith('fx-')&&!CANVAS_FIRST.has(type)&&
     !canvasDesign&&window.PowerBABklit&&PowerBABklit.renderCatalog){
   cleanup(el);
   const pal=v?v[1]:PAL;
   pal.slice(0,5).forEach((c,i)=>el.style.setProperty('--chart-'+(i+1),c));
   if(variant==='Neon'){el.style.setProperty('--chart-foreground','#fafafa');
    el.style.setProperty('--chart-label','#d4d4d8');
    el.style.setProperty('--chart-grid','rgba(255,255,255,.14)')}
   else{el.style.removeProperty('--chart-foreground');
    el.style.removeProperty('--chart-label');el.style.removeProperty('--chart-grid')}
   if(PowerBABklit.renderCatalog(el,type,data,design||designsFor(type)[0],replayToken)){
    applyUtilityOverlay(el,type,data,utilities,pal);return;}
  }
  let pal=v?v[1]:(data&&data.pal);
  if(design==='Mono')pal=['#18181b','#3f3f46','#52525b','#71717a','#a1a1aa','#27272a','#404040','#737373','#d4d4d8','#171717'];
  if(design==='Teal')pal=['#0d9488','#14b8a6','#2dd4bf','#0f766e','#5eead4','#115e59','#99f6e4','#0d9488','#14b8a6','#2dd4bf'];
  fn(el,{...(data||{}),pal,variant:v?v[0]:(data&&data.variant),
   design:design||designsFor(type)[0]});
  applyUtilityOverlay(el,type,data,utilities,pal);
}
window.PowerBACatalog={TYPES,EFFECTS,UTILITIES,VARIANTS:VARIANTS.map(v=>v[0]),DESIGNS,designsFor,
 setUtilities(list){globalUtilities=cleanUtils(list)},
 get utilities(){return globalUtilities.slice()},
 rerenderUtilities(){rendered.forEach((job,el)=>{if(el.isConnected)renderWhenSeen(el,job)})},
 render(el,type,data,variant,design,utilities){
  if(!RENDER[type]||!el)return;
  const job=[type,data,variant,design,utilities];
  if(data&&data.eager){
   rendered.set(el,job);pending.delete(el);
   renderNow(el,...job);observeReplay(el);return;
  }
  renderWhenSeen(el,job)},
 has:type=>!!RENDER[type]};
})();
