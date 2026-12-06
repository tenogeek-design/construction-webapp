"use strict";
(() => {
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const money=n=>new Intl.NumberFormat("pl-PL",{style:"currency",currency:"PLN"}).format(Number(n||0));
 const defs=[
 ["inspection","Осмотр и подготовка",["Замеры и фото до ремонта","Согласовать объём работ","Проверить доступ, воду, электрику и мусор"]],
 ["demolition","Демонтаж",["Проверить скрытые коммуникации","Выполнить демонтаж","Вывезти мусор и сделать фото"]],
 ["electrical","Электрика",["Схема точек и нагрузки","Разводка, сборка щита","Проверка и фото до закрытия"]],
 ["plumbing","Сантехника",["Схема воды и канализации","Монтаж и проверка соединений","Фото труб до закрытия"]],
 ["partition","Перегородки и ГКЛ",["Каркас, геометрия, закладные","ГКЛ, утепление, швы","Фото скрытых работ"]],
 ["floor","Основание и стяжка",["Проверить уровни и основание","Подготовка или заливка","Выдержка и высыхание"]],
 ["waterproofing","Гидроизоляция",["Подготовить влажные зоны","Углы и примыкания","Нанести слои по инструкции"]],
 ["tile","Плитка",["Согласовать раскладку","Монтаж и проверка плоскости","Швы, силикон, проверка"]],
 ["finishing","Шпаклёвка и покраска",["Армирование и углы","Шпаклёвка, шлифовка, грунт","Покраска и проверка"]],
 ["covering","Напольные покрытия",["Проверить влажность основания","Уложить покрытие","Плинтусы и примыкания"]],
 ["final","Чистовой монтаж",["Розетки и освещение","Сантехника, двери, фурнитура","Проверить системы"]],
 ["delivery","Уборка и сдача",["Уборка и вывоз остатков","Фото и список замечаний","Исправления и сдача"]]
 ];
 const stageLabels={todo:"Не начат",doing:"В работе",blocked:"Проблема",review:"На проверке",done:"Принят OWNER"};
 const matLabels={needed:"Нужно купить",ordered:"Заказано",delivered:"На объекте",used:"Использовано"};
 const issueLabels={open:"Открыта",working:"Решаем",resolved:"Решена"};
 const makeId=()=>Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,10);
 let db,session,projectId,project,owner=false,revision=0,plan,progress,reports=[],changes=[],busy=false,dirty=false;
 const notice=(s,k="")=>{$("notice").textContent=s;$("notice").className="notice"+(k?" "+k:"");};
 const msg=s=>$("saveState").textContent=s;
 const defaultPlan=p=>({
   version:1,area:null,targetDate:p.end_date||"",contact:"",access:"",siteNotes:"",nextAction:"",
   stages:defs.map(([key,title,tasks])=>({key,status:"todo",start:"",end:"",budget:null,owner:"",notes:"",tasks:tasks.map((title,i)=>({id:key+"-"+i,title,done:false}))})),
   materials:[],issues:[]
 });
 async function api(url,method="GET",body=null){
  const res=await fetch(url,{method,headers:{"Authorization":"Bearer "+session.access_token,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const data=await res.json().catch(()=>({}));
  if(!res.ok){const err=Error(data.error||"Ошибка сервера");err.status=res.status;throw err;}
  return data;
 }
 const mark=()=>{dirty=true;msg("Несохранённые изменения");};
 function indicators(){
  const done=plan.stages.filter(s=>s.status==="done").length;
  const blockers=plan.stages.filter(s=>s.status==="blocked").length+plan.issues.filter(i=>i.status!=="resolved").length;
  const need=plan.materials.filter(m=>["needed","ordered"].includes(m.status)).length;
  $("metricStages").textContent=done+" / 12";$("metricIssues").textContent=blockers;$("metricMaterials").textContent=need;
  if(plan.targetDate){
   const target=new Date(plan.targetDate+"T12:00:00"),now=new Date();now.setHours(12,0,0,0);
   const days=Math.ceil((target-now)/86400000);
   $("metricDeadline").textContent=(days<0?"−":"")+Math.abs(days)+" дн.";
  }else $("metricDeadline").textContent="Не задана";
  const stageBudgets=plan.stages.reduce((s,x)=>s+Number(x.budget||0),0);
  const purchases=plan.materials.reduce((s,x)=>s+Number(x.expectedCost||0),0);
  $("materialSummary").textContent="План закупок: "+money(purchases)+". Это не фактический расход и не списание из кассы.";
  $("financeSnapshot").innerHTML="<strong>Бюджет и выполнение — разные величины</strong><div class='summary'>"+
   "Стоимость договора: "+(project.contract_amount==null?"не внесена":money(project.contract_amount))+"<br>"+
   "План затрат по этапам (заполненное): "+money(stageBudgets)+"<br>"+
   "План закупок: "+money(purchases)+"<br>"+
   "Работы по утверждённым позициям: "+(progress?.positions?money(progress.completed)+" / "+money(progress.planned):"пока нет позиций")+"<br>"+
   "<small>Не складываем эти показатели и не считаем закупки выплаченными деньгами.</small></div>";
 }
 function about(){
  ["area","targetDate","contact","access","siteNotes","nextAction"].forEach(k=>{
   const field=document.querySelector('[data-bind="info:'+k+'"]');if(field)field.value=plan[k]??"";
  });
 }
 function phaseHTML(){
  const opened=new Set([...document.querySelectorAll("details.phase[open]")].map(d=>d.dataset.phase));
  $("phaseList").innerHTML=defs.map(([key,title],i)=>{
   const st=plan.stages.find(x=>x.key===key);if(!st)return "";
   const opts=Object.entries(stageLabels).map(([v,label])=>'<option value="'+v+'"'+(st.status===v?" selected":"")+(!owner&&v==="done"&&st.status!=="done"?" disabled":"")+'>'+label+'</option>').join("");
   const tasks=st.tasks.map((t,i)=>'<div class="check">'+
     '<input type="checkbox" aria-label="Готово" data-bind="task:'+key+':'+i+':done"'+(t.done?" checked":"")+'>'+
     '<input type="text" aria-label="Название задачи" maxlength="200" data-bind="task:'+key+':'+i+':title" value="'+esc(t.title)+'">'+
     '<button type="button" aria-label="Удалить задачу" data-action="task-delete" data-key="'+key+'" data-index="'+i+'">×</button></div>').join("");
   return '<details class="phase" data-phase="'+key+'"'+(opened.has(key)?" open":"")+'><summary><div><b>'+(i+1)+'. '+esc(title)+'</b><small>Задач: '+st.tasks.filter(t=>t.done).length+'/'+st.tasks.length+'</small></div><span>'+esc(stageLabels[st.status])+'</span></summary>'+
    '<div class="phasebody"><div class="phasegrid">'+
    '<label>Статус<select data-bind="stage:'+key+':status">'+opts+'</select></label>'+
    '<label>Ответственный<input maxlength="100" data-bind="stage:'+key+':owner" value="'+esc(st.owner)+'" placeholder="Кто делает"></label>'+
    '<label>План затрат, zł<input type="number" step=".01" min="0" data-bind="stage:'+key+':budget" value="'+(st.budget??"")+'" placeholder="Не определён"></label>'+
    '<label>Начало<input type="date" data-bind="stage:'+key+':start" value="'+esc(st.start)+'"></label>'+
    '<label>План окончания<input type="date" data-bind="stage:'+key+':end" value="'+esc(st.end)+'"></label>'+
    '<label class="full">Примечание / замечание<textarea data-bind="stage:'+key+':notes" maxlength="1400">'+esc(st.notes)+'</textarea></label></div>'+
    '<p class="phasefoot">Список контроля качества, не замена фотоотчёту и фактическим объёмам.</p>'+
    '<div class="checklist">'+tasks+'</div>'+
    '<button type="button" class="secondary" data-action="task-add" data-key="'+key+'">+ Добавить задачу</button></div></details>';
  }).join("");
 }
 function materialHTML(){
  $("materialList").innerHTML=plan.materials.length?plan.materials.map((m,i)=>
   '<div class="gridrow">'+
   '<label>Материал<input data-bind="material:'+i+':name" maxlength="170" value="'+esc(m.name)+'" placeholder="Наименование"></label>'+
   '<label>Количество<input data-bind="material:'+i+':quantity" maxlength="70" value="'+esc(m.quantity)+'" placeholder="Мешки / м² / шт."></label>'+
   '<label>Оценка стоимости, zł<input data-bind="material:'+i+':expectedCost" type="number" min="0" step=".01" value="'+(m.expectedCost??"")+'"></label>'+
   '<label>Статус<select data-bind="material:'+i+':status">'+Object.entries(matLabels).map(([key,title])=>'<option value="'+key+'"'+(m.status===key?" selected":"")+'>'+title+'</option>').join("")+'</select></label>'+
   '<button type="button" class="danger" data-action="material-delete" data-index="'+i+'">Удалить</button>'+
   '<label>Нужно к дате<input type="date" data-bind="material:'+i+':neededBy" value="'+esc(m.neededBy)+'"></label>'+
   '<label class="subfield">Примечание<input maxlength="500" data-bind="material:'+i+':note" value="'+esc(m.note)+'" placeholder="Кто покупает, что согласовать"></label>'+
   '</div>').join(""):'<p class="muted">Добавь материалы после замеров и согласования работ.</p>';
 }
 function issueHTML(){
  $("issueList").innerHTML=plan.issues.length?plan.issues.map((m,i)=>
   '<div class="gridrow riskrow"><label>Проблема<input data-bind="issue:'+i+':title" maxlength="220" value="'+esc(m.title)+'" placeholder="Что мешает"></label>'+
   '<label>Ответственный<input data-bind="issue:'+i+':responsible" maxlength="100" value="'+esc(m.responsible)+'"></label>'+
   '<label>Статус<select data-bind="issue:'+i+':status">'+Object.entries(issueLabels).map(([k,t])=>'<option value="'+k+'"'+(m.status===k?" selected":"")+'>'+t+'</option>').join("")+'</select></label>'+
   '<button type="button" class="danger" data-action="issue-delete" data-index="'+i+'">Удалить</button>'+
   '<label>Решить до<input type="date" data-bind="issue:'+i+':due" value="'+esc(m.due)+'"></label>'+
   '<label class="subfield">Детали<input maxlength="700" data-bind="issue:'+i+':note" value="'+esc(m.note)+'"></label></div>').join(""):'<p class="muted">Нет записанных проблем.</p>';
 }
 function reportHTML(){
  $("reportsList").innerHTML=reports.length?reports.map(r=>'<div class="reportrow"><span>'+esc(r.work_date)+'</span><span>'+esc((r.description||"Без описания").slice(0,115))+'</span><b>'+esc({submitted:"На проверке",approved:"Подтверждён",draft:"Черновик",rejected:"Отклонён",changes_requested:"На исправлении"}[r.status]||r.status)+'</b></div>').join(""):'<p class="muted">Дневных отчётов пока нет.</p>';
  $("revisionHistory").innerHTML=changes.length?changes.map(r=>'<div class="reportrow"><span>Версия '+r.revision+' · '+esc(r.changedByName||"Участник проекта")+'</span><b>'+esc(new Date(r.changed_at).toLocaleString("ru-RU"))+'</b></div>').join(""):'<p class="muted">История появится после первого сохранения.</p>';
 }
 function render(){
  about();indicators();phaseHTML();materialHTML();issueHTML();reportHTML();
  const base="/project-workspace.html?id="+encodeURIComponent(projectId)+"&from="+(owner?"owner":"foreman");
  const estimate="https://construction-group-apartment-estimates.vernalelderberry128.chatgpt.site/?project="+encodeURIComponent(projectId);
  $("quickLinks").innerHTML='<a href="'+base+'#reports">+ Дневной отчёт и фото</a>'+
   '<a href="'+base+'#stages">Смета и выполненные объёмы</a>'+
   '<a href="'+(owner?"/admin.html#time":"/foreman.html#workers")+'">Табель работников</a>'+
   '<a href="'+(owner?"/admin.html#finance":"/foreman.html#finance")+'">Касса и выплаты</a>'+
   '<a href="'+estimate+'" target="_blank" rel="noopener">Подробный калькулятор ↗</a>';
 }
 function edit(el){
  const bind=el.dataset.bind;if(!bind||!plan)return;
  const p=bind.split(":"),kind=p[0];let obj,field;
  if(kind==="info"){obj=plan;field=p[1]}
  if(kind==="stage"){obj=plan.stages.find(x=>x.key===p[1]);field=p[2]}
  if(kind==="task"){obj=plan.stages.find(x=>x.key===p[1])?.tasks[Number(p[2])];field=p[3]}
  if(kind==="material"){obj=plan.materials[Number(p[1])];field=p[2]}
  if(kind==="issue"){obj=plan.issues[Number(p[1])];field=p[2]}
  if(!obj||!field)return;
  let next=el.type==="checkbox"?el.checked:el.value;
  if(["area","budget","expectedCost"].includes(field))next=next===""?null:Number(next);
  if(kind==="stage"&&field==="status"){
   if(next==="done"&&obj.status!=="done"&&!owner){el.value=obj.status;notice("Закрыть этап может только OWNER.","bad");return}
   if(next==="done"&&obj.tasks.some(t=>!t.done)){el.value=obj.status;notice("Для сдачи этапа отметь все задачи.","bad");return}
   if(obj.status==="done"&&next!=="done"&&!owner){el.value="done";notice("Принятый этап может открыть только OWNER.","bad");return}
  }
  obj[field]=next;mark();indicators();
  if((kind==="stage"&&field==="status")||(kind==="task"&&field==="done"))phaseHTML();
 }
 async function load(){
  busy=true;$("savePlan").disabled=true;notice("Загружаем квартиру…");
  try{
   const data=await api("/api/apartment-control?id="+encodeURIComponent(projectId));
   owner=Boolean(data.isOwner);revision=data.revision;
   project=data.project;plan=data.plan||defaultPlan(project);
   progress=data.progress;reports=data.reports||[];changes=data.history||[];
   dirty=false;$("workspace").hidden=false;
   $("projectTitle").textContent=project.name||"Квартира";
   $("projectAddress").textContent=[project.city,project.street,project.building_number,project.apartment_number].filter(Boolean).join(", ")||"Адрес пока не внесён";
   $("roleLabel").textContent=owner?"OWNER · приёмка":"БРИГАДИР · работы";
   $("backLink").href=owner?"/admin.html#projects":"/foreman.html#projects";
   render();$("savePlan").textContent=revision?"Сохранить изменения":"Создать план квартиры";
   msg(revision?"Версия "+revision+" · всё сохранено":"План ещё не сохранён");
   notice(revision?"План актуален. Версия "+revision+".":"Шаблон из 12 этапов готов. Заполни реальные данные и сохрани.","ok");
  }catch(e){$("workspace").hidden=true;notice("Ошибка открытия: "+e.message,"bad")}
  finally{busy=false;$("savePlan").disabled=false}
 }
 async function init(){
  if(!window.supabase){notice("Не загрузилась авторизация. Обнови страницу.","bad");return}
  db=window.supabase.createClient("https://yepxskcfxyiyqqhmdpve.supabase.co","sb_publishable_2C4bPGasaBUDx-GJ_8ibDA_ct7LUZTH");
  const {data:{session:s}}=await db.auth.getSession();
  if(!s?.access_token){location.assign("/login.html?role=foreman");return}
  session=s;
  try{
   const data=await api("/api/project-workspace");
   const select=$("objectSelect");
   select.innerHTML='<option value="">Выбери объект</option>'+(data.items||[]).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' · '+esc(p.status)+'</option>').join("");
   const requested=new URLSearchParams(location.search).get("id");
   if(requested){
    if(!(data.items||[]).some(p=>p.id===requested))throw Error("Этот объект не назначен твоему аккаунту.");
    projectId=requested;select.value=requested;await load();
   }else notice("Выбери квартиру из списка сверху. Тестовые объекты мы не меняем.");
   select.onchange=async()=>{
    if(dirty&&!confirm("Изменения не сохранены. Перейти без сохранения?")){select.value=projectId||"";return}
    projectId=select.value||null;
    const url=new URL(location.href);
    if(projectId)url.searchParams.set("id",projectId);else url.searchParams.delete("id");
    window.history.replaceState(null,"",url);
    if(projectId)await load();else{$("workspace").hidden=true;notice("Выбери объект.")}
   };
  }catch(e){notice("Ошибка: "+e.message,"bad")}
 }
 async function save(){
  if(busy||!plan)return;
  busy=true;$("savePlan").disabled=true;notice("Сохраняем план и историю…");
  try{
   const r=await api("/api/apartment-control","POST",{projectId,expectedRevision:revision,plan});
   revision=r.revision;dirty=false;
   changes.unshift({revision,changed_at:new Date().toISOString(),changedByName:"Вы"});reportHTML();
   msg("Версия "+revision+" · сохранено");notice("План сохранён и доступен OWNER / бригадиру.","ok");
  }catch(e){notice("Ошибка сохранения: "+e.message,"bad");if(e.status===409)msg("Конфликт версий — сначала обнови данные")}
  finally{busy=false;$("savePlan").disabled=false}
 }
 document.addEventListener("DOMContentLoaded",()=>{
  $("savePlan").onclick=save;
  const area=$("workspace");
  area.addEventListener("input",e=>{if(e.target.dataset.bind)edit(e.target)});
  area.addEventListener("change",e=>{if(e.target.dataset.bind&&e.target.type==="select-one")edit(e.target)});
  area.addEventListener("click",e=>{
   const b=e.target.closest("[data-action]");if(!b||!plan)return;
   const act=b.dataset.action,idx=Number(b.dataset.index);
   if(act==="task-add"){
    const st=plan.stages.find(x=>x.key===b.dataset.key);
    if(!st||st.tasks.length>=35){notice("На этапе не более 35 задач.","bad");return}
    const title=prompt("Новая задача:");
    if(!title?.trim())return;
    if(title.length>200){notice("Слишком длинное название.","bad");return}
    st.tasks.push({id:makeId(),title:title.trim(),done:false});phaseHTML();
   }else if(act==="task-delete"){
    const st=plan.stages.find(x=>x.key===b.dataset.key);
    if(!st||!confirm("Удалить задачу?"))return;
    st.tasks.splice(idx,1);phaseHTML();
   }else if(act==="material-add"){
    if(plan.materials.length>=120)return;
    plan.materials.push({id:makeId(),name:"",quantity:"",expectedCost:null,status:"needed",neededBy:"",note:""});materialHTML();
   }else if(act==="material-delete"){
    if(!confirm("Удалить материал?"))return;
    plan.materials.splice(idx,1);materialHTML();
   }else if(act==="issue-add"){
    if(plan.issues.length>=100)return;
    plan.issues.push({id:makeId(),title:"",status:"open",responsible:"",due:"",note:""});issueHTML();
   }else if(act==="issue-delete"){
    if(!confirm("Удалить проблему?"))return;
    plan.issues.splice(idx,1);issueHTML();
   }else return;
   mark();indicators();
  });
  window.addEventListener("beforeunload",e=>{if(dirty){e.preventDefault();e.returnValue=""}});
  init();
 });
})();