import { createClient } from "@supabase/supabase-js";

const DB="https://yepxskcfxyiyqqhmdpve.supabase.co";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const phaseIds=["inspection","demolition","electrical","plumbing","partition","floor","waterproofing","tile","finishing","covering","final","delivery"];
const phaseStates=new Set(["todo","doing","blocked","review","done"]);
const materialStates=new Set(["needed","ordered","delivered","used"]);
const issueStates=new Set(["open","working","resolved"]);
const textLength=(v,max)=>typeof v==="string"&&v.length<=max;
const dateValue=v=>v===""||v===null||(typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v));
const optionalAmount=v=>v==null||v===""||(typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100000000);

function validatePlan(p){
 if(!p||Array.isArray(p)||typeof p!=="object"||p.version!==1) return "Unsupported plan version";
 if(!optionalAmount(p.area)||!textLength(p.contact||"",200)||!textLength(p.access||"",600)||
    !textLength(p.siteNotes||"",2000)||!textLength(p.nextAction||"",1000)||!dateValue(p.targetDate))
  return "Invalid apartment details";
 if(!Array.isArray(p.stages)||p.stages.length!==12||new Set(p.stages.map(x=>x.key)).size!==12||
    !phaseIds.every(k=>p.stages.some(x=>x.key===k)))return "Apartment stages are incomplete";
 for(const st of p.stages){
  if(!phaseStates.has(st.status)||!dateValue(st.start)||!dateValue(st.end)||
     !optionalAmount(st.budget)||!textLength(st.owner||"",100)||!textLength(st.notes||"",1400)||
     !Array.isArray(st.tasks)||st.tasks.length>35) return "Invalid stage data";
  if(!st.tasks.every(t=>textLength(t.id,75)&&textLength(t.title,200)&&typeof t.done==="boolean"))return "Invalid stage tasks";
  if(st.status==="done"&&st.tasks.some(t=>!t.done))return "Complete the stage checklist before OWNER acceptance";
 }
 if(!Array.isArray(p.materials)||p.materials.length>120||
   !p.materials.every(m=>textLength(m.id,75)&&textLength(m.name,170)&&textLength(m.quantity||"",70)&&
      optionalAmount(m.expectedCost)&&materialStates.has(m.status)&&dateValue(m.neededBy)&&textLength(m.note||"",500)))
  return "Invalid material list";
 if(!Array.isArray(p.issues)||p.issues.length>100||
   !p.issues.every(i=>textLength(i.id,75)&&textLength(i.title,220)&&
      issueStates.has(i.status)&&textLength(i.responsible||"",100)&&dateValue(i.due)&&textLength(i.note||"",700)))
  return "Invalid blocker list";
 return null;
}

export default async function handler(req,res){
 res.setHeader("Cache-Control","private, no-store");
 if(!["GET","POST"].includes(req.method))return res.status(405).json({error:"Method not allowed"});
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!key)return res.status(503).json({error:"Server configuration missing"});
 const token=(req.headers.authorization||"").match(/^Bearer\s+(.+)$/i)?.[1];
 if(!token)return res.status(401).json({error:"Login required"});
 const db=createClient(process.env.SUPABASE_URL||DB,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:auth,error:authErr}=await db.auth.getUser(token);
 if(authErr||!auth?.user)return res.status(401).json({error:"Session expired"});
 const user=auth.user;
 try{
  const {data:roles,error:re}=await db.from("app_user_roles").select("role_code")
    .eq("user_id",user.id).is("revoked_at",null);
  if(re)throw re;
  const isOwner=(roles||[]).some(x=>x.role_code==="owner");
  const isForeman=(roles||[]).some(x=>x.role_code==="foreman");
  if(!isOwner&&!isForeman)return res.status(403).json({error:"OWNER / foreman access required"});
  const body=req.method==="POST"?(typeof req.body==="string"?JSON.parse(req.body):req.body||{}):null;
  const id=req.method==="GET"?req.query?.id:body.projectId;
  if(typeof id!=="string"||!UUID.test(id))return res.status(400).json({error:"Invalid project ID"});
  const {data:project,error:pe}=await db.from("projects").select(
   "id,name,city,street,building_number,apartment_number,status,start_date,end_date,contract_amount,foreman_id,brigade_id"
  ).eq("id",id).maybeSingle();
  if(pe)throw pe;
  if(!project)return res.status(404).json({error:"Object not found"});
  if(!isOwner){
   const {data:employee,error:ee}=await db.from("employees").select("id,status")
     .eq("user_id",user.id).maybeSingle();
   if(ee)throw ee;
   if(!employee||employee.status!=="active"||project.foreman_id!==employee.id)
    return res.status(403).json({error:"Object is not assigned to this foreman"});
  }
  const {data:planRow,error:planErr}=await db.from("cg_apartment_controls")
   .select("revision,plan,updated_at,last_saved_by").eq("project_id",id).maybeSingle();
  if(planErr)throw planErr;
  if(req.method==="GET"){
   const [sr,hr,rr]=await Promise.all([
    db.from("project_work_stages").select("id,name,sort_order").eq("project_id",id).order("sort_order"),
    db.from("cg_apartment_control_history").select("revision,changed_at,changed_by")
     .eq("project_id",id).order("revision",{ascending:false}).limit(12),
    db.from("daily_work_reports").select("id,work_date,status,description")
     .eq("project_id",id).order("work_date",{ascending:false}).limit(5)
   ]);
   if(sr.error||hr.error||rr.error)throw sr.error||hr.error||rr.error;
   const stageIds=(sr.data||[]).map(x=>x.id);
   let positions=[];
   if(stageIds.length){
    const q=await db.from("project_work_positions")
     .select("stage_id,quantity,rate,completed_quantity").in("stage_id",stageIds);
    if(q.error)throw q.error;
    positions=q.data||[];
   }
   const progress=positions.reduce((a,x)=>{
    const total=Number(x.quantity||0),done=Math.min(total,Number(x.completed_quantity||0));
    const rate=Number(x.rate||0);
    a.planned+=total*rate;a.completed+=Math.max(0,done)*rate;a.positions++;
    return a;
   },{planned:0,completed:0,positions:0});
   const actors=[...new Set((hr.data||[]).map(h=>h.changed_by).filter(Boolean))];
   let staff=[];
   if(actors.length){
    const people=await db.from("employees").select("user_id,full_name").in("user_id",actors);
    if(!people.error)staff=people.data||[];
   }
   const nameMap=new Map(staff.map(e=>[e.user_id,e.full_name]));
   const audit=(hr.data||[]).map(h=>({...h,changedByName:nameMap.get(h.changed_by)||(h.changed_by===user.id?"Вы":"Участник проекта")}));
   return res.status(200).json({project,isOwner,revision:planRow?.revision||0,
    plan:planRow?.plan||null,updatedAt:planRow?.updated_at||null,
    history:audit,reports:rr.data||[],progress});
  }
  const plan=body.plan;
  if(!Number.isInteger(body.expectedRevision)||body.expectedRevision<0)
    return res.status(400).json({error:"Invalid plan revision"});
  const error=validatePlan(plan);
  if(error)return res.status(400).json({error});
  if(Buffer.byteLength(JSON.stringify(plan),"utf8")>110000)
    return res.status(413).json({error:"Plan is too large"});
  if(!isOwner){
   for(const stage of plan.stages){
    const before=(planRow?.plan?.stages||[]).find(x=>x.key===stage.key);
    if(stage.status==="done"&&before?.status!=="done")
     return res.status(403).json({error:"Only OWNER can accept completed stages"});
    if(before?.status==="done"&&stage.status!=="done")
     return res.status(403).json({error:"Only OWNER can reopen accepted stages"});
   }
  }
  const {data:revision,error:saveErr}=await db.rpc("cg_save_apartment_control",{
    p_project_id:id,p_expected_revision:body.expectedRevision,p_plan:plan,p_actor:user.id
  });
  if(saveErr){
   const conflict=saveErr.code==="40001"||/revision conflict/i.test(saveErr.message||"");
   return res.status(conflict?409:400).json({error:conflict?"План уже изменён в другом кабинете. Обнови страницу перед сохранением.":saveErr.message});
  }
  return res.status(200).json({saved:true,revision,isOwner});
 }catch(e){console.error("Apartment control",e);return res.status(500).json({error:"Не удалось загрузить или сохранить план квартиры"})}
}
