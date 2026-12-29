(function(){
 var q=new URLSearchParams(location.search);var theme=q.get('theme')||'dark'; /* king 2026-12-29: same home theme on every page */
 document.documentElement.dataset.theme=theme;
 if(q.get('collapsed')==='1'||localStorage.getItem('powerba-collapsed')==='1')document.body.classList.add('pba-collapsed');
 var page=location.pathname;
 var links=[['/','D','Dashboards'],['/visuals','V','Visuals'],['/designs','S','Designs'],['/app','A','Open app']];
 var drawer=document.createElement('nav');drawer.className='pba-drawer';drawer.setAttribute('aria-label','PowerBIN documentation');
 drawer.innerHTML=links.map(function(l){return '<a href="'+l[0]+'"'+(page===l[0]?' class="active"':'')+' title="'+l[2]+'"><span class="pba-ico">'+l[1]+'</span><span class="pba-label">'+l[2]+'</span></a>'}).join('');
 var overlay=document.createElement('div');overlay.className='pba-overlay';
 var top=document.createElement('div');top.className='pba-topbar';
 top.innerHTML='<button class="pba-btn" id="pbaMenu" type="button" title="Menu" aria-label="Menu"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button><nav class="pba-crumb" aria-label="Breadcrumb"><img src="/favicon.png" alt="" width="22" height="22" style="background:#fff;border-radius:6px;padding:2px;box-sizing:border-box"><span style="font-weight:700;color:#fff">PowerBIN</span><span style="color:#f97316">Documentation</span><span>/</span><b>'+(page==='/'?'Dashboards':links.find(function(l){return l[0]===page})?.[2]||'Dashboards')+'</b></nav><span class="pba-spacer"></span><button class="pba-search" id="pbaSearch" type="button" title="Search" aria-label="Search"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg><span>Search</span><kbd>\u2318K</kbd></button><span id="pbaActions"></span><button class="pba-btn" id="pbaTheme" type="button" title="Theme" aria-label="Theme"></button>';
 document.body.prepend(overlay);document.body.prepend(drawer);document.body.prepend(top);
 var themeBtn=document.getElementById('pbaTheme');
 function label(){var dark=document.documentElement.dataset.theme==='dark';themeBtn.innerHTML=dark?'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>':'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';themeBtn.title=dark?'Light':'Dark';themeBtn.setAttribute('aria-label',themeBtn.title)}
 label();
 themeBtn.onclick=function(){
  var next=document.documentElement.dataset.theme==='dark'?'light':'dark';
  document.documentElement.dataset.theme=next;localStorage.setItem('powerba-theme',next);label();
  window.dispatchEvent(new Event('resize'));
 };
 document.getElementById('pbaMenu').onclick=function(){
  if(innerWidth<=820){document.body.classList.toggle('pba-open')}
  else{document.body.classList.toggle('pba-collapsed');
   localStorage.setItem('powerba-collapsed',document.body.classList.contains('pba-collapsed')?'1':'0');
   setTimeout(function(){window.dispatchEvent(new Event('resize'))},180)}
 };
 window.powerbaToggleTheme=function(){themeBtn.click()};
 var sb=document.getElementById('pbaSearch');if(sb)sb.onclick=function(){if(window.openPalette)window.openPalette();else location.href='index.html?palette=1'};
 overlay.onclick=function(){document.body.classList.remove('pba-open')};
 drawer.addEventListener('click',function(){document.body.classList.remove('pba-open')});
 addEventListener('keydown',function(e){if(e.key==='Escape')document.body.classList.remove('pba-open')});
})();

/* Catalog hover overlay.
   Ring/Gauge/Gantt/Sparkline/KPI/Effects canvas charts in
   bklit-catalog.js register no mousemove handler, and the geo charts
   hit-test by nearest centroid (choropleth even maps the pointer with
   the full canvas box, ignoring its centred map box). This overlay
   wraps PowerBACatalog.render to learn each host's type + data, then
   hit-tests the same geometry the canvas draws: arcs, bars, rows,
   nearest month, and point-in-polygon for choropleth/globe. The globe
   rotation is internal to the catalog, so it is mirrored here from
   the same inputs it consumes (drag deltas, idle spin, reset/fly-to
   slerps, Map morph, wheel zoom) and inverted for the hover point. */
(function(){
 if(!window.PowerBACatalog||window.__pbaHoverOverlay)return;
 window.__pbaHoverOverlay=true;
 /* ring/particle/live draw their own tooltips in bklit-catalog.js */
 var HANDLED={gauge:1,gantt:1,sparkline:1,kpi:1,choropleth:1,
  globe:1,globebklit:1,'fx-lightband':1,'fx-aurora':1,
  'fx-glitch':1,'fx-glyph':1,'fx-sparks':1,'fx-glow':1};
 var jobs=new WeakMap(),wired=new WeakSet();
 var compact=function(v){v=+v||0;return Math.abs(v)>=1e12?(v/1e12).toFixed(2)+'T':
  Math.abs(v)>=1e9?(v/1e9).toFixed(1)+'B':Math.abs(v)>=1e6?(v/1e6).toFixed(1)+'M':
  Math.abs(v)>=1e3?(v/1e3).toFixed(1)+'K':String(Math.round(v))};
 var esc=function(s){return String(s).replace(/[&<>"']/g,function(c){
  return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
 var pct=function(v,t){return t?(v/t*100).toFixed(1)+'%':'0%'};
 var catsOf=function(d){return (d.cats||[]).slice(0,10)};
 var monthsOf=function(d){return (d.months||[]).slice(-24)};

 /* ---- world geometry (same file the catalog fetches) ---- */
 var worldP=null;
 function world(){
  if(!worldP)worldP=fetch('/assets/world.geo.json').then(function(r){return r.json()})
   .then(function(g){return g.features.map(function(f){
    var polys=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;
    var best=null,bestN=0,bbox=[180,90,-180,-90];
    polys.forEach(function(p){if(p[0].length>bestN){bestN=p[0].length;best=p[0]}
     p[0].forEach(function(c){
      if(c[0]<bbox[0])bbox[0]=c[0];if(c[1]<bbox[1])bbox[1]=c[1];
      if(c[0]>bbox[2])bbox[2]=c[0];if(c[1]>bbox[3])bbox[3]=c[1]})});
    var lon=0,lat=0;best.forEach(function(c){lon+=c[0];lat+=c[1]});
    return {code:f.properties.name,label:f.properties.label,polys:polys,bbox:bbox,
     c:[lon/best.length,lat/best.length]}})})
   .catch(function(){return []});
  return worldP;
 }
 function inRing(x,y,ring){
  var inside=false;
  for(var i=0,j=ring.length-1;i<ring.length;j=i++){
   var xi=ring[i][0],yi=ring[i][1],xj=ring[j][0],yj=ring[j][1];
   if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)inside=!inside;
  }
  return inside;
 }
 function inFeatureLonLat(f,lon,lat){
  var b=f.bbox;
  if(lat<b[1]||lat>b[3])return false;
  if(b[2]-b[0]<180&&(lon<b[0]||lon>b[2]))return false;
  return f.polys.some(function(poly){
   if(!inRing(lon,lat,poly[0]))return false;
   for(var k=1;k<poly.length;k++)if(inRing(lon,lat,poly[k]))return false;
   return true});
 }
 function destVals(d){var m={};(d.dests||[]).forEach(function(x){
  m[x[0]==='UAE'?'ARE':x[0]]=x[1]});return m}
 function geoTip(d,f){
  var vals=destVals(d),name=(d.destNames||{})[f.code]||f.label||f.code;
  return vals[f.code]!==undefined
   ? esc(name)+' · <b>'+compact(vals[f.code])+'</b>'
   : esc(name)+' · No data';
 }

 /* ---- globe state mirror (quaternion trackball, same maths) ---- */
 var D2R=Math.PI/180;
 function qmul(a,b){return [a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3],
  a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2],
  a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1],
  a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0]]}
 function qAxis(axis,deg){var s=Math.sin(deg*D2R/2),c=Math.cos(deg*D2R/2);
  return axis==='x'?[c,s,0,0]:[c,0,s,0]}
 function qRotate(q,v){
  var tx=2*(q[2]*v[2]-q[3]*v[1]),ty=2*(q[3]*v[0]-q[1]*v[2]),
   tz=2*(q[1]*v[1]-q[2]*v[0]);
  return [v[0]+q[0]*tx+(q[2]*tz-q[3]*ty),
   v[1]+q[0]*ty+(q[3]*tx-q[1]*tz),
   v[2]+q[0]*tz+(q[1]*ty-q[2]*tx)];
 }
 var HOME=qmul(qAxis('x',18),qAxis('y',-55));
 function newGlobeState(type){
  return {type:type,q:HOME.slice(),anim:null,flat:0,flatTarget:0,
   zoom:1,zoomTarget:1,projMode:'natural',drag:null,hover:false,
   ready:false,last:performance.now(),dead:false};
 }
 var globeStates=new WeakMap();
 function slerpTo(st,target,dur){
  var to=target.slice();
  var dot=st.q[0]*to[0]+st.q[1]*to[1]+st.q[2]*to[2]+st.q[3]*to[3];
  if(dot<0)to=to.map(function(v){return -v});
  st.anim={from:st.q.slice(),to:to,t0:performance.now(),
   dur:matchMedia('(prefers-reduced-motion: reduce)').matches?1:dur};
 }
 function tbView(st,lon,lat){
  var lam=lon*D2R,phi=lat*D2R;
  return qRotate(st.q,[Math.cos(phi)*Math.sin(lam),Math.sin(phi),
   Math.cos(phi)*Math.cos(lam)]);
 }
 function centerLon(st){
  var inv=[st.q[0],-st.q[1],-st.q[2],-st.q[3]];
  var w=qRotate(inv,[0,0,1]);
  return Math.atan2(w[0],w[2])/D2R;
 }
 function flatXY(st,lon,lat,w,h){
  var lam=lon*D2R,phi=lat*D2R,x,y,sx,sy;
  if(st.projMode==='equal'){var m=Math.sqrt(3)/2;
   var th=Math.asin(Math.max(-1,Math.min(1,m*Math.sin(phi))));
   var den=3*(9*0.75*Math.pow(th,8)-0.081106*2*th*th+1.340264);
   x=(2*Math.sqrt(3)*lam*Math.cos(th))/Math.max(den,.2);
   y=th*(1.340264-0.081106*th*th+Math.pow(th,6)*(0.000893+0.003796*th*th));
   sx=w/5.5;sy=h/2.75;
  }else{var p2=phi*phi;
   x=lam*(0.8707-0.131979*p2-0.013791*p2*p2+0.003971*Math.pow(phi,10)-0.001529*Math.pow(phi,12));
   y=phi*(1.007226+0.015085*p2-0.044475*p2*p2+0.028874*Math.pow(phi,6)-0.005916*Math.pow(phi,8));
   sx=w/5.6;sy=h/2.95;
  }
  var s=Math.min(sx,sy)*st.zoom;
  return [w/2+x*s,h/2-y*s];
 }
 function project(st,lon,lat,w,h){
  var zoom=st.type==='globebklit'?st.zoom:1;
  var R=(Math.min(w,h)/2-16)*zoom,cx=w/2,cy=h/2;
  var v=tbView(st,lon,lat),gx=cx+R*v[0],gy=cy-R*v[1];
  if(st.type==='globe'){
   var fx=(lon+180)/360*w,fy=(90-lat)/180*h;
   return [fx*st.flat+gx*(1-st.flat),fy*st.flat+gy*(1-st.flat),v[2]];
  }
  if(st.flat<=0)return [gx,gy,v[2]];
  var fxy=flatXY(st,lon,lat,w,h);
  var rel=Math.abs(((lon-centerLon(st)+540)%360)-180)/180;
  var f=Math.max(0,Math.min(1,st.flat*1.55-rel*.55));
  f=f*f*(3-2*f);
  return [fxy[0]*f+gx*(1-f),fxy[1]*f+gy*(1-f),v[2]];
 }
 function globeLoop(el,st){
  var step=function(t){
   if(st.dead||globeStates.get(el)!==st)return;
   var dt=Math.min(50,t-st.last);st.last=t;
   st.flat+=(st.flatTarget-st.flat)*Math.min(1,dt/(st.type==='globe'?260:300));
   if(st.type==='globebklit'&&Math.abs(st.flatTarget-st.flat)<.002)st.flat=st.flatTarget;
   st.zoom+=(st.zoomTarget-st.zoom)*Math.min(1,dt/220);
   if(st.anim){
    var p=Math.min(1,(t-st.anim.t0)/st.anim.dur),e=1-Math.pow(1-p,3);
    var dot=Math.max(-1,Math.min(1,
     st.anim.from[0]*st.anim.to[0]+st.anim.from[1]*st.anim.to[1]+
     st.anim.from[2]*st.anim.to[2]+st.anim.from[3]*st.anim.to[3]));
    if(dot>.9995)st.q=st.anim.from.map(function(v,i){return v+(st.anim.to[i]-v)*e});
    else{var th=Math.acos(dot),s=Math.sin(th);
     st.q=st.anim.from.map(function(v,i){
      return (Math.sin((1-e)*th)*v+Math.sin(e*th)*st.anim.to[i])/s})}
    var n=Math.hypot(st.q[0],st.q[1],st.q[2],st.q[3])||1;
    st.q=st.q.map(function(v){return v/n});
    if(p>=1)st.anim=null;
   }
   /* Idle spin starts only once the catalog loop runs, i.e. after
      its world fetch resolves; mirror that gate. */
   if(st.ready&&!st.drag&&!st.hover&&!st.anim&&st.flat<.1&&
      !matchMedia('(prefers-reduced-motion: reduce)').matches){
    st.q=qmul(qAxis('y',dt*0.008),st.q);
    var n2=Math.hypot(st.q[0],st.q[1],st.q[2],st.q[3])||1;
    st.q=st.q.map(function(v){return v/n2});
   }
   requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
 }

 /* ---- per-type hit tests: return tooltip HTML or null ---- */
 function monthTip(ms,i){
  var m=ms[i];if(!m)return null;
  var s=esc(m[0])+' · <b>'+compact(m[1])+'</b>';
  if(m[2])s+=' · Invoice '+compact(m[2]);
  if(m[3])s+=' · QTY '+compact(m[3]);
  return s;
 }
 function nearestMonth(ms,x,L,pw){
  if(!ms.length)return -1;
  var f=ms.length===1?.5:(x-L)/pw;
  return Math.max(0,Math.min(ms.length-1,Math.round(f*(ms.length-1))));
 }
 function hit(job,x,y,w,h,feats){
  var d=job.data||{},type=job.type,des=job.design||'';
  if(type==='ring'){
   var all=catsOf(d).filter(function(c){return c[1]>0})
    .sort(function(a,b){return b[1]-a[1]});
   var total=all.reduce(function(s,c){return s+c[1]},0)||1;
   var cats=all.length>5?all.slice(0,4).concat([['Other',
    all.slice(4).reduce(function(s,c){return s+c[1]},0)]]):all;
   var cy=h/2,R=Math.max(46,Math.min((w-190)/2,h/2-16)),cx=R+18;
   var lw=des==='Thin'?R/16:des==='Thick'?R/6:R/9;
   var dist=Math.hypot(x-cx,y-cy);
   var ang=Math.atan2(y-cy,x-cx)+Math.PI/2;if(ang<0)ang+=Math.PI*2;
   for(var i=0;i<cats.length;i++){
    var r=R-i*(R/6.2),share=cats[i][1]/total;
    if(Math.abs(dist-r)<=lw/2+3&&ang<=Math.PI*2*share)
     return esc(cats[i][0])+' · <b>'+compact(cats[i][1])+'</b> ('+pct(cats[i][1],total)+')';
    var ly=cy-cats.length*13+i*26;
    if(x>cx+R+10&&Math.abs(y-ly)<=13)
     return esc(cats[i][0])+' · <b>'+compact(cats[i][1])+'</b> ('+pct(cats[i][1],total)+')';
   }
   return null;
  }
  if(type==='gauge'){
   var gc=(d.cats||[]).filter(function(c){return c[1]>0}),gt=gc.reduce(function(s,c){return s+c[1]},0)||1;
   var share=gc[0]?Math.min(1,gc[0][1]/gt):0;
   var label=gc[0]?esc(gc[0][0])+' · <b>'+compact(gc[0][1])+'</b> · '+
    (share*100).toFixed(1)+'% of total':null;
   if(des==='Linear'){
    return (x>=36&&x<=w-36&&Math.abs(y-(h/2))<=42)?label:null;
   }
   var needle=des==='Needle'||des==='Triangle'||des==='Polygon';
   var gcx=w/2,gcy=needle?h-74:h*.72;
   var gR=Math.max(40,Math.min(w/2-22,gcy-22));
   var gd=Math.hypot(x-gcx,y-gcy);
   if(des==='Progress Ring'||des==='Sector'){
    var rr=gR*.86;
    return (Math.abs(gd-rr)<=gR*.13/2+4||gd<rr*.6)?label:null;
   }
   /* Semicircle family: annulus band plus centre value disc. */
   return ((gd>=gR*.62&&gd<=gR*1.18&&y<=gcy+gR*.18)||gd<gR*.55)?label:null;
  }
  if(type==='gantt'){
   var cats=catsOf(d).slice(0,7);
   var gtotal=cats.reduce(function(s,c){return s+c[1]},0)||1;
   var L=92,Rr=18,T=28,bh=(h-T-16)/Math.max(1,cats.length);
   for(var gi=0;gi<cats.length;gi++){
    var gy=T+gi*bh+bh*.22,start=((gi*23)%40)/100,
     len=.35+((gi*31)%45)/100;
    var bx=L+(w-L-Rr)*start,bw=(w-L-Rr)*len;
    if(y>=gy-3&&y<=gy+bh*.5+3&&x>=8&&x<=bx+bw+52){
     var s=esc(cats[gi][0])+' · <b>'+compact(cats[gi][1])+'</b> ('+
      pct(cats[gi][1],gtotal)+') · starts '+Math.round(start*100)+
      '% · length '+Math.round(len*100)+'%';
     if(des==='Progress'){
      var prog=Math.min(.95,.35+cats[gi][1]/gtotal);
      s+=' · '+Math.round(prog*100)+'% complete';
     }
     return s;
    }
   }
   return null;
  }
  if(type==='sparkline'){
   var ms=monthsOf(d);
   if(x<6||x>w-6)return null;
   return monthTip(ms,nearestMonth(ms,x,14,w-28));
  }
  if(type==='kpi'){
   var allm=d.months||[],vals=allm.map(function(m){return m[1]});
   var last12=allm.slice(-12),prev12=vals.slice(-24,-12);
   var sum=function(a){return a.reduce(function(s,v){return s+v},0)};
   var total=sum(last12.map(function(m){return m[1]})),prev=sum(prev12);
   var delta=prev?(total-prev)/prev*100:0,target=total/0.87;
   if(y<70)return 'Revenue · last 12 months · <b>'+compact(total)+
    '</b> · '+(delta>=0?'▲ ':'▼ ')+Math.abs(delta).toFixed(1)+
    '% vs prev. 12 months';
   if(y>=h-52)return 'Illustrative target <b>'+compact(target)+
    '</b> · '+Math.min(100,Math.round(total/target*100))+'%';
   var sy=76,sh=Math.max(40,h-150);
   if(y>=sy-8&&y<=sy+sh+18)
    return monthTip(last12,nearestMonth(last12,x,6,w-12));
   return null;
  }
  if(type==='particle'||type==='fx-lightband'||type==='fx-aurora'||
     type==='fx-glitch'){
   var fms=monthsOf(d);
   if(x<44||x>w-10||y<6||y>h-18)return null;
   return monthTip(fms,nearestMonth(fms,x,52,w-70));
  }
  if(type==='fx-glyph'||type==='fx-sparks'){
   var fc=catsOf(d),ft=fc.reduce(function(s,c){return s+c[1]},0)||1;
   var fcx=w/2,fcy=h/2,fR=Math.min(w,h)/2-(type==='fx-glyph'?16:18);
   var fd=Math.hypot(x-fcx,y-fcy);
   if(fd>fR||fd<fR*.58)return null;
   var fang=Math.atan2(y-fcy,x-fcx)+Math.PI/2;if(fang<0)fang+=Math.PI*2;
   var acc=0;
   for(var fi=0;fi<fc.length;fi++){
    acc+=fc[fi][1]/ft*Math.PI*2;
    if(fang<=acc)return esc(fc[fi][0])+' · <b>'+compact(fc[fi][1])+
     '</b> ('+pct(fc[fi][1],ft)+')';
   }
   return null;
  }
  if(type==='fx-glow'){
   var wc=catsOf(d).slice(0,6);
   var wcx=w/2,wcy=h/2,wR=Math.min(w,h)/2-42;
   var best=null,bd=42;
   wc.forEach(function(c,i){
    var mx=Math.max.apply(null,wc.map(function(q){return q[1]}).concat([1]));
    var a=-Math.PI/2+i/wc.length*Math.PI*2,f=.25+.75*c[1]/mx;
    var px=wcx+Math.cos(a)*wR*f,py=wcy+Math.sin(a)*wR*f;
    var dd=Math.hypot(px-x,py-y);
    if(dd<bd){bd=dd;best=c}
   });
   if(!best)return null;
   var wt=catsOf(d).reduce(function(s,c){return s+c[1]},0)||1;
   return esc(best[0])+' · <b>'+compact(best[1])+'</b> ('+pct(best[1],wt)+')';
  }
  if(type==='choropleth'){
   if(!feats)return null;
   var mh=h-36;
   if(y<2||y>2+mh)return null;
   var lon=x/w*360-180,lat=84-(y-2)/mh*142;
   for(var ci=0;ci<feats.length;ci++)
    if(inFeatureLonLat(feats[ci],lon,lat))return geoTip(d,feats[ci]);
   return null;
  }
  if(type==='globe'||type==='globebklit'){
   var st=job.globe;
   if(!st||!feats||st.drag)return null;
   if(st.flat<.5){
    var zoom=type==='globebklit'?st.zoom:1;
    var Rg=(Math.min(w,h)/2-16)*zoom;
    var vx=(x-w/2)/Rg,vy=(h/2-y)/Rg;
    if(vx*vx+vy*vy>1)return null;
    var vz=Math.sqrt(1-vx*vx-vy*vy);
    var inv=[st.q[0],-st.q[1],-st.q[2],-st.q[3]];
    var wv=qRotate(inv,[vx,vy,vz]);
    var glon=Math.atan2(wv[0],wv[2])/D2R;
    var glat=Math.asin(Math.max(-1,Math.min(1,wv[1])))/D2R;
    for(var gi2=0;gi2<feats.length;gi2++)
     if(inFeatureLonLat(feats[gi2],glon,glat))return geoTip(d,feats[gi2]);
    return null;
   }
   /* Map / morph: point-in-polygon in screen space over the same
      projected vertices the canvas path uses. */
   for(var mi=0;mi<feats.length;mi++){
    var f=feats[mi],hitF=false;
    for(var pi=0;pi<f.polys.length&&!hitF;pi++){
     var poly=f.polys[pi];
     var outer=poly[0].map(function(c){return project(st,c[0],c[1],w,h)});
     if(!inRing(x,y,outer))continue;
     hitF=true;
     for(var hi=1;hi<poly.length;hi++){
      var hole=poly[hi].map(function(c){return project(st,c[0],c[1],w,h)});
      if(inRing(x,y,hole)){hitF=false;break}
     }
    }
    if(hitF)return geoTip(d,f);
   }
   return null;
  }
  return null;
 }

 function tipEl(el){
  var tip=el.querySelector(':scope > .pba-hover-tip');
  if(!tip){
   tip=document.createElement('div');tip.className='pba-hover-tip';
   tip.setAttribute('role','tooltip');
   tip.style.cssText='position:absolute;pointer-events:none;opacity:0;'+
    'transition:opacity .15s;background:#101828;color:#fff;'+
    'border-radius:8px;padding:6px 9px;'+
    'font:600 12px "Segoe UI",system-ui;'+
    'box-shadow:0 8px 22px rgba(0,0,0,.28);z-index:7;max-width:min(280px,calc(100vw - 16px));overflow-wrap:anywhere';
   el.appendChild(tip);
  }
  return tip;
 }
 function hideTips(el){
  var tip=el.querySelector(':scope > .pba-hover-tip');
  if(tip)tip.style.opacity=0;
  el.querySelectorAll(':scope > .pba-tip').forEach(function(t){
   t.style.opacity=0});
 }

 function wire(el){
  if(wired.has(el))return;
  wired.add(el);
  el.addEventListener('pointermove',function(e){
   var job=jobs.get(el);
   if(!job||!HANDLED[job.type])return;
   var st=job.globe;
   /* Mirror the catalog spin gate: canvas hover keeps spinning,
      only the facing panel pauses it. */
   if(st)st.hover=!!(e.target.closest&&e.target.closest('.pba-facing'));
   if(st){
    if(st.drag){
     if(job.type==='globebklit'){
      if(Math.hypot(e.clientX-st.drag.sx,e.clientY-st.drag.sy)>5)
       st.drag.moved=true;
      if(st.drag.moved&&st.flat<.5){
       st.anim=null;
       st.q=qmul(qmul(qAxis('y',(e.clientX-st.drag.x)*.45),
        qAxis('x',(e.clientY-st.drag.y)*.45)),st.q);
      }
     }else if(st.flat<.5){
      st.anim=null;
      st.q=qmul(qmul(qAxis('y',(e.clientX-st.drag.x)*.45),
       qAxis('x',(e.clientY-st.drag.y)*.45)),st.q);
     }
     var n=Math.hypot(st.q[0],st.q[1],st.q[2],st.q[3])||1;
     st.q=st.q.map(function(v){return v/n});
     st.drag.x=e.clientX;st.drag.y=e.clientY;hideTips(el);return;
    }
   }
   if(e.target.closest&&e.target.closest('button')){hideTips(el);return}
   var r=el.getBoundingClientRect();
   var x=e.clientX-r.left,y=e.clientY-r.top;
   var show=function(html){
    if(!html){hideTips(el);return}
    var tip=tipEl(el);
    tip.innerHTML=html;tip.style.opacity=1;
    var tw=tip.offsetWidth,th=tip.offsetHeight;
    var flip=x+12+tw>r.width-4;
    tip.style.left=Math.max(4,Math.min(flip?x-12-tw:x+12,
     r.width-tw-4))+'px';
    tip.style.top=Math.max(4,Math.min(y-36,r.height-th-4))+'px';
    /* Supersede the catalog's own centroid tooltip. */
    el.querySelectorAll(':scope > .pba-tip').forEach(function(t){
     t.style.opacity=0});
   };
   if(job.type==='choropleth'||job.type==='globe'||
      job.type==='globebklit'){
    world().then(function(feats){
     /* Pointer may have moved on; only paint for the same job. */
     if(jobs.get(el)===job)show(hit(job,x,y,r.width,r.height,feats));
    });
   }else show(hit(job,x,y,r.width,r.height,null));
  });
  el.addEventListener('pointerdown',function(e){
   var job=jobs.get(el);
   if(job&&job.globe&&e.target.tagName==='CANVAS'){
    job.globe.drag={x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,
     moved:false,downAt:performance.now()};
   }
  });
  el.addEventListener('pointerup',function(e){
   var job=jobs.get(el);
   if(!job||!job.globe)return;
   var st=job.globe,drag=st.drag;
   st.drag=null;
   if(job.type!=='globebklit'||!drag||drag.moved||
      performance.now()-drag.downAt>=450)return;
   /* Mirror the catalog click: fly to nearest destination centroid
      within 70px, otherwise reset zoom. State only; hover stays
      point-in-polygon. */
   var r=el.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
   world().then(function(feats){
    var vals=destVals(job.data||{}),best=null,bd=70;
    feats.filter(function(f){return vals[f.code]!==undefined})
     .forEach(function(f){
      var p=project(st,f.c[0],f.c[1],r.width,r.height);
      if(st.flat<.5&&p[2]<=0.05)return;
      var dd=Math.hypot(p[0]-x,p[1]-y);
      if(dd<bd){bd=dd;best=f}});
    if(best&&st.flat<.5){
     slerpTo(st,qmul(qAxis('x',best.c[1]),qAxis('y',-best.c[0])),950);
     st.zoomTarget=2.1;
    }else st.zoomTarget=1;
   });
  });
  el.addEventListener('pointercancel',function(){
   var job=jobs.get(el);
   if(job&&job.globe)job.globe.drag=null;
  });
  el.addEventListener('pointerenter',function(e){
   var job=jobs.get(el);
   if(job&&job.globe)job.globe.hover=
    !!(e.target.closest&&e.target.closest('.pba-facing'));
  });
  el.addEventListener('pointerleave',function(){
   var job=jobs.get(el);
   if(job&&job.globe)job.globe.hover=false;
   hideTips(el);
  });
  el.addEventListener('dblclick',function(){
   var job=jobs.get(el);
   if(job&&job.globe){
    slerpTo(job.globe,HOME,700);
    job.globe.zoomTarget=1;job.globe.flatTarget=0;
   }
  });
  el.addEventListener('wheel',function(e){
   var job=jobs.get(el);
   if(job&&job.type==='globebklit'&&job.globe){
    job.globe.zoomTarget=Math.max(1,Math.min(3.2,
     job.globe.zoomTarget*(e.deltaY<0?1.12:0.89)));
   }
  },{passive:true});
  el.addEventListener('click',function(e){
   var job=jobs.get(el);
   if(!job||!job.globe)return;
   var b=e.target.closest?e.target.closest('button'):null;
   if(!b)return;
   var st=job.globe,label=b.textContent.trim();
   if(b.classList.contains('pba-facing-row')){
    slerpTo(st,qmul(qAxis('x',parseFloat(b.dataset.lat)),
     qAxis('y',-parseFloat(b.dataset.lon))),950);
    st.flatTarget=0;
    if(job.type==='globebklit')st.zoomTarget=2.1;
   }else if(b.classList.contains('pba-globe-reset')){
    slerpTo(st,HOME,700);st.zoomTarget=1;st.flatTarget=0;
   }else if(label==='Globe')st.flatTarget=0;
   else if(label==='Map')st.flatTarget=1;
   else if(label==='Natural Earth')st.projMode='natural';
   else if(label==='Equal Earth')st.projMode='equal';
  },true);
 }

 function noteRender(el,type,data,variant,design){
  var job={type:type,data:data,variant:variant,design:design};
  if(type==='globe'||type==='globebklit'){
   var old=globeStates.get(el);
   if(old)old.dead=true;
   job.globe=newGlobeState(type);
   globeStates.set(el,job.globe);
   world().then(function(){if(job.globe)job.globe.ready=true});
   globeLoop(el,job.globe);
  }
  jobs.set(el,job);
  wire(el);
 }
 /* Catalog replay/theme/lazy rerenders call renderNow directly,
    bypassing the render wrapper below; without this the globe
    mirror kept the old rotation while the canvas reset home. */
 document.addEventListener('powerba:rendered',function(e){
  var d=e.detail||{};
  if(d.el&&d.type)noteRender(d.el,d.type,d.data,d.variant,d.design);
 });
 var origRender=window.PowerBACatalog.render;
 window.PowerBACatalog.render=function(el,type,data,variant,design,utilities){
  noteRender(el,type,data,variant,design);
  return origRender.call(window.PowerBACatalog,el,type,data,variant,design,utilities);
 };

 /* Charts rendered before this script loaded are unknown to the
    wrapper; replaying once re-renders them through it (the same
    event powerba-anim uses for its replay button). */
 if(document.querySelector('.cat-chart,.chart,#globeStage'))
  window.dispatchEvent(new CustomEvent('powerba:replay'));
})();
