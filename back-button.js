"use strict";
/* CONSTRUCTION GROUP: single role-aware navbar, no permission changes */
(() => {
 const path=location.pathname;
 if(path==="/"||path==="/index.html")return; // Public landing manages its own PL/UA navigation.
 const params=new URLSearchParams(location.search);
 const auth=/^\/(login|register)\.html$/.test(path);
 const owner=path==="/admin.html",foreman=path==="/foreman.html";
 const worker=path==="/worker.html",client=path==="/client.html";
 const object=path==="/project-workspace.html",apartment=path==="/apartment-control.html";
 const store={
  get(k){try{return sessionStorage.getItem(k)||""}catch{return""}},
  set(k,v){try{sessionStorage.setItem(k,v)}catch{}}
 };
 const ref=(()=>{try{const u=new URL(document.referrer);return u.origin===location.origin?u:null}catch{return null}})();
 const fromRef=ref?.pathname==="/admin.html"?"owner":ref?.pathname==="/foreman.html"?"foreman":"";
 const stated=params.get("from");
 const role=owner?"owner":foreman?"foreman":worker?"worker":client?"client":
  ["owner","foreman","worker","client"].includes(stated)?stated:
  fromRef||store.get("cg:lastCabinet")||"";
 if(owner||foreman||worker||client)store.set("cg:lastCabinet",role);
 const cab={
  owner:{home:"/admin.html#dashboard",projects:"/admin.html#projects",base:"/admin.html"},
  foreman:{home:"/foreman.html#home",projects:"/foreman.html#projects",base:"/foreman.html"},
  worker:{home:"/worker.html#home",projects:"/worker.html#projects",base:"/worker.html"},
  client:{home:"/client.html",projects:"/client.html#projects",base:"/client.html"}
 };
 const currentCab=cab[role]||{home:"/login.html",projects:"/login.html",base:"/login.html"};
 const sections={
  owner:[["dashboard","Главная"],["requests","Заявки"],["projects","Объекты"],["tasks","Задачи"],["employees","Работники"],["time","Табели"],["payroll","Зарплаты"],["finance","Финансы"]],
  foreman:[["home","Главная"],["projects","Объекты"],["workers","Бригада и табели"],["tasks","Задачи и фото"],["finance","Касса и выплаты"],["expenses","Расходы"]],
  worker:[["home","Главная"],["projects","Объекты"],["tasks","Задачи"],["time","Табель"],["salary","Зарплата"]],
  client:[["requests","Заявки"],["projects","Объекты"],["reports","Отчёты"]]
 };
 const tabs=owner||foreman||worker?new Set(sections[role].map(x=>x[0])):null;
 const rootTab=owner?"dashboard":"home";
 let active=tabs&&tabs.has(location.hash.slice(1))?location.hash.slice(1):rootTab;
 const stack=[];
 function remember(next){
  if(!tabs||!tabs.has(next)||next===active)return;
  stack.push(active);if(stack.length>40)stack.shift();
  active=next;
 }
 document.addEventListener("click",event=>{
  if(owner){
   const a=event.target.closest('a[href^="#"]');
   if(a)remember(a.getAttribute("href").slice(1));
  }else if(foreman){
   const b=event.target.closest("#cgControlCenter .cg-menu-button");
   if(b?.dataset.page)remember(b.dataset.page);
  }else if(worker){
   const b=event.target.closest("#workerContent .cg-nav-button");
   if(b?.dataset.tab)remember(b.dataset.tab);
  }
 },true);
 document.addEventListener("cg:foreman:navigate",event=>{
  if(foreman&&event.detail?.to)remember(event.detail.to);
 });
 window.addEventListener("hashchange",()=>{if(tabs)remember(location.hash.slice(1))});
 window.addEventListener("popstate",()=>{if(tabs&&tabs.has(location.hash.slice(1)))active=location.hash.slice(1)});
 const usableRef=()=>ref&&ref.pathname!==path&&!["/login.html","/register.html","/index.html","/"].includes(ref.pathname)&&!ref.pathname.startsWith("/api/");
 function goBack(){
  if(auth){location.assign("/");return}
  if(tabs){
   let previous=stack.pop();
   if(previous&&previous!==active){active=previous;location.hash="#"+previous;return}
   if(active!==rootTab){active=rootTab;location.hash="#"+rootTab;return}
   if(usableRef()&&history.length>1){history.back();return}
   location.assign("/");return;
  }
  if(usableRef()&&history.length>1){history.back();return}
  if(object||apartment){location.assign(currentCab.projects);return}
  if(worker||client){location.assign("/");return}
  location.assign(currentCab.home);
 }
 function anchor(label,url,cls="cg-nav-home"){
  const a=document.createElement("a");const u=new URL(url,location.origin);a.href=(u.pathname===path&&u.hash&&!u.search)?u.hash:url;a.textContent=label;a.className=cls;return a;
 }
 function init(){
  if(document.getElementById("cgNav2026"))return;
  const css=document.createElement("style");
  css.textContent=[
   "#cgNav2026,body:has(.admin-layout) #cgNav2026{display:flex!important;position:sticky!important;top:0;z-index:9999;align-items:center;gap:7px;min-height:54px;padding:8px clamp(11px,2.4vw,27px);background:#142538!important;border-bottom:1px solid #45627a;color:#edf6fd;font:700 12px/1.3 Manrope,Arial,sans-serif}",
   "#cgNav2026 *{box-sizing:border-box}",
   "#cgNav2026 .cg-nav-back,#cgNav2026 .cg-nav-home,#cgNav2026 .cg-nav-menu summary{display:inline-flex!important;align-items:center;justify-content:center;gap:6px;min-height:37px;padding:9px 12px;border:1px solid #56748d;border-radius:10px;background:#254159;color:#f0f7ff;text-decoration:none;white-space:nowrap;cursor:pointer;font:750 11px/1.3 Manrope,Arial,sans-serif}",
   "#cgNav2026 .cg-nav-back{background:#3b3031;border-color:#a4775e;color:#ffe9d9}",
   "#cgNav2026 .cg-nav-back:hover,#cgNav2026 .cg-nav-home:hover,#cgNav2026 .cg-nav-menu summary:hover{border-color:#f1a36f;background:#365b76}",
   "#cgNav2026 .cg-nav-menu{position:relative;flex:0 0 auto}",
   "#cgNav2026 .cg-nav-menu summary{list-style:none}#cgNav2026 .cg-nav-menu summary::-webkit-details-marker{display:none}",
   "#cgNav2026 .cg-nav-menu[open] summary{border-color:#efa36c;background:#365773}",
   "#cgNav2026 .cg-nav-dropdown{position:absolute;top:calc(100% + 8px);left:0;min-width:210px;max-height:min(65vh,480px);overflow-y:auto;padding:7px;border:1px solid #5b7d99;border-radius:12px;background:#142b40;box-shadow:0 16px 40px #0009;display:grid;gap:4px;z-index:10001}",
   "#cgNav2026 .cg-nav-dropdown a{display:block;color:#e5f3ff;text-decoration:none;border:1px solid transparent;border-radius:8px;padding:10px 12px;white-space:nowrap;font-size:12px}",
   "#cgNav2026 .cg-nav-dropdown a:hover,#cgNav2026 .cg-nav-dropdown a:focus-visible{background:#30516d;border-color:#688eae}",
   "#cgNav2026 .cg-nav-identity{margin-left:auto;font:800 10px/1.2 Manrope,Arial,sans-serif;letter-spacing:.09em;color:#bed3e4;white-space:nowrap}",
   "body:has(.admin-layout) .admin-layout .sidebar{top:54px!important}",
   "@media(max-width:690px){#cgNav2026,body:has(.admin-layout) #cgNav2026{padding:7px 9px;min-height:48px;gap:5px}",
   "#cgNav2026 .cg-nav-back,#cgNav2026 .cg-nav-home,#cgNav2026 .cg-nav-menu summary{min-height:36px;padding:8px 9px;font-size:10px}",
   "#cgNav2026 .cg-nav-identity{display:none}#cgNav2026 .cg-nav-dropdown{left:auto;right:-4px;min-width:min(240px,calc(100vw - 20px))}",
   "body:has(.admin-layout) .admin-layout .sidebar{top:48px!important}}",
   "@media(max-width:520px){#cgNav2026 .cg-nav-home.cg-nav-site{display:none!important}}"
  ].join("\n");
  document.head.append(css);
  const bar=document.createElement("nav");bar.id="cgNav2026";bar.setAttribute("aria-label","Навигация CONSTRUCTION GROUP");
  const back=document.createElement("button");back.type="button";back.className="cg-nav-back";back.textContent="← Назад";back.addEventListener("click",goBack);
  bar.append(back);
  if(!auth){
   bar.append(anchor("⌂ Главная",currentCab.home));
   if(role==="owner"||role==="foreman")bar.append(anchor("▣ Объекты",currentCab.projects));
   const objId=params.get("id");
   if(object&&objId&&/^[0-9a-f-]{36}$/i.test(objId)){
    bar.append(anchor("▤ Квартира","/apartment-control.html?id="+encodeURIComponent(objId)+"&from="+encodeURIComponent(role)));
   }
   const menu=document.createElement("details");menu.className="cg-nav-menu";
   const summary=document.createElement("summary");summary.textContent="☰ Меню";menu.append(summary);
   const dropdown=document.createElement("div");dropdown.className="cg-nav-dropdown";
   for(const [section,label] of sections[role]||[])dropdown.append(anchor(label,currentCab.base+"#"+section,""));
   if(role==="owner"||role==="foreman")dropdown.append(anchor("Контроль квартиры","/apartment-control.html?from="+role,""));
   dropdown.append(anchor("Публичный сайт","/",""));
   menu.append(dropdown);bar.append(menu);
   bar.append(anchor("Сайт","/","cg-nav-home cg-nav-site"));
   dropdown.addEventListener("click",e=>{if(e.target.closest("a"))menu.open=false});
   document.addEventListener("click",e=>{if(menu.open&&!menu.contains(e.target))menu.open=false});
   document.addEventListener("keydown",e=>{if(e.key==="Escape")menu.open=false});
  }else bar.append(anchor("На сайт","/"));
  const brand=document.createElement("span");brand.className="cg-nav-identity";brand.textContent="CONSTRUCTION GROUP";bar.append(brand);
  document.body.prepend(bar);
  if(object){
   const old=document.getElementById("back");
   if(old){old.href=currentCab.projects;old.hidden=true}
  }
  if(apartment){
   const old=document.getElementById("backLink");
   if(old){old.href=currentCab.projects;old.hidden=true}
  }
  const ownerBack=document.getElementById("ownerBackBtn");
  if(ownerBack)ownerBack.hidden=true;
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
