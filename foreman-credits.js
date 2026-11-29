"use strict";
// Internal, non-bank extra-work credits for foremen. This widget NEVER initiates payouts.
(() => {
 if(!window.supabase)return;
 const db=window.supabase.createClient("https://yepxskcfxyiyqqhmdpve.supabase.co","sb_publishable_2C4bPGasaBUDx-GJ_8ibDA_ct7LUZTH");
 const money=n=>new Intl.NumberFormat("pl-PL",{style:"currency",currency:"PLN"}).format(Number(n||0));
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const css=document.createElement("style");
 css.textContent=`
 .cg-credit-panel{margin:14px 0 22px;padding:17px 19px;border-radius:15px;border:1px solid #4e7495;background:linear-gradient(128deg,#1e3850,#1a2939);color:#f0f6fc;font-family:Manrope,Arial,sans-serif}
 .cg-credit-panel *{box-sizing:border-box}
 .cg-credit-header{display:flex;justify-content:space-between;align-items:center;gap:15px;flex-wrap:wrap}
 .cg-credit-header small{display:block;color:#a5bfd2;font-size:11px;letter-spacing:.07em;margin-bottom:6px}
 .cg-credit-header strong{display:block;color:#ffba83;font-size:clamp(21px,3vw,29px)}
 .cg-credit-panel button{border:1px solid #5c88aa;border-radius:9px;padding:9px 13px;background:#31516c;color:#fff;cursor:pointer;font-weight:700}
 .cg-credit-panel p{font-size:12px;line-height:1.6;color:#bacfdf;margin:10px 0}
 .cg-credit-note{margin-top:12px;padding:11px;border:1px solid #436884;background:#20394d;border-radius:10px;font-size:12px;line-height:1.6}
 .cg-credit-note b{color:#f9fafc}
 .cg-credit-note time{display:block;color:#a8c0d3;font-size:10px;margin-top:5px}
 .cg-credit-panel .cg-credit-status{color:#bce3ca}
 .daily-credit,.daily-credit-note{padding:13px;margin:12px 0;border:1px solid #638566;border-radius:11px;background:#203b37;color:#e5f7e7}
 .daily-credit strong,.daily-credit small{display:block}
 .daily-credit small{margin-top:5px;color:#b5d4c4;line-height:1.5}
 .daily-credit-note button{border-radius:8px;padding:10px 14px}
 @media(max-width:650px){.cg-credit-panel{padding:14px 13px}.cg-credit-header{align-items:flex-start}}
 `;
 css.textContent += "\n.cg-credit-editor{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:16px;margin:15px 0;background:#19374b;border:1px solid #6789a3;border-radius:13px;color:#f0f7fd}\n.cg-credit-editor>strong,.cg-credit-editor>p,.cg-credit-editor>small{grid-column:1/-1}\n.cg-credit-editor>strong{font-size:15px;color:#ffbb8b}\n.cg-credit-editor>p{margin:0;color:#c3d3e0;font-size:12px;line-height:1.6}\n.cg-credit-editor>small{font-size:11px;color:#b4d5c2}\n.cg-credit-editor label{display:grid;gap:7px;font-size:12px;font-weight:700;color:#e4edf5}\n.cg-credit-editor input{width:100%;min-height:46px;border:1px solid #557b9b;background:#112737;border-radius:9px;padding:11px 12px;color:#fff;font:inherit}\n.cg-credit-editor input:focus-visible{outline:2px solid #ffae75;outline-offset:1px}\n@media(max-width:650px){.cg-credit-editor{grid-template-columns:1fr;padding:13px}}\n";
 css.textContent += ".cg-credit-totals{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin-top:13px}.cg-credit-totals>div{background:#203c53;border:1px solid #4c6e88;border-radius:11px;padding:11px}.cg-credit-totals small{display:block;font-size:10px;color:#b7cfdf;margin-bottom:5px}.cg-credit-totals b{font-size:19px;color:#fff}.cg-credit-transfer{padding:9px 0;border-bottom:1px solid #476782;font-size:12px;color:#d2e7f8}.cg-credit-transfer:last-child{border:0}@media(max-width:420px){.cg-credit-totals b{font-size:16px}}";
 document.head.append(css);
 let projectId=null, host=null;
 async function load(){
  if(!host)return;
  const status=host.querySelector(".cg-credit-status");
  status.textContent="Загружаем внутренний баланс...";
  try {
   const {data:{user},error:ue}=await db.auth.getUser();
   if(ue||!user){status.textContent="Войди в кабинет бригадира.";return}
   let query=db.from("foreman_extra_work_credits").select("id,report_id,project_id,credited_amount,original_amount,adjustment_reason,created_at").eq("foreman_user_id",user.id).order("created_at",{ascending:false}).limit(200);
   const {data:credits,error:ce}=await query;
   if(ce)throw ce;
   const all=credits||[];
   const visible=projectId?all.filter(x=>x.project_id===projectId):all;
   const total=visible.reduce((a,x)=>a+Number(x.credited_amount),0);
   host.querySelector(".cg-credit-amount").textContent=money(total);
   let payouts=[];
   if(visible.length){
    const {data,error:pe}=await db.from("foreman_extra_work_payouts")
      .select("credit_id,amount,payment_method,paid_on,note,created_at")
      .in("credit_id",visible.map(x=>x.id)).order("created_at",{ascending:false}).limit(2000);
    if(pe)throw pe;
    payouts=data||[];
   }
   const paid=payouts.reduce((sum,p)=>sum+Number(p.amount),0);
   const due=Math.max(0,total-paid);
   host.querySelector(".cg-credit-paid").textContent=money(paid);
   host.querySelector(".cg-credit-due").textContent=money(due);
   const methodLabels={cash:"Наличные",bank:"Банковский перевод",blik:"BLIK",other:"Другое"};
   host.querySelector(".cg-credit-payouts").innerHTML=payouts.length?
     '<div class="cg-credit-note"><b>История отмеченных OWNER выплат</b>'+
     payouts.slice(0,10).map(p=>'<div class="cg-credit-transfer">✓ '+esc(p.paid_on)+' · '+money(p.amount)+' · '+esc(methodLabels[p.payment_method]||p.payment_method)+(p.note?' · '+esc(p.note):'')+'</div>').join("")+'</div>':
     '<p>Выплаты за дополнительные работы пока не зарегистрированы.</p>';
   const {data:messages,error:me}=await db.from("foreman_credit_notifications").select("id,project_id,message,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(20);
   if(me)throw me;
   const filtered=projectId?(messages||[]).filter(x=>x.project_id===projectId):messages||[];
   host.querySelector(".cg-credit-messages").innerHTML=filtered.slice(0,4).map(n=>
      '<div class="cg-credit-note"><b>✓ Работа принята OWNER</b><div>'+esc(n.message)+'</div><time>'+esc(new Date(n.created_at).toLocaleString("ru-RU"))+'</time></div>').join("") ||
      '<p>Пока нет зачислений за дополнительные работы.</p>';
   status.textContent=all.length?"Начислено сразу после принятия OWNER · без реальных переводов.":"Внутренние зачисления пока отсутствуют.";
  }catch(e){status.textContent="Не удалось загрузить начисления: "+e.message}
 }
 function attach(parent,id){
  if(!parent||parent.querySelector(".cg-credit-panel"))return;
  projectId=id||null;
  host=document.createElement("section");host.className="cg-credit-panel";
  host.innerHTML='<div class="cg-credit-header"><div><small>CONSTRUCTION GROUP · ВНУТРЕННИЙ СЧЁТ</small><strong class="cg-credit-amount">—</strong></div><button type="button" class="cg-credit-refresh">↻ Обновить</button></div>'+
    '<div class="cg-credit-totals"><div><small>Выплачено (учтено OWNER)</small><b class="cg-credit-paid">—</b></div><div><small>Осталось к выплате</small><b class="cg-credit-due">—</b></div></div>'+
    '<p>Начисления за допработы учитываются отдельно от основных объёмов и зарплат. Выплаты вносятся OWNER после выдачи денег. Это не банковский баланс.</p>'+
    '<p class="cg-credit-status" role="status"></p><div class="cg-credit-messages"></div><div class="cg-credit-payouts"></div>';
  host.querySelector(".cg-credit-refresh").onclick=load;
  parent.prepend(host);load();
 }
 document.addEventListener("cgWorkspaceReady",e=>{
   if(e.detail?.isOwner)return;
   const area=document.querySelector("#panel-overview");
   if(area)attach(area,e.detail.project.id);
 });
 document.addEventListener("DOMContentLoaded",()=>{
   if(location.pathname==="/foreman.html"){
    const parent=document.querySelector("#cgControlCenter .cg-main");
    if(parent)attach(parent,null);
   }
 });
})();
