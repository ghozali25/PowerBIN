(function(){
 var q=new URLSearchParams(location.search);var theme=q.get('theme')||localStorage.getItem('powerba-theme')||'light';
 document.documentElement.dataset.theme=theme;
 if(q.get('collapsed')==='1'||localStorage.getItem('powerba-collapsed')==='1')document.body.classList.add('pba-collapsed');
 var page=location.pathname.replace(/\/$/,'')||'/';
 /* Docs pages already carry the landing header: injecting the drawer +
    topbar too left hidden chrome, a 232px body offset and a second nav.
    Only apply the theme and wire the page's own toggle there. */
 if(document.querySelector('header.nav')){
  document.body.classList.add('pba-public');
  var toggle=document.getElementById('themeToggle');
  var paint=function(){if(!toggle)return;var dark=document.documentElement.dataset.theme==='dark';
   toggle.textContent=dark?'Light':'Dark';toggle.setAttribute('aria-label',dark?'Switch to light theme':'Switch to dark theme')};
  paint();
  window.powerbaToggleTheme=function(){
   var next=document.documentElement.dataset.theme==='dark'?'light':'dark';
   document.documentElement.dataset.theme=next;localStorage.setItem('powerba-theme',next);paint();
   window.dispatchEvent(new Event('resize'))};
  if(toggle)toggle.onclick=window.powerbaToggleTheme;
  return;
 }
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
