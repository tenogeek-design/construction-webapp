"use strict";
// Owner-only manual payout ledger for approved foreman extra-work credits.
// Records a payout reported by OWNER. Does not transfer money or post to company cash/bank.
document.addEventListener("DOMContentLoaded", () => {
  const page=document.getElementById("payroll");
  if(!page||!window.supabase)return;
  const db=window.supabase.createClient("https://yepxskcfxyiyqqhmdpve.supabase.co","sb_publishable_2C4bPGasaBUDx-GJ_8ibDA_ct7LUZTH");
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const money=n=>new Intl.NumberFormat("pl-PL",{style:"currency",currency:"PLN"}).format(Number(n||0));
  const methodNames={cash:"Наличные",bank:"Банковский перевод",blik:"BLIK",other:"Другое"};
  const localToday=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);};
  let busy=false;

  const css=document.createElement("style");
  css.textContent=".extra-payouts{padding:14px 18px 20px}.extra-payouts *{box-sizing:border-box}.extra-payout-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:12px 0 18px}.extra-payout-stat{padding:13px;background:#1e3143;border:1px solid #43617a;border-radius:11px}.extra-payout-stat small{color:#b0c5d6;display:block}.extra-payout-stat strong{display:block;font-size:20px;margin-top:7px;color:#ffbd90}.extra-payout-card{border:1px solid #456078;background:#1d2d3d;padding:14px;border-radius:12px;margin:12px 0}.extra-payout-card header{display:flex;justify-content:space-between;flex-wrap:wrap;gap:9px;background:none!important;padding:0!important;border:0!important}.extra-payout-card h4{margin:0;color:#f3f8fc;font-size:15px}.extra-payout-card p{font-size:12px;line-height:1.5;color:#bad0df;margin:8px 0}.extra-payout-form{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}.extra-payout-form label{font-size:11px;color:#c0d2e1;display:grid;gap:5px}.extra-payout-form input,.extra-payout-form select{min-width:0;width:100%;padding:10px;border:1px solid #55738b;border-radius:8px;background:#142536;color:white}.extra-payout-form button{grid-column:1/-1;min-height:40px;border:1px solid #df9a63;background:#a65e2f;color:#fff;border-radius:8px;font-weight:800}.extra-payout-history{border-top:1px solid #41596e;padding-top:9px;margin-top:12px}.extra-payout-history p{margin:5px 0}.extra-payout-meta{font-size:11px;color:#a4bdd0}.extra-payout-error{color:#ffb7b7!important}.extra-payout-refresh{padding:9px 14px;border-radius:9px;background:#294a64;border:1px solid #5a829d;color:#fff;cursor:pointer}@media(max-width:620px){.extra-payouts{padding:12px}.extra-payout-stats{grid-template-columns:1fr;gap:7px}.extra-payout-stat{display:flex;align-items:center;justify-content:space-between}.extra-payout-stat strong{margin:0;font-size:18px}.extra-payout-form{grid-template-columns:1fr}}";
  document.head.appendChild(css);

  const panel=document.createElement("section");
  panel.className="panel";
  panel.id="ownerExtraWorkPayouts";
  panel.style.marginTop="20px";
  panel.innerHTML='<div class="panel-header"><div><h3>Выплаты бригадирам за дополнительные работы</h3><p>OWNER фиксирует уже выданные деньги. Автоматического перевода и списания из кассы нет.</p></div><button class="extra-payout-refresh" type="button">↻ Обновить</button></div>'+
    '<div class="extra-payouts"><p id="ownerExtraPayoutMessage" role="status">Загрузка...</p><div id="ownerExtraPayoutContents"></div></div>';
  const target=page.querySelector(".panel");
  if(target)page.insertBefore(panel,target);else page.appendChild(panel);
  const message=panel.querySelector("#ownerExtraPayoutMessage");
  const contents=panel.querySelector("#ownerExtraPayoutContents");
  const notify=(s,bad=false)=>{message.textContent=s;message.classList.toggle("extra-payout-error",bad);};
  panel.querySelector(".extra-payout-refresh").onclick=refresh;

  async function refresh(){
    if(busy)return;
    busy=true;notify("Загружаем начисления и историю выплат...");
    try{
      const {data:{user},error:authError}=await db.auth.getUser();
      if(authError||!user)throw Error("Войдите в аккаунт OWNER.");
      const {data:roles,error:re}=await db.from("app_user_roles").select("role_code").eq("user_id",user.id).eq("role_code","owner").is("revoked_at",null).limit(1);
      if(re)throw re;
      if(!roles?.length){panel.hidden=true;return;}
      panel.hidden=false;
      const {data:credits,error:ce}=await db.from("foreman_extra_work_credits").select("id,project_id,foreman_user_id,credited_amount,created_at").order("created_at",{ascending:false}).limit(500);
      if(ce)throw ce;
      const items=credits||[];
      if(!items.length){contents.innerHTML="<p>Подтверждённых начислений за дополнительные работы пока нет.</p>";notify("Начислений нет.");return;}
      const ids=items.map(c=>c.id);
      const userIds=[...new Set(items.map(c=>c.foreman_user_id))];
      const projectIds=[...new Set(items.map(c=>c.project_id))];
      const [pay,emp,proj]=await Promise.all([
        db.from("foreman_extra_work_payouts").select("id,credit_id,amount,payment_method,paid_on,note,created_at").in("credit_id",ids).order("created_at",{ascending:false}).limit(2000),
        db.from("employees").select("user_id,full_name").in("user_id",userIds),
        db.from("projects").select("id,name").in("id",projectIds)
      ]);
      if(pay.error)throw pay.error;
      const payouts=pay.data||[];
      const employees=new Map((emp.error?[]:emp.data||[]).map(x=>[x.user_id,x.full_name]));
      const projects=new Map((proj.error?[]:proj.data||[]).map(x=>[x.id,x.name]));
      const byCredit=new Map();
      for(const p of payouts){if(!byCredit.has(p.credit_id))byCredit.set(p.credit_id,[]);byCredit.get(p.credit_id).push(p);}
      const credited=items.reduce((n,c)=>n+Number(c.credited_amount),0);
      const paid=payouts.reduce((n,p)=>n+Number(p.amount),0);
      const stats='<div class="extra-payout-stats"><div class="extra-payout-stat"><small>Начислено</small><strong>'+money(credited)+'</strong></div><div class="extra-payout-stat"><small>Выплачено (учтено)</small><strong>'+money(paid)+'</strong></div><div class="extra-payout-stat"><small>Осталось к выплате</small><strong>'+money(credited-paid)+'</strong></div></div>';
      contents.innerHTML=stats+items.map(c=>{
        const history=byCredit.get(c.id)||[];
        const sum=history.reduce((n,p)=>n+Number(p.amount),0);
        const remaining=Math.max(0,Number(c.credited_amount)-sum);
        const name=esc(employees.get(c.foreman_user_id)||"Бригадир "+c.foreman_user_id.slice(0,8));
        const project=esc(projects.get(c.project_id)||"Объект "+c.project_id.slice(0,8));
        const paidList=history.map(p=>'<p>✓ '+esc(p.paid_on)+' · '+money(p.amount)+' · '+esc(methodNames[p.payment_method]||p.payment_method)+(p.note?' · '+esc(p.note):'')+'</p>').join("");
        return '<article class="extra-payout-card"><header><div><h4>'+name+'</h4><p>'+project+'</p></div><div><b>К выплате: '+money(remaining)+'</b></div></header>'+
          '<p>Начислено: '+money(c.credited_amount)+' · Выплачено: '+money(sum)+'</p>'+
          (remaining>0?'<form class="extra-payout-form" data-payout-credit="'+esc(c.id)+'" data-max="'+remaining.toFixed(2)+'">'+
            '<label>Сумма, zł<input name="amount" type="text" inputmode="decimal" placeholder="Например, 400,00" required></label>'+
            '<label>Способ выплаты<select name="method"><option value="cash">Наличные</option><option value="bank">Банк</option><option value="blik">BLIK</option><option value="other">Другое</option></select></label>'+
            '<label>Дата выдачи<input name="paidOn" type="date" value="'+localToday()+'" required></label>'+
            '<label>Комментарий<input name="note" type="text" maxlength="500" placeholder="Необязательно"></label>'+
            '<button type="submit">Записать выданную сумму</button></form>':'<p>✓ Начисление полностью закрыто.</p>')+
          '<div class="extra-payout-history"><strong>История выплат</strong>'+(paidList||'<p>Выплаты пока не зарегистрированы.</p>')+'</div></article>';
      }).join("");
      contents.querySelectorAll("form[data-payout-credit]").forEach(f=>f.addEventListener("submit",submitPayout));
      notify("Данные актуальны. Регистрация выплаты — только после фактической выдачи денег."+(items.length===500?" Показаны последние 500 начислений.":"")+(payouts.length===2000?" История ограничена последними 2000 записями.":""));
    }catch(e){notify("Не удалось загрузить выплаты: "+(e.message||e),true);}
    finally{busy=false;}
  }

  async function submitPayout(event){
    event.preventDefault();if(busy)return;
    const f=event.currentTarget;
    const raw=String(f.elements.amount.value||"").trim();
    if(!/^\d+(?:[.,]\d{1,2})?$/.test(raw)){notify("Сумма должна быть в формате 400 или 400,00.",true);return;}
    const amount=Number(raw.replace(",","."));
    const max=Number(f.dataset.max);
    if(!Number.isFinite(amount)||amount<=0||amount>max){notify("Укажите сумму больше нуля и не больше остатка "+money(max),true);return;}
    const method=f.elements.method.value;
    const paidOn=f.elements.paidOn.value;
    const note=f.elements.note.value.trim();
    if(!paidOn){notify("Укажите дату выдачи.",true);return;}
    if(!confirm("Вы УЖЕ выдали бригадиру "+money(amount)+"? Записать выплату "+paidOn+"? Деньги из банка или кассы автоматически не списываются."))return;
    busy=true;
    try{
      const {error}=await db.rpc("owner_record_foreman_extra_payout",{p_credit_id:f.dataset.payoutCredit,p_amount:amount,p_payment_method:method,p_paid_on:paidOn,p_note:note});
      if(error)throw error;
      busy=false;await refresh();
      notify("Выплата "+money(amount)+" записана. Остаток обновлён.");
    }catch(e){notify("Не удалось записать выплату: "+(e.message||e),true);}
    finally{busy=false;}
  }

  refresh();
});
