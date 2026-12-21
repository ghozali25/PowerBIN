/* PowerBA chart motion: original implementation.
   Entrance draw/grow/sweep with per-item stagger, smooth update morphing
   on slicer/filter change, scroll-triggered reveal, KPI count-up.
   Honors prefers-reduced-motion. */
(function(){
'use strict';
var reduced=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
var EASE_IN='cubicOut',EASE_UP='cubicInOut',DUR_IN=1100,DUR_UP=700;

/* ---- CSS: card entrance, sparkline draw, bar/progress grow ---- */
var css=document.createElement('style');
css.textContent=
'@keyframes pba-rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}'+
'@keyframes pba-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}'+
'@keyframes pba-grow-y{from{transform:scaleY(0)}to{transform:scaleY(1)}}'+
'@keyframes pba-grow-x{from{transform:scaleX(0)}to{transform:scaleX(1)}}'+
'.kpi{animation:pba-rise .7s cubic-bezier(.22,1,.36,1) both}'+
'.kpi:nth-child(2){animation-delay:.07s}.kpi:nth-child(3){animation-delay:.14s}.kpi:nth-child(4){animation-delay:.21s}'+
'.spark polyline{stroke-dasharray:1;stroke-dashoffset:1;animation:pba-draw 1.1s cubic-bezier(.22,1,.36,1) .15s forwards}'+
'.bar-row i{transform-origin:bottom;animation:pba-grow-y .9s cubic-bezier(.22,1,.36,1) both}'+
'.progress i,.lg .fill,.bullet i{transform-origin:left;animation:pba-grow-x 1s cubic-bezier(.22,1,.36,1) both}'+
'.cyl i,.thermo i,.vfill{transform-origin:bottom;animation:pba-grow-y 1s cubic-bezier(.22,1,.36,1) both}'+
'@media (prefers-reduced-motion: reduce){.kpi,.spark polyline,.bar-row i,.progress i,.lg .fill,.bullet i,.cyl i,.thermo i,.vfill{animation:none!important;stroke-dashoffset:0!important}}';
document.head.appendChild(css);
document.querySelectorAll('.spark polyline').forEach(function(p){p.setAttribute('pathLength','1')});

/* ---- ECharts defaults on every chart ---- */
function decorate(opt){
  if(!opt||typeof opt!=='object')return opt;
  if(reduced){opt.animation=false;return opt}
  if(opt.animation===undefined)opt.animation=true;
  if(opt.animationDuration===undefined)opt.animationDuration=DUR_IN;
  if(opt.animationDurationUpdate===undefined)opt.animationDurationUpdate=DUR_UP;
  if(opt.animationEasing===undefined)opt.animationEasing=EASE_IN;
  if(opt.animationEasingUpdate===undefined)opt.animationEasingUpdate=EASE_UP;
  if(opt.animationThreshold===undefined)opt.animationThreshold=4000;
  if(opt.stateAnimation===undefined)opt.stateAnimation={duration:350,easing:EASE_UP};
  /* IZI-style finish: gradient, rounded, soft glow */
  var PAL=['#118dff','#12b5a5','#e66c37','#7c5cff','#f2b705','#e94f7a','#43aa5b','#5b8def'];
  var grad=function(c){return window.echarts&&echarts.graphic?new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:c},{offset:1,color:c+'66'}]):c};
  if(opt.tooltip&&typeof opt.tooltip==='object'){
    if(opt.tooltip.transitionDuration===undefined)opt.tooltip.transitionDuration=.3;
    if(opt.tooltip.extraCssText===undefined)opt.tooltip.extraCssText='border-radius:10px;box-shadow:0 12px 30px rgba(15,39,57,.25)';
  }
  var hbar=opt.yAxis&&!Array.isArray(opt.yAxis)&&opt.yAxis.type==='category';
  var series=Array.isArray(opt.series)?opt.series:(opt.series?[opt.series]:[]);
  series.forEach(function(s,i){
    if(!s||typeof s!=='object')return;
    if(s.universalTransition===undefined&&s.type!=='map'&&s.type!=='effectScatter')
      s.universalTransition={enabled:true,delay:function(idx){return Math.min(idx*28,420)}};
    if(s.animationDelay===undefined)
      s.animationDelay=function(idx){return i*90+Math.min(idx*36,540)};
    if(s.animationDelayUpdate===undefined)
      s.animationDelayUpdate=function(idx){return Math.min(idx*18,270)};
    if(s.animationDuration===undefined)s.animationDuration=DUR_IN;
    if(s.animationDurationUpdate===undefined)s.animationDurationUpdate=DUR_UP;
    if(s.animationEasing===undefined)s.animationEasing=EASE_IN;
    if(s.animationEasingUpdate===undefined)s.animationEasingUpdate=EASE_UP;
    if(s.type==='pie'&&s.animationType===undefined)s.animationType='expansion';
    if(s.type==='gauge'&&s.detail&&s.detail.valueAnimation===undefined)s.detail.valueAnimation=true;
    if(s.type==='line'&&s.emphasis===undefined)s.emphasis={focus:'series'};
    if((s.type==='bar'||s.type==='pie')&&s.emphasis===undefined)s.emphasis={focus:'self'};
    var c=PAL[i%PAL.length];
    if(s.type==='bar'){
      s.itemStyle=s.itemStyle||{};
      if(s.itemStyle.color===undefined&&!(s.data&&s.data[0]&&s.data[0].itemStyle))s.itemStyle.color=grad(c);
      if(s.itemStyle.borderRadius===undefined)s.itemStyle.borderRadius=hbar?[0,6,6,0]:[6,6,0,0];
      if(s.itemStyle.shadowBlur===undefined){s.itemStyle.shadowBlur=8;s.itemStyle.shadowColor=c+'55'}
    }
    if(s.type==='line'){
      s.lineStyle=s.lineStyle||{};
      if(s.lineStyle.shadowBlur===undefined){s.lineStyle.shadowBlur=8;s.lineStyle.shadowColor=(s.lineStyle.color||c)+'66'}
      if(s.areaStyle&&s.areaStyle.color===undefined)s.areaStyle.color=grad(s.lineStyle.color||c);
    }
    if(s.type==='pie'){
      s.itemStyle=s.itemStyle||{};
      if(s.itemStyle.shadowBlur===undefined){s.itemStyle.shadowBlur=10;s.itemStyle.shadowColor='rgba(15,76,92,.18)'}
      if(s.itemStyle.borderRadius===undefined)s.itemStyle.borderRadius=6;
    }
    if(s.type==='scatter'||s.type==='effectScatter'){
      s.itemStyle=s.itemStyle||{};
      if(s.itemStyle.shadowBlur===undefined){s.itemStyle.shadowBlur=12;s.itemStyle.shadowColor=c+'88'}
    }
  });
  return opt;
}

var liveCharts=new Set();
if(window.echarts&&echarts.init&&!echarts.__pbaAnim){
  echarts.__pbaAnim=true;
  var origInit=echarts.init;
  echarts.init=function(dom){
    var chart=origInit.apply(this,arguments);
    if(!chart||chart.__pbaAnim)return chart;
    chart.__pbaAnim=true;
    var origSet=chart.setOption.bind(chart);
    var origDispose=chart.dispose.bind(chart);
    var played=false,pending=null,observer=null,lastArgs=null;
    liveCharts.add(chart);
    chart.dispose=function(){liveCharts.delete(chart);if(observer)observer.disconnect();return origDispose()};
    /* Replay entrance animation on demand (page refresh / Refresh button):
       clear() drops the rendered series, so re-applying the last option
       runs the entrance animation again instead of a no-op update. */
    chart.__pbaReplay=function(){
      if(reduced||!lastArgs||chart.isDisposed&&chart.isDisposed())return false;
      played=false;pending=null;
      chart.clear();
      var args=lastArgs.slice();
      /* force notMerge so ECharts treats it as a fresh render */
      if(typeof args[1]==='object'&&args[1]!==null)args[1]=Object.assign({},args[1],{notMerge:true});
      else args[1]=true;
      apply(args);
      return true;
    };
    function apply(args){played=true;pending=null;lastArgs=args;return origSet.apply(null,args)}
    chart.setOption=function(opt){
      var args=[decorate(opt)].concat([].slice.call(arguments,1));
      if(reduced||played||!dom||!('IntersectionObserver'in window))return apply(args);
      var r=dom.getBoundingClientRect?dom.getBoundingClientRect():null;
      var vh=window.innerHeight||800;
      if(r&&r.bottom>0&&r.top<vh*0.92)return apply(args);
      pending=args;
      if(!observer){
        observer=new IntersectionObserver(function(entries){
          if(entries.some(function(e){return e.isIntersecting})){
            observer.disconnect();observer=null;
            if(pending)apply(pending);
          }
        },{threshold:0.18});
        observer.observe(dom);
      }
      return chart;
    };
    return chart;
  };
}

/* ---- KPI count-up (from previous value on filter change) ---- */
var prevVals={},animating=new WeakSet();
function parseNum(t){
  var m=String(t).trim().match(/^(-?[\d,]+(?:\.\d+)?)\s*([TBMK%]?)$/);
  if(!m)return null;
  return{value:parseFloat(m[1].replace(/,/g,'')),suffix:m[2],
    decimals:(m[1].split('.')[1]||'').length,commas:m[1].indexOf(',')>=0};
}
function formatNum(v,p){
  var s=v.toFixed(p.decimals);
  if(p.commas)s=Number(s).toLocaleString('en-US',{minimumFractionDigits:p.decimals,maximumFractionDigits:p.decimals});
  return s+p.suffix;
}
function countUp(el,key){
  var target=parseNum(el.textContent);
  if(!target)return;
  if(el.dataset.pbaTarget===el.textContent.trim())return;
  el.dataset.pbaTarget=el.textContent.trim();
  var from=(key in prevVals&&prevVals[key].suffix===target.suffix)?prevVals[key].value:0;
  prevVals[key]=target;
  if(reduced||from===target.value||animating.has(el))return;
  animating.add(el);
  var start=null,dur=950;
  function step(ts){
    if(!el.isConnected){animating.delete(el);return}
    if(start===null)start=ts;
    var t=Math.min(1,(ts-start)/dur),e=1-Math.pow(1-t,3);
    el.textContent=formatNum(from+(target.value-from)*e,target);
    if(t<1)requestAnimationFrame(step);
    else{el.textContent=formatNum(target.value,target);animating.delete(el)}
  }
  requestAnimationFrame(step);
}
function scanKpis(){
  document.querySelectorAll('.kpi .n,.kpi .val').forEach(function(el,i){countUp(el,'kpi'+i)});
  document.querySelectorAll('.spark polyline').forEach(function(p){p.setAttribute('pathLength','1')});
}
if('MutationObserver'in window){
  var queued=false;
  new MutationObserver(function(){
    if(queued)return;queued=true;
    requestAnimationFrame(function(){queued=false;scanKpis()});
  }).observe(document.documentElement,{childList:true,subtree:true});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',scanKpis);
else scanKpis();

/* ---- Replay every animation: charts, KPI count-up, CSS entrances ---- */
function replay(){
  if(reduced)return 0;
  if(window.PowerBABklit){PowerBABklit.replay();
    window.dispatchEvent(new CustomEvent('powerba:replay'))}
  var n=0;
  liveCharts.forEach(function(chart){
    try{if(chart.__pbaReplay&&chart.__pbaReplay())n++}catch(e){}
  });
  /* KPI count-up from zero again */
  prevVals={};
  document.querySelectorAll('.kpi .n,.kpi .val').forEach(function(el){
    if(el.dataset.pbaTarget)el.textContent=el.dataset.pbaTarget;
    delete el.dataset.pbaTarget;
  });
  scanKpis();
  /* Restart CSS entrance animations (cards, sparklines, bars) */
  var els=document.querySelectorAll('.kpi,.spark polyline,.bar-row i,.progress i,.lg .fill,.bullet i,.cyl i,.thermo i,.vfill');
  els.forEach(function(el){el.style.animation='none'});
  void document.body.offsetWidth; /* reflow so animation removal registers */
  els.forEach(function(el){el.style.animation=''});
  document.querySelectorAll('.spark polyline').forEach(function(p){p.setAttribute('pathLength','1')});
  return n;
}
/* Back/forward cache restore does not re-run scripts: replay manually.
   A normal refresh re-runs everything, so entrance plays again there too. */
window.addEventListener('pageshow',function(e){if(e.persisted)replay()});
window.PowerBAAnim={reduced:reduced,decorate:decorate,replay:replay};
})();
