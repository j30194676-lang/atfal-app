"use strict";
const NAMES=["kids","kidprices","receipts","sessions","expenses","staff","staffprices","ledger","sadv","emps","epay","eadv","tre","xfer","config"];
const DATEKEY={receipts:"date",sessions:"date",expenses:"date",ledger:"date",sadv:"date",eadv:"date",epay:"date",xfer:"date"};
const METHODS=["نقدي","فودافون كاش","إنستاباي","تحويل بنكي"];
const CATS=["إيجار","مستلزمات طبية","نظافة","ضيافة","إعلانات ممولة","مصاريف إدارية","أجهزة طبية","مصروفات أخرى"];
const ATT=["حضر","غياب محسوب","ملغي"];
const LEVELS=["A","B","C"];
const LTYPES=["دفعة","مكافأة","خصم"];
const MONTHS=["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
const raw={};NAMES.forEach(n=>raw[n]=new Map());
const dl=true,ROLES_OK=["accountant","management","reception"];
let sb=null,session=null,profile=null,profs=null,started=false,state="loading",saveErr="",ver=0,role="loading";
const ROLE_NAME={accountant:"المحاسب",management:"الإدارة",reception:"الاستقبال",viewer:"عرض فقط",loading:""};
const ROLE_VIEWS={reception:["today","kids","sessions","guide"]},WRITES={reception:["kids","sessions"],management:["staff","staffprices","kidprices"]};
const LIM={reception:{kids:[0,1,2,3,9],sessions:[0,1,2,3,4,8]}};
const full=()=>role==="accountant";
const seesAll=()=>role==="accountant"||role==="management";
function can(n,act){if(full())return true;return act!=="delete"&&!!WRITES[role]?.includes(n)}
const $=s=>document.querySelector(s);
function h(tag,props,...kids){const e=document.createElement(tag);for(const[k,v]of Object.entries(props||{})){if(k.startsWith("on"))e.addEventListener(k.slice(2),v);else if(k in e&&typeof v!=="string")e[k]=v;else if(v!=null)e.setAttribute(k,v)}e.append(...kids.flat().filter(x=>x!=null&&x!==false));return e}
const pad=n=>String(n).padStart(2,"0");
const today=()=>{const d=new Date();return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};
const lastDay=m=>{const[y,mm]=m.split("-").map(Number);return `${m}-${pad(new Date(y,mm,0).getDate())}`};
let month=today().slice(0,7),from=month+"-01",to=lastDay(month),year=+today().slice(0,4),query="",stKid="";
const money=n=>(Math.round(n)||0).toLocaleString("en-US");
const fdate=d=>d?d.split("-").reverse().join("/"):"";
const num=v=>Number(v)||0;
const sum=(a,f)=>a.reduce((t,x)=>t+num(f(x)),0);
const V=x=>x==null?0:x;
const inR=(d,a,b)=>!!d&&d>=a&&d<=b;
const X=(t,c)=>({t,c});
const txt=v=>v&&typeof v==="object"?v.t:v;

/* ---------- cached views of the records ---------- */
const ac={},mc={},gc={};
function all(n){const c=ac[n];if(c&&c.v===ver)return c.a;const out=[...raw[n].values()];ac[n]={v:ver,a:out};return out}
function byId(n,id){let c=mc[n];if(!c||c.v!==ver)c=mc[n]={v:ver,m:new Map(all(n).map(r=>[r.id,r]))};return c.m.get(id)}
function grp(n,k){const key=n+"|"+k;let c=gc[key];if(!c||c.v!==ver){const m=new Map();for(const r of all(n)){if(!m.has(r[k]))m.set(r[k],[]);m.get(r[k]).push(r)}c=gc[key]={v:ver,m}}return c.m}
const of=(n,k,id)=>grp(n,k).get(id)||[];
const kidName=id=>byId("kids",id)?.name||"—";
const staffName=id=>byId("staff",id)?.name||"—";
const empName=id=>byId("emps",id)?.name||"—";
const byName=(a,b)=>String(a.name).localeCompare(String(b.name),"ar");

/* ---------- storage: one row per record in Supabase ---------- */
let chain=Promise.resolve();
function enqueue(f){chain=chain.then(async()=>{const{error}=await f();if(error)throw error}).then(()=>{if(saveErr){saveErr="";render()}})
  .catch(async e=>{saveErr=e.code==="42501"?"ليس لديك صلاحية لهذا التعديل. تم التراجع عنه.":"آخر تعديل لم يُحفظ. تأكد من الاتصال وأعد إدخاله.";try{await loadAll()}catch{}render()});return chain}
function put(n,rec){raw[n].set(rec.id,rec);ver++;render();const{id,...data}=rec;return enqueue(()=>sb.from("records").upsert({coll:n,id,data}))}
function del(n,id){raw[n].delete(id);ver++;render();return enqueue(()=>sb.from("records").delete().eq("coll",n).eq("id",id))}
const save=(n,rec)=>put(n,rec);
const remove=(n,r)=>del(n,r.id);
async function loadAll(){
  const rows=[];for(let f=0;;f+=1000){const{data,error}=await sb.from("records").select("coll,id,data").order("coll").order("id").range(f,f+999);if(error)throw error;rows.push(...data);if(data.length<1000)break}
  NAMES.forEach(n=>raw[n]=new Map());rows.forEach(r=>{if(raw[r.coll])raw[r.coll].set(r.id,{...r.data,id:r.id})});ver++}
function subscribe(){
  sb.channel("records").on("postgres_changes",{event:"*",schema:"public",table:"records"},p=>{
    if(p.eventType==="DELETE")raw[p.old.coll]?.delete(p.old.id);else{const r=p.new;raw[r.coll]?.set(r.id,{...r.data,id:r.id})}ver++;render()}).subscribe()}
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);

/* ---------- accounting: prices come from the date of each session ---------- */
function effOf(list,d){let b=null;for(const r of list||[])if(r.date<=d&&(!b||r.date>b.date))b=r;return b}
const kidPriceAt=(kid,d)=>{const p=effOf(of("kidprices","kid",kid),d);return p?num(p.price):null};
const rateAt=(level,d)=>{const p=effOf(of("staffprices","level",level),d);return p?num(p.amount):null};
const sPrice=s=>s.att==="ملغي"?0:kidPriceAt(s.kid,s.date);
const sLevel=s=>byId("staff",s.staff)?.level||"";
function sDue(s){if(s.att!=="حضر")return 0;const l=sLevel(s);return l?rateAt(l,s.date):null}
const missing=s=>sPrice(s)==null||sDue(s)==null;
function kidAgg(id){const ss=of("sessions","kid",id),due=sum(ss,s=>V(sPrice(s))),paid=sum(of("receipts","kid",id),r=>r.amount);
  return{att:ss.filter(s=>s.att==="حضر").length,due,paid,rem:due-paid}}
function staffAgg(id){const ss=of("sessions","staff",id),lg=of("ledger","staff",id),t=x=>sum(lg.filter(r=>r.type===x),r=>r.amount);
  const due=sum(ss,s=>V(sDue(s)))+t("مكافأة")-t("خصم"),pay=t("دفعة"),adv=sum(of("sadv","staff",id),r=>r.amount);
  return{att:ss.filter(s=>s.att==="حضر").length,due,pay,adv,rem:due-pay-adv}}
const epayNet=r=>num(r.base)+num(r.bonus)-num(r.deduct)-num(r.advDeduct);
function empAgg(id){const p=of("epay","emp",id),taken=sum(of("eadv","emp",id),r=>r.amount),ded=sum(p,r=>r.advDeduct);return{paid:sum(p,epayNet),taken,ded,rem:taken-ded}}
function summary(a,b){
  const R=r=>inR(r.date,a,b),rec=sum(all("receipts").filter(R),x=>x.amount),exp=sum(all("expenses").filter(R),x=>x.amount),
   ss=all("sessions").filter(R),lg=all("ledger").filter(R),t=x=>sum(lg.filter(r=>r.type===x),r=>r.amount),
   sd=sum(ss,s=>V(sDue(s)))+t("مكافأة")-t("خصم"),sal=sum(all("epay").filter(R),epayNet);
  return{rec,exp,sd,sal,out:exp+sd+sal,net:rec-exp-sd-sal,att:ss.filter(s=>s.att==="حضر").length,abs:ss.filter(s=>s.att==="غياب محسوب").length,kdue:sum(ss,s=>V(sPrice(s))),ss,lg}}
function treasury(){const o=byId("config","opening")||{};return METHODS.map((m,i)=>{const open=num(o["m"+i]),M=x=>x.method===m,inn=sum(all("receipts").filter(M),x=>x.amount),
  out=sum(all("expenses").filter(M),x=>x.amount)+sum(all("ledger").filter(x=>M(x)&&x.type==="دفعة"),x=>x.amount)+sum(all("sadv").filter(M),x=>x.amount)+sum(all("eadv").filter(M),x=>x.amount)+sum(all("epay").filter(M),epayNet);
  return{m,i,open,inn,out,bal:open+inn-out}})}

/* ---------- forms ---------- */
const opts=a=>a.map(x=>[x,x]);
const nameOpts=n=>()=>all(n).sort(byName).map(k=>[k.id,k.name+(k.state==="متوقف"?" (متوقف)":"")]);
const F=(k,label,type="text",extra={})=>({k,label,type,...extra});
const NOTES=F("notes","ملاحظات","text",{optional:true});
function openForm(title,fields,init,onSave,onDelete){
  const d=$("#dlg"),inputs={},msg=h("p",{id:"msg",role:"alert"});
  const rows=fields.map(f=>{let el;const v=init[f.k]??(typeof f.def==="function"?f.def():f.def)??"";
    if(f.type==="select"){el=h("select",{id:"f-"+f.k,required:!f.optional},h("option",{value:""},"اختر"),f.options().map(([a,b])=>h("option",{value:a},b)));el.value=v}
    else{el=h("input",{id:"f-"+f.k,type:f.type,required:!f.optional,step:f.type==="number"?"any":null,min:f.type==="number"?"0":null});el.value=v}
    inputs[f.k]=el;return h("label",{},f.label,el)});
  let sure=false;
  const del=onDelete&&h("button",{type:"button",class:"danger",onclick:()=>{if(!sure){sure=true;del.textContent="اضغط للتأكيد";return}const e=onDelete();if(e){msg.textContent=e;return}d.close()}},"حذف");
  d.replaceChildren(h("form",{onsubmit:ev=>{ev.preventDefault();const out={};fields.forEach(f=>out[f.k]=f.type==="number"?num(inputs[f.k].value):inputs[f.k].value.trim());
      const e=onSave(out);if(e){msg.textContent=e;return}d.close()}},
    h("h2",{},title),rows,msg,h("div",{class:"bar"},h("button",{type:"submit"},"حفظ"),h("button",{type:"button",class:"ghost",onclick:()=>d.close()},"إلغاء"),h("span",{class:"sp"}),del)));
  d.showModal();
}
const uses=(n,k,id)=>all(n).some(x=>x[k]===id);
const dupName=(n,v,r)=>all(n).some(x=>x.id!==r?.id&&x.name.trim()===v.name)?"هذا الاسم مسجل من قبل.":null;
const pos=v=>v.amount<=0?"اكتب مبلغاً أكبر من صفر.":null;
const pm=(k)=>F("method","طريقة الدفع","select",{options:()=>opts(METHODS),def:"نقدي"});
const D=F("date","التاريخ","date",{def:today});
const mainTre=()=>byId("tre","t-main")?"t-main":(all("tre")[0]?.id||"t-main");
const treOpts=()=>all("tre").sort((a,b)=>a.id==="t-main"?-1:b.id==="t-main"?1:byName(a,b)).map(t=>[t.id,t.name]);
const treName=r=>byId("tre",r.tr||mainTre())?.name||"الخزينة الأولى";
const TRF=F("tr","الخزينة","select",{options:()=>treOpts(),def:()=>mainTre(),optional:true});
const ENT={
 kids:{title:"الأطفال",one:"طفل",id:uid,
  fields:()=>[F("name","اسم الطفل"),F("guardian","ولي الأمر"),F("phone","الموبايل","tel",{optional:true}),F("date","تاريخ التسجيل","date",{def:today}),F("state","الحالة","select",{options:()=>opts(["نشط","متوقف"]),def:"نشط"}),NOTES],
  check:dupName.bind(null,"kids"),
  del:r=>(uses("sessions","kid",r.id)||uses("receipts","kid",r.id)||uses("kidprices","kid",r.id))&&"الطفل له سجلات. غيّر حالته إلى متوقف بدلاً من حذفه.",
  cols:[["الاسم",r=>r.name],["ولي الأمر",r=>r.guardian],["الموبايل",r=>r.phone],["الحالة",r=>r.state],
   ["سعر الجلسة الحالي",r=>{const p=kidPriceAt(r.id,today());return p==null?X("لا يوجد سعر","bad"):money(p)}],["جلسات منفذة",r=>kidAgg(r.id).att],["إجمالي المستحق",r=>money(kidAgg(r.id).due)],["المدفوع",r=>money(kidAgg(r.id).paid)],
   ["المتبقي",r=>{const a=kidAgg(r.id);return a.rem>0?X(money(a.rem),"bad"):money(a.rem)}],["ملاحظات",r=>r.notes]]},
 kidprices:{title:"أسعار الأطفال",one:"سعر",sort:"date",id:uid,
  fields:()=>[F("date","ساري من تاريخ","date",{def:today}),F("kid","اسم الطفل","select",{options:nameOpts("kids")}),F("price","سعر الجلسة (ج.م)","number"),NOTES],
  check:(v,r)=>v.price<=0?"اكتب سعراً أكبر من صفر.":all("kidprices").some(x=>x.id!==r?.id&&x.kid===v.kid&&x.date===v.date)?"لهذا الطفل سعر مسجل بنفس التاريخ.":null,
  cols:[["ساري من",r=>fdate(r.date)],["الطفل",r=>kidName(r.kid)],["سعر الجلسة",r=>money(r.price)],["ملاحظات",r=>r.notes]]},
 receipts:{title:"التحصيل",one:"دفعة",month:true,id:uid,
  fields:()=>[D,F("kid","اسم الطفل","select",{options:nameOpts("kids")}),F("amount","المبلغ (ج.م)","number"),pm(),TRF,NOTES],check:pos,
  cols:[["التاريخ",r=>fdate(r.date)],["الطفل",r=>kidName(r.kid)],["المبلغ",r=>money(r.amount)],["الطريقة",r=>r.method],["الخزينة",r=>treName(r)],["ملاحظات",r=>r.notes]]},
 sessions:{title:"الجلسات",one:"جلسة",month:true,id:uid,
  fields:()=>[D,F("kid","اسم الطفل","select",{options:nameOpts("kids")}),F("staff","اسم الأخصائي","select",{options:nameOpts("staff")}),F("att","الحضور","select",{options:()=>opts(ATT),def:"حضر"}),F("mins","مدة الجلسة (بالدقائق)","number",{def:60}),NOTES],
  cols:[["التاريخ",r=>fdate(r.date)],["الطفل",r=>kidName(r.kid)],["الأخصائي",r=>staffName(r.staff)],["الحضور",r=>r.att],["المدة (دقيقة)",r=>r.mins||60],
   ["سعر الجلسة على الطفل",r=>{const p=sPrice(r);return p==null?X("لا يوجد سعر للطفل","bad"):money(p)}],["مستوى الأخصائي",r=>sLevel(r)||X("حدد المستوى","bad")],
   ["مستحق الأخصائي",r=>{const d=sDue(r);return d==null?X(sLevel(r)?"لا يوجد سعر لهذا المستوى":"حدد مستوى الأخصائي","bad"):money(d)}],["ملاحظات",r=>r.notes]]},
 expenses:{title:"المصروفات",one:"مصروف",month:true,id:uid,
  fields:()=>[D,F("cat","البند","select",{options:()=>opts(CATS)}),F("desc","البيان"),F("amount","المبلغ (ج.م)","number"),pm(),TRF,NOTES],check:pos,
  cols:[["التاريخ",r=>fdate(r.date)],["البند",r=>r.cat],["البيان",r=>r.desc],["المبلغ",r=>money(r.amount)],["الطريقة",r=>r.method],["الخزينة",r=>treName(r)],["ملاحظات",r=>r.notes]]},
 staff:{title:"الأخصائيين",one:"أخصائي",id:uid,
  fields:()=>[F("name","اسم الأخصائي"),F("level","المستوى","select",{options:()=>opts(LEVELS)}),NOTES],check:dupName.bind(null,"staff"),
  del:r=>(uses("sessions","staff",r.id)||uses("ledger","staff",r.id)||uses("sadv","staff",r.id))&&"الأخصائي له سجلات ولا يمكن حذفه.",
  cols:[["الاسم",r=>r.name],["المستوى",r=>r.level],["سعر الجلسة الحالي",r=>{const p=rateAt(r.level,today());return p==null?X("لا يوجد سعر","bad"):money(p)}],["جلسات منفذة",r=>staffAgg(r.id).att],
   ["إجمالي المستحق",r=>money(staffAgg(r.id).due)],["الدفعات",r=>money(staffAgg(r.id).pay)],["السلف",r=>money(staffAgg(r.id).adv)],["المتبقي له",r=>money(staffAgg(r.id).rem)],["ملاحظات",r=>r.notes]]},
 staffprices:{title:"أسعار الأخصائيين",one:"سعر",sort:"date",id:uid,
  fields:()=>[F("date","ساري من تاريخ","date",{def:today}),F("level","المستوى","select",{options:()=>opts(LEVELS)}),F("amount","مبلغ الأخصائي عن الجلسة (ج.م)","number"),NOTES],
  check:(v,r)=>v.amount<=0?"اكتب مبلغاً أكبر من صفر.":all("staffprices").some(x=>x.id!==r?.id&&x.level===v.level&&x.date===v.date)?"هذا المستوى له سعر مسجل بنفس التاريخ.":null,
  cols:[["ساري من",r=>fdate(r.date)],["المستوى",r=>r.level],["مبلغ الجلسة",r=>money(r.amount)],["ملاحظات",r=>r.notes]]},
 ledger:{title:"دفعات الأخصائيين",one:"حركة",month:true,id:uid,
  fields:()=>[D,F("staff","اسم الأخصائي","select",{options:nameOpts("staff")}),F("amount","المبلغ (ج.م)","number"),F("type","النوع","select",{options:()=>opts(LTYPES),def:"دفعة"}),pm(),TRF,NOTES],check:pos,
  cols:[["التاريخ",r=>fdate(r.date)],["الأخصائي",r=>staffName(r.staff)],["النوع",r=>r.type],["المبلغ",r=>money(r.amount)],["الطريقة",r=>r.type==="دفعة"?r.method:""],["الخزينة",r=>r.type==="دفعة"?treName(r):""],["ملاحظات",r=>r.notes]]},
 sadv:{title:"سلف الأخصائيين",one:"سلفة",month:true,id:uid,
  fields:()=>[D,F("staff","اسم الأخصائي","select",{options:nameOpts("staff")}),F("amount","مبلغ السلفة (ج.م)","number"),pm(),TRF,NOTES],check:pos,
  cols:[["التاريخ",r=>fdate(r.date)],["الأخصائي",r=>staffName(r.staff)],["المبلغ",r=>money(r.amount)],["الطريقة",r=>r.method],["الخزينة",r=>treName(r)],["ملاحظات",r=>r.notes]]},
 emps:{title:"الموظفين",one:"موظف",id:uid,
  fields:()=>[F("name","اسم الموظف"),F("job","الوظيفة","text",{optional:true}),F("salary","الراتب الشهري","number",{def:0}),F("date","تاريخ التعيين","date",{def:today,optional:true}),F("state","الحالة","select",{options:()=>opts(["نشط","متوقف"]),def:"نشط"}),NOTES],check:dupName.bind(null,"emps"),
  del:r=>(uses("epay","emp",r.id)||uses("eadv","emp",r.id))&&"الموظف له سجلات. غيّر حالته إلى متوقف بدلاً من حذفه.",
  cols:[["الاسم",r=>r.name],["الوظيفة",r=>r.job],["الراتب الشهري",r=>money(r.salary)],["الحالة",r=>r.state],["إجمالي المصروف له",r=>money(empAgg(r.id).paid)],["السلف المأخوذة",r=>money(empAgg(r.id).taken)],
   ["سلف مخصومة",r=>money(empAgg(r.id).ded)],["متبقي السلف",r=>money(empAgg(r.id).rem)],["ملاحظات",r=>r.notes]]},
 epay:{title:"رواتب الموظفين",one:"راتب",month:true,id:uid,
  fields:()=>[F("date","تاريخ الصرف","date",{def:today}),F("emp","اسم الموظف","select",{options:nameOpts("emps")}),F("forMonth","عن شهر","month",{def:()=>month}),F("base","الراتب الأساسي (0 = من بيانات الموظف)","number",{def:0}),F("bonus","مكافآت","number",{def:0}),F("deduct","خصومات أخرى","number",{def:0}),F("advDeduct","سلف مخصومة","number",{def:0}),pm(),TRF,NOTES],
  prep:v=>{if(!v.base)v.base=num(byId("emps",v.emp)?.salary)},
  cols:[["تاريخ الصرف",r=>fdate(r.date)],["الموظف",r=>empName(r.emp)],["عن شهر",r=>r.forMonth],["الأساسي",r=>money(r.base)],["مكافآت",r=>money(r.bonus)],["خصومات",r=>money(r.deduct)],["سلف مخصومة",r=>money(r.advDeduct)],["صافي المصروف",r=>money(epayNet(r))],["الطريقة",r=>r.method],["الخزينة",r=>treName(r)],["ملاحظات",r=>r.notes]]},
 eadv:{title:"سلف الموظفين",one:"سلفة",month:true,id:uid,
  fields:()=>[D,F("emp","اسم الموظف","select",{options:nameOpts("emps")}),F("amount","مبلغ السلفة (ج.م)","number"),pm(),TRF,NOTES],check:pos,
  cols:[["التاريخ",r=>fdate(r.date)],["الموظف",r=>empName(r.emp)],["المبلغ",r=>money(r.amount)],["الطريقة",r=>r.method],["الخزينة",r=>treName(r)],["ملاحظات",r=>r.notes]]},
};
ENT.tre={title:"إدارة الخزائن",one:"خزينة",id:uid,
  fields:()=>[F("name","اسم الخزينة"),F("opening","رصيد أول المدة","number",{def:0}),NOTES],check:dupName.bind(null,"tre"),
  del:r=>(treMovesOf(r.id).length)&&"الخزينة عليها حركات ولا يمكن حذفها.",
  cols:[["الاسم",r=>r.name],["رصيد أول المدة",r=>money(r.opening)],["الرصيد الحالي",r=>money(treBalance(r.id))],["ملاحظات",r=>r.notes]]};
ENT.xfer={title:"تحويلات الخزائن",one:"تحويل",month:true,id:uid,
  fields:()=>[D,F("from","من خزينة","select",{options:()=>treOpts()}),F("to","إلى خزينة","select",{options:()=>treOpts()}),F("amount","المبلغ (ج.م)","number"),NOTES],
  check:v=>v.from===v.to?"اختر خزينتين مختلفتين.":v.amount<=0?"اكتب مبلغاً أكبر من صفر.":null,
  cols:[["التاريخ",r=>fdate(r.date)],["من",r=>byId("tre",r.from)?.name||"—"],["إلى",r=>byId("tre",r.to)?.name||"—"],["المبلغ",r=>money(r.amount)],["ملاحظات",r=>r.notes]]};
const NEED={xfer:["tre","خزينة"],receipts:["kids","طفل"],sessions:["kids","طفل","staff","أخصائي"],kidprices:["kids","طفل"],ledger:["staff","أخصائي"],sadv:["staff","أخصائي"],epay:["emps","موظف"],eadv:["emps","موظف"]};
function edit(n,r,pre){const E=ENT[n];
  if(!r&&NEED[n]){const nd=NEED[n];for(let i=0;i<nd.length;i+=2)if(!all(nd[i]).length){location.hash=nd[i];return}}
  openForm((r?"تعديل ":"إضافة ")+E.one,E.fields(),r?{...r}:{...(pre||{})},v=>{const bad=E.check?.(v,r);if(bad)return bad;E.prep?.(v,r);const rec={...(r||{id:E.id()}),...v};if(r&&r.demo)rec.demo=false;save(n,rec);if(!r&&E.month)month=(rec.date||month).slice(0,7),render()},
    r&&can(n,"delete")&&(()=>{const bad=E.del?.(r);if(bad)return bad;remove(n,r)}));
}

/* ---------- views ---------- */
const canEdit=()=>state==="local"||(state==="ready"&&full());
const canAdd=n=>(state==="local"||state==="ready")&&can(n,"add");
const cell=v=>v&&typeof v==="object"&&!(v instanceof Node)?h("span",{class:v.c},v.t):v;
const tbl=(heads,rows,foot)=>h("div",{class:"wrap"},h("table",{},h("thead",{},h("tr",{},["#",...heads].map(x=>h("th",{},x)))),h("tbody",{},rows.map((r,i)=>h("tr",{},[i+1,...r].map(c=>h("td",{},cell(c)))))),foot&&h("tfoot",{},h("tr",{},["",...foot].map(c=>h("td",{},cell(c)))))));
const stat=(l,v,c)=>h("div",{class:"stat"},h("span",{},l),h("b",{class:c||""},v));
const pick=(id,type,val,label,set)=>h("input",{id,type,value:val,"aria-label":label,onchange:e=>{if(e.target.value){set(e.target.value);render()}}});
function exportFile(filename,text){const a=h("a",{href:URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"})),download:filename});document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000)}
const csv=rows=>"\ufeff"+rows.map(r=>r.map(c=>{let s=String(c??"");if(/^[=+\-@]/.test(s)&&isNaN(s.replace(/,/g,"")))s="'"+s;return'"'+s.replace(/"/g,'""')+'"'}).join(",")).join("\r\n");
const nMissing=()=>all("sessions").filter(missing).length;
const warnMissing=()=>nMissing()?h("div",{class:"note bad"},`${nMissing()} جلسة ناقصها سعر الطفل أو مستوى الأخصائي أو سعر المستوى. راجع الخلايا الحمراء في الجلسات وأضف الأسعار الناقصة.`):null;
const colsFor=n=>LIM[role]?.[n]?LIM[role][n].map(i=>ENT[n].cols[i]):ENT[n].cols;
function listView(n){const E=ENT[n],COLS=colsFor(n),ed=can(n,"edit");
  const list=()=>{let a=all(n);if(E.month&&!query)a=a.filter(r=>String(r[DATEKEY[n]]).startsWith(month));
    if(E.month||E.sort)a.sort((x,y)=>String(y.date).localeCompare(x.date)||x.id.localeCompare(y.id));else a.sort(byName);
    if(query){const q=query.toLowerCase();a=a.filter(r=>COLS.map(([,g])=>String(txt(g(r))??"")).join(" ").toLowerCase().includes(q))}return a};
  const holder=h("div",{});
  const fill=()=>{const a=list();holder.replaceChildren(a.length?tbl([...COLS.map(c=>c[0]),...(ed?[""]:[])],a.map(r=>[...COLS.map(([,g])=>g(r)),...(ed?[h("button",{class:"ghost sm",disabled:!canAdd(n),onclick:()=>edit(n,r)},"تعديل")]:[])])):h("div",{class:"box empty"},state==="loading"?"جارٍ تحميل السجلات…":query?"لا توجد نتائج للبحث.":`لا توجد سجلات${E.month?" في هذا الشهر":""}. اضغط «إضافة ${E.one}» لتسجيل أول سطر.`))};
  fill();
  return[h("div",{class:"bar"},h("h2",{},E.title),can(n,"add")&&h("button",{disabled:!canAdd(n),onclick:()=>edit(n)},"إضافة "+E.one),h("span",{class:"sp"}),
    h("input",{id:"search",type:"search",placeholder:"بحث بالاسم في كل السجلات",value:query,oninput:e=>{query=e.target.value;fill()}}),E.month&&pick("pick-month","month",month,"الشهر",v=>month=v),
    dl&&seesAll()&&h("button",{class:"ghost",onclick:()=>exportFile(n+".csv",csv([["#",...COLS.map(c=>c[0])],...list().map((r,i)=>[i+1,...COLS.map(([,g])=>txt(g(r)))])]))},"تنزيل الجدول")),n==="sessions"&&seesAll()&&warnMissing(),holder];
}
function rangeBar(title){return h("div",{class:"bar"},h("h2",{},title),h("span",{class:"mut"},"من"),pick("from","date",from,"من تاريخ",v=>from=v),h("span",{class:"mut"},"إلى"),pick("to","date",to,"إلى تاريخ",v=>to=v))}
function summaryBody(from,to){
  const s=summary(from,to),t=treasury(),R=r=>inR(r.date,from,to);
  const cats=CATS.map(c=>[c,sum(all("expenses").filter(x=>R(x)&&x.cat===c),x=>x.amount)]),other=sum(all("expenses").filter(x=>R(x)&&!CATS.includes(x.cat)),x=>x.amount);
  const stf=all("staff").sort(byName).map(p=>{const ss=s.ss.filter(x=>x.staff===p.id),lg=s.lg.filter(x=>x.staff===p.id),bn=sum(lg.filter(x=>x.type==="مكافأة"),x=>x.amount)-sum(lg.filter(x=>x.type==="خصم"),x=>x.amount),
     paid=sum(lg.filter(x=>x.type==="دفعة"),x=>x.amount)+sum(all("sadv").filter(x=>x.staff===p.id&&R(x)),x=>x.amount);
     return[p.name,p.level,ss.filter(x=>x.att==="حضر").length,money(sum(ss,x=>V(sDue(x)))),money(bn),money(paid),money(staffAgg(p.id).rem)]});
  const kds=all("kids").sort(byName).map(k=>{const ss=s.ss.filter(x=>x.kid===k.id);return[k.name,ss.filter(x=>x.att==="حضر").length,ss.filter(x=>x.att==="غياب محسوب").length,money(sum(ss,x=>V(sPrice(x)))),money(sum(all("receipts").filter(x=>x.kid===k.id&&R(x)),x=>x.amount)),(()=>{const r=kidAgg(k.id).rem;return r>0?X(money(r),"bad"):money(r)})()]});
  return[
   h("div",{class:"stats"},stat("دخلنا (التحصيل)",money(s.rec)),stat("صرفنا (المصروفات)",money(s.exp)),stat("مستحقات الأخصائيين",money(s.sd)),stat("رواتب الموظفين",money(s.sal)),
    stat("الصافي (ربح / خسارة)",money(s.net),s.net<0?"bad":"good"),stat("الجلسات المنفذة",s.att),stat("غياب محسوب",s.abs),stat("مستحق على الأطفال في الفترة",money(s.kdue)),
    stat("متبقي على أولياء الأمور",money(sum(all("kids"),k=>kidAgg(k.id).rem)),"warn")),
   h("div",{class:"cols"},
    h("section",{},h("h3",{},"المصروفات حسب البند"),tbl(["البند","ج.م"],[...cats.map(([c,v])=>[c,money(v)]),...(other?[["بنود أخرى",money(other)]]:[])],["الإجمالي",money(s.exp)])),
    h("section",{},h("div",{class:"bar"},h("h3",{},"الخزنة (الرصيد الحالي)"),h("button",{class:"ghost sm",disabled:!canEdit(),onclick:()=>openForm("أرصدة أول المدة",METHODS.map((m,i)=>F("m"+i,m,"number",{def:0})),{...(byId("config","opening")||{})},v=>{put("config",{...v,id:"opening"})})},"أرصدة أول المدة")),
      tbl(["الطريقة","أول المدة","داخل","خارج","الرصيد"],t.map(x=>[x.m,money(x.open),money(x.inn),money(x.out),money(x.bal)]),["الإجمالي",money(sum(t,x=>x.open)),money(sum(t,x=>x.inn)),money(sum(t,x=>x.out)),money(sum(t,x=>x.bal))]))),
   h("section",{},h("h3",{},"تفصيل الأخصائيين في الفترة"),stf.length?tbl(["الأخصائي","المستوى","جلسات منفذة","مستحقه من الجلسات","مكافآت - خصومات","مدفوع له (دفعات + سلف)","المتبقي له"],stf):h("div",{class:"box empty"},"سجّل الأخصائيين أولاً.")),
   h("section",{},h("h3",{},"تفصيل الأطفال في الفترة"),kds.length?tbl(["الطفل","جلسات منفذة","غياب محسوب","المستحق عن الفترة","المدفوع في الفترة","المتبقي (كل الفترات)"],kds):h("div",{class:"box empty"},"سجّل الأطفال أولاً."))];
}
function dashboard(){return[rangeBar("ملخص الفترة"),warnMissing(),...summaryBody(from,to)]}
function statement(){
  const kids=all("kids").sort(byName);if(!stKid||!byId("kids",stKid))stKid=kids[0]?.id||"";
  const head=h("div",{class:"bar"},h("h2",{},"كشف طفل"),
   h("select",{id:"st-kid","aria-label":"اسم الطفل",onchange:e=>{stKid=e.target.value;render()}},kids.map(k=>h("option",{value:k.id,selected:k.id===stKid},k.name))),
   h("span",{class:"mut"},"من"),pick("from","date",from,"من تاريخ",v=>from=v),h("span",{class:"mut"},"إلى"),pick("to","date",to,"إلى تاريخ",v=>to=v));
  if(!stKid)return[head,h("div",{class:"box empty"},"سجّل طفلاً أولاً.")];
  const R=r=>inR(r.date,from,to),ss=of("sessions","kid",stKid).filter(R),rc=of("receipts","kid",stKid).filter(R),a=kidAgg(stKid);
  return[head,h("div",{class:"stats"},stat("جلسات منفذة في الفترة",ss.filter(x=>x.att==="حضر").length),stat("غياب محسوب",ss.filter(x=>x.att==="غياب محسوب").length),stat("المستحق عن الفترة",money(sum(ss,x=>V(sPrice(x))))),stat("المدفوع في الفترة",money(sum(rc,x=>x.amount))),
    stat("إجمالي المستحق (كل الفترات)",money(a.due)),stat("إجمالي المدفوع (كل الفترات)",money(a.paid)),stat("المتبقي على الطفل",money(a.rem),a.rem>0?"bad":"good")),
   h("div",{class:"cols"},h("section",{},h("h3",{},"الجلسات"),ss.length?tbl(["التاريخ","الأخصائي","الحضور","السعر"],ss.sort((x,y)=>x.date.localeCompare(y.date)).map(x=>[fdate(x.date),staffName(x.staff),x.att,sPrice(x)==null?X("لا يوجد سعر","bad"):money(sPrice(x))])):h("div",{class:"box empty"},"لا جلسات في الفترة.")),
    h("section",{},h("h3",{},"المدفوعات"),rc.length?tbl(["التاريخ","المبلغ","الطريقة"],rc.sort((x,y)=>x.date.localeCompare(y.date)).map(x=>[fdate(x.date),money(x.amount),x.method])):h("div",{class:"box empty"},"لا مدفوعات في الفترة.")))];
}
function reports(){
  const rows=MONTHS.map((m,i)=>{const k=`${year}-${pad(i+1)}`;return[m,summary(k+"-01",lastDay(k))]});
  const head=["الشهر","التحصيل","المصروفات","مستحقات الأخصائيين","رواتب الموظفين","إجمالي المرتبات","صافي الربح"],
   line=([m,p])=>[m,money(p.rec),money(p.exp),money(p.sd),money(p.sal),money(p.sd+p.sal),p.net<0?X(money(p.net),"bad"):money(p.net)];
  const tot={rec:sum(rows,r=>r[1].rec),exp:sum(rows,r=>r[1].exp),sd:sum(rows,r=>r[1].sd),sal:sum(rows,r=>r[1].sal),net:sum(rows,r=>r[1].net)};
  return[h("div",{class:"bar"},h("h2",{},"التقرير السنوي"),h("input",{id:"year",type:"number",value:year,"aria-label":"السنة",onchange:e=>{year=num(e.target.value)||year;render()}}),dl&&h("button",{class:"ghost",onclick:()=>exportFile(`annual-${year}.csv`,csv([head,...rows.map(line).map(r=>r.map(txt))]))},"تنزيل التقرير")),
   tbl(head,rows.map(line),line(["الإجمالي",tot]))];
}
let restoreMsg="",usersMsg="";
const ROLE_OPTS=[["accountant","المحاسب"],["management","الإدارة"],["reception","الاستقبال"],["none","بدون صلاحية"]];
async function loadProfs(){const{data,error}=await sb.from("profiles").select("user_id,email,name,role").order("email");profs=error?[]:data;if(error)usersMsg="تعذّر تحميل المستخدمين.";render()}
function usersView(){
  if(!profs){loadProfs();return[h("h2",{},"المستخدمون"),h("div",{class:"box empty"},"جارٍ التحميل…")]}
  return[h("div",{class:"bar"},h("h2",{},"المستخدمون"),h("button",{class:"ghost",onclick:()=>{profs=null;usersMsg="";render()}},"تحديث")),
   h("p",{class:"mut"},"أنشئ المستخدم من لوحة Supabase (Authentication ثم Add user). يظهر هنا فورا بصلاحية «بدون صلاحية»، وتحدد صلاحيته من هنا."),
   usersMsg&&h("p",{role:"status"},usersMsg),
   tbl(["البريد","الصلاحية",""],profs.map(p=>{const me=p.user_id===session.user.id,sel=h("select",{id:"role-"+p.user_id,disabled:me,"aria-label":"الصلاحية"},ROLE_OPTS.map(([v,t])=>h("option",{value:v,selected:v===p.role},t)));
     return[p.email+(me?" (أنت)":""),sel,me?"":h("button",{class:"sm",onclick:async()=>{const{error}=await sb.from("profiles").update({role:sel.value}).eq("user_id",p.user_id);usersMsg=error?"تعذّر الحفظ.":"تم حفظ الصلاحية.";if(!error)p.role=sel.value;render()}},"حفظ")]}))]}
function loginView(){
  const msg=h("p",{id:"msg",role:"alert"}),em=h("input",{id:"email",type:"email",required:true,autocomplete:"username"}),pw=h("input",{id:"pw",type:"password",required:true,autocomplete:"current-password"}),btn=h("button",{type:"submit"},"دخول");
  return[h("div",{class:"box",style:"max-width:380px;margin:30px auto;width:100%"},h("h2",{},"تسجيل الدخول"),
   h("form",{style:"display:flex;flex-direction:column;gap:10px;margin-top:10px",onsubmit:async e=>{e.preventDefault();btn.disabled=true;msg.textContent="";
     const{error}=await sb.auth.signInWithPassword({email:em.value.trim(),password:pw.value});btn.disabled=false;if(error)msg.textContent="البريد أو كلمة السر غير صحيحة."}},
    h("label",{},"البريد الإلكتروني",em),h("label",{},"كلمة السر",pw),msg,btn))]}
function backup(){
  const file=h("input",{id:"restore",type:"file",accept:".json",disabled:!canEdit(),onchange:async e=>{const f=e.target.files[0];if(!f)return;
    try{const d=JSON.parse(await f.text());let c=0;for(const n of NAMES)for(const r of d[n]||[])if(r&&/^[\w-]+$/.test(String(r.id))){put(n,r);c++}
      restoreMsg=c?`تمت استعادة ${c} سجل.`:"الملف لا يحتوي على سجلات."}catch{restoreMsg="الملف غير صالح. اختر ملف النسخة الاحتياطية بصيغة json."}render()}});
  return[h("h2",{},"إكسل والنسخ الاحتياطي"),h("div",{class:"box"},h("h3",{},"تنزيل نسخة من كل البيانات"),h("p",{class:"mut"},"نزّل نسخة كل أسبوع واحتفظ بها على جهاز المركز."),
     dl?h("button",{onclick:()=>exportFile(`backup-${today()}.json`,JSON.stringify(Object.fromEntries(NAMES.map(n=>[n,all(n)]))))},"تنزيل النسخة"):h("p",{},"التنزيل غير متاح في هذا العرض.")),
    h("div",{class:"box"},h("h3",{},"استعادة من نسخة"),h("p",{class:"mut"},"السجلات الموجودة في الملف تُضاف أو تحل محل السجلات التي لها نفس الرقم."),file,h("p",{},restoreMsg)),...(typeof excelCards==="function"?excelCards():[])];
}
const VIEWS=[["dashboard","الملخص"],["today","جلسات اليوم"],["treasury","الخزينة"],["reports","التقارير"],["search","بحث شامل"],["kids","الأطفال"],["kidprices","أسعار الأطفال"],["receipts","التحصيل"],["sessions","الجلسات"],["expenses","المصروفات"],["staff","الأخصائيين"],["staffprices","أسعار الأخصائيين"],["ledger","دفعات الأخصائيين"],["sadv","سلف الأخصائيين"],["emps","الموظفين"],["epay","رواتب الموظفين"],["eadv","سلف الموظفين"],["xfer","تحويلات الخزائن"],["tre","إدارة الخزائن"],["backup","إكسل والنسخ الاحتياطي"],["users","المستخدمون"],["guide","دليل الاستخدام"]];
const EXTRA={};
const myViews=()=>role==="viewer"?[]:ROLE_VIEWS[role]?VIEWS.filter(x=>ROLE_VIEWS[role].includes(x[0])):role==="management"?VIEWS.filter(x=>!["backup","users"].includes(x[0])):VIEWS;
const view=()=>{const v=location.hash.slice(1),a=myViews();return a.some(x=>x[0]===v)?v:(a[0]?.[0]||"none")};
let sureDemo=false;
function render(){
  if(state==="login"||state==="setup"||(state==="loading"&&!session)){$("#out").hidden=true;$("#who").textContent="";$("#nav").replaceChildren();
    $("#main").replaceChildren(...(state==="setup"?[h("div",{class:"note bad"},"لم يتم ضبط ملف config.js. اتبع خطوات الإعداد في دليل التركيب.")]:state==="login"?loginView():[h("div",{class:"box empty"},"جارٍ التحميل…")]));return}
  $("#out").hidden=false;
  const v=view(),a=document.activeElement?.id,pos=document.activeElement?.selectionStart;
  $("#who").textContent=ROLE_NAME[role]?"· المستخدم: "+ROLE_NAME[role]:"";
  $("#nav").replaceChildren(...myViews().map(([k,t])=>h("a",{href:"#"+k,"aria-current":k===v?"page":null},t)));
  const demo=NAMES.flatMap(n=>all(n).filter(r=>r.demo).map(r=>[n,r]));
  const notes=[saveErr&&h("div",{class:"note bad",role:"alert"},saveErr),
    role==="viewer"&&h("div",{class:"note bad"},"ليس لديك صلاحية لفتح بيانات المركز. اطلب من المحاسب تحديد صلاحيتك."),
    demo.length&&canEdit()&&h("div",{class:"note"},"البرنامج فيه بيانات تجريبية وأسعار تجريبية للتوضيح. غيّر الأسعار لأسعارك.",h("button",{class:"sm",onclick:()=>{if(!sureDemo){sureDemo=true;render();return}sureDemo=false;demo.forEach(([n,r])=>remove(n,r))}},sureDemo?"اضغط للتأكيد":"امسح البيانات التجريبية"))];
  const body=v==="none"?[]:v==="users"?usersView():v==="dashboard"?dashboard():v==="backup"?backup():EXTRA[v]?EXTRA[v]():listView(v);
  $("#main").replaceChildren(...[...notes,...body].filter(Boolean));
  if(a&&!$("#dlg").open){const e=document.getElementById(a);if(e){e.focus();try{e.setSelectionRange(pos,pos)}catch{}}}
}
let pendingQ="";
addEventListener("hashchange",()=>{query=pendingQ;pendingQ="";render()});

/* ---------- first-run sample data (marked, removable) ---------- */
function seed(){
  const m=today().slice(0,7),d=n=>`${m}-${pad(n)}`,sp=(n,id,r)=>put(n,{...r,id,demo:true});
  [["k1","مشعل","مدثر","01000000001",1],["k2","نوف","جلال","01000000002",2],["k3","نون","جلال","01000000003",5]].forEach(([i,n,g,p,dd])=>sp("kids",i,{name:n,guardian:g,phone:p,date:d(dd),state:"نشط"}));
  [["k1",150],["k2",180],["k3",100]].forEach(([k,p],i)=>sp("kidprices","kp"+i,{date:d(1),kid:k,price:p}));
  sp("staff","s1",{name:"العشري",level:"A"});sp("staff","s2",{name:"الشافعي",level:"B"});
  [["A",70],["B",55],["C",40]].forEach(([l,a],i)=>sp("staffprices","sp"+i,{date:d(1),level:l,amount:a}));
  [["k1",100,"نقدي"],["k2",150,"فودافون كاش"],["k3",180,"إنستاباي"]].forEach(([k,a,me],i)=>sp("receipts","r"+i,{date:d(14),kid:k,amount:a,method:me}));
  [[3,"k1","s1"],[6,"k1","s1"],[2,"k2","s2"],[7,"k2","s1"],[9,"k3","s2"]].forEach(([dd,k,s],i)=>sp("sessions","ss"+i,{date:d(dd),kid:k,staff:s,att:"حضر"}));
  sp("ledger","l1",{date:d(1),staff:"s1",amount:31,type:"خصم"});sp("ledger","l2",{date:d(1),staff:"s2",amount:11,type:"خصم"});
  put("config",{id:"meta",seeded:true});
}
async function start(){
  started=true;state="loading";render();
  try{
    const{data:p,error}=await sb.from("profiles").select("role,email").eq("user_id",session.user.id).maybeSingle();if(error)throw error;
    profile=p||{role:"none"};role=ROLES_OK.includes(profile.role)?profile.role:"viewer";
    if(role!=="viewer"){await loadAll();subscribe()}
    state="ready";
    if(role==="accountant"&&!all("tre").length)[["t-main","الخزينة الأولى"],["t-sub1","الخزينة الثانية"]].forEach(([id,name])=>put("tre",{id,name,opening:0}));
    if(role==="accountant"&&!byId("config","meta")&&!NAMES.some(x=>x!=="config"&&x!=="tre"&&all(x).length))seed();
  }catch(e){state="ready";role="viewer";saveErr="تعذّر الاتصال بقاعدة البيانات. تأكد من الإنترنت وأعد فتح التطبيق."}
  render();
}
function reset(){started=false;session=null;profile=null;profs=null;role="loading";NAMES.forEach(n=>raw[n]=new Map());ver++;try{sb.removeAllChannels()}catch{}state="login";render()}
async function boot(){
  const c=window.CFG;
  if(!c||!c.url||!c.key||/YOUR-/.test(c.url+c.key)||!window.supabase){state="setup";render();return}
  sb=window.supabase.createClient(c.url,c.key,{auth:{persistSession:true,autoRefreshToken:true}});
  $("#out").onclick=async()=>{await sb.auth.signOut()};
  sb.auth.onAuthStateChange((ev,s)=>{session=s;if(ev==="SIGNED_OUT")reset();else if(s&&!started&&(ev==="SIGNED_IN"||ev==="INITIAL_SESSION"))start()});
  const{data}=await sb.auth.getSession();session=data.session;
  if(!session){state="login";render()}else if(!started)start();
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&started&&role!=="viewer")loadAll().then(render).catch(()=>{})});
}
render();boot();
if("serviceWorker" in navigator)addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));
