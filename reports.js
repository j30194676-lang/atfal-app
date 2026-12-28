"use strict";
/* ---------- today's sessions, treasury, reports hub, global search ---------- */
const addDays=(iso,n)=>{const[y,m,d]=iso.split("-").map(Number);return new Date(Date.UTC(y,m-1,d+n)).toISOString().slice(0,10)};
const weekStart=iso=>{const[y,m,d]=iso.split("-").map(Number),dow=new Date(Date.UTC(y,m-1,d)).getUTCDay();return addDays(iso,-((dow+1)%7))}; /* الأسبوع من السبت إلى الجمعة */
const mins=s=>num(s.mins)||60;
const hrs=m=>{const x=Math.round(m/6)/10;return x.toLocaleString("en-US")+" ساعة"};
const sumMins=ss=>sum(ss.filter(s=>s.att==="حضر"),mins);
const nz=t=>String(t??"").toLowerCase().replace(/[\u064B-\u0652\u0640]/g,"").replace(/[أإآ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي");
let tday=today(),rep="day",rDay=today(),rWeek=today(),rStaff="",rCat="",rTre="",rq="",sq="",sType="",sFrom="",sTo="";

/* ----- treasury engine ----- */
const trOf=r=>r.tr||mainTre();
function treMoves(){
  const m=[],P=(date,t,type,desc,inn,out,ref)=>m.push({date,t,type,desc,inn,out,ref});
  all("receipts").forEach(r=>P(r.date,trOf(r),"تحصيل","طفل: "+kidName(r.kid),num(r.amount),0));
  all("expenses").forEach(r=>P(r.date,trOf(r),"مصروف",[r.cat,r.desc].filter(Boolean).join(" - "),0,num(r.amount)));
  all("ledger").filter(r=>r.type==="دفعة").forEach(r=>P(r.date,trOf(r),"دفعة أخصائي","أخصائي: "+staffName(r.staff),0,num(r.amount)));
  all("sadv").forEach(r=>P(r.date,trOf(r),"سلفة أخصائي","أخصائي: "+staffName(r.staff),0,num(r.amount)));
  all("eadv").forEach(r=>P(r.date,trOf(r),"سلفة موظف","موظف: "+empName(r.emp),0,num(r.amount)));
  all("epay").forEach(r=>P(r.date,trOf(r),"راتب موظف","موظف: "+empName(r.emp)+(r.forMonth?" ("+r.forMonth+")":""),0,epayNet(r)));
  all("xfer").forEach(r=>{P(r.date,r.from,"تحويل صادر","إلى: "+(byId("tre",r.to)?.name||"—"),0,num(r.amount),"x");P(r.date,r.to,"تحويل وارد","من: "+(byId("tre",r.from)?.name||"—"),num(r.amount),0,"x")});
  return m}
const treMovesOf=id=>treMoves().filter(x=>x.t===id);
const treBalance=id=>num(byId("tre",id)?.opening)+sum(treMovesOf(id),x=>x.inn-x.out);
function treasuryView(){
  const ts=all("tre").sort((a,b)=>a.id==="t-main"?-1:b.id==="t-main"?1:byName(a,b)),mv=treMoves();
  if(!rTre||(rTre!=="all"&&!byId("tre",rTre)))rTre="all";
  const nums=ts.map(t=>{const own=mv.filter(x=>x.t===t.id),before=num(t.opening)+sum(own.filter(x=>x.date<from),x=>x.inn-x.out),inP=own.filter(x=>x.date>=from&&x.date<=to),
    inn=sum(inP.filter(x=>!x.ref),x=>x.inn),out=sum(inP.filter(x=>!x.ref),x=>x.out),xin=sum(inP.filter(x=>x.ref),x=>x.inn),xout=sum(inP.filter(x=>x.ref),x=>x.out);
    return[before,inn,out,xin,xout,before+inn-out+xin-xout,treBalance(t.id)]});
  const rows=ts.map((t,i)=>[t.name,...nums[i].map(money)]),foot=["الإجمالي",...[0,1,2,3,4,5,6].map(i=>money(sum(nums,n=>n[i])))];
  const list=mv.filter(x=>x.date>=from&&x.date<=to&&(rTre==="all"||x.t===rTre)).sort((a,b)=>a.date.localeCompare(b.date));
  let run=rTre==="all"?null:num(byId("tre",rTre)?.opening)+sum(mv.filter(x=>x.t===rTre&&x.date<from),x=>x.inn-x.out);
  const moves=list.map(x=>{if(run!=null)run+=x.inn-x.out;return[fdate(x.date),x.type,rTre==="all"?(byId("tre",x.t)?.name||"—"):"",x.desc,x.inn?money(x.inn):"",x.out?money(x.out):"",run!=null?money(run):""]});
  const heads=["التاريخ","النوع",...(rTre==="all"?["الخزينة"]:[""]),"البيان","داخل","خارج",...(rTre==="all"?[""]:["الرصيد"])];
  const cut=a=>rTre==="all"?a.filter((_,i)=>i!==6):a.filter((_,i)=>i!==2);
  return[h("div",{class:"bar"},h("h2",{},"الخزينة"),h("span",{class:"mut"},"من"),pick("from","date",from,"من تاريخ",v=>from=v),h("span",{class:"mut"},"إلى"),pick("to","date",to,"إلى تاريخ",v=>to=v),h("span",{class:"sp"}),
      can("xfer","add")&&h("button",{onclick:()=>edit("xfer")},"تحويل بين الخزائن"),h("button",{class:"ghost",onclick:()=>{location.hash="tre"}},"إدارة الخزائن")),
    ts.length?tbl(["الخزينة","رصيد أول الفترة","داخل","خارج","تحويل وارد","تحويل صادر","رصيد آخر الفترة","الرصيد الحالي"],rows,foot):h("div",{class:"box empty"},"لا توجد خزائن بعد."),
    h("div",{class:"bar"},h("h3",{},"حركة الخزينة"),h("select",{id:"tre-sel","aria-label":"الخزينة",onchange:e=>{rTre=e.target.value;render()}},h("option",{value:"all",selected:rTre==="all"},"كل الخزائن"),ts.map(t=>h("option",{value:t.id,selected:t.id===rTre},t.name)))),
    moves.length?tbl(cut(heads),moves.map(cut)):h("div",{class:"box empty"},"لا حركات في هذه الفترة."),
    h("p",{class:"mut"},"التحصيل والمصروفات والدفعات والسلف والرواتب تُسجَّل على خزينة من نموذج التسجيل. المكافآت والخصومات لا تحرّك الخزينة.")]}
EXTRA.treasury=treasuryView;

/* ----- today's sessions ----- */
function todayView(){
  const cols=colsFor("sessions"),ss=all("sessions").filter(s=>s.date===tday).sort((a,b)=>staffName(a.staff).localeCompare(staffName(b.staff),"ar")||kidName(a.kid).localeCompare(kidName(b.kid),"ar")),
    ed=can("sessions","edit"),att=ss.filter(s=>s.att==="حضر"),by=new Map();
  ss.forEach(s=>{if(!by.has(s.staff))by.set(s.staff,[]);by.get(s.staff).push(s)});
  const stf=[...by.entries()].map(([id,a])=>[staffName(id),a.filter(x=>x.att==="حضر").length,hrs(sumMins(a)),...(seesAll()?[money(sum(a,x=>V(sDue(x))))]:[])]);
  return[h("div",{class:"bar"},h("h2",{},"جلسات اليوم"),pick("pick-day","date",tday,"التاريخ",v=>tday=v),h("button",{class:"ghost sm",onclick:()=>{tday=today();render()}},"اليوم"),h("span",{class:"sp"}),
     can("sessions","add")&&h("button",{disabled:!canAdd("sessions"),onclick:()=>edit("sessions",null,{date:tday})},"إضافة جلسة")),
   seesAll()&&warnMissing(),
   h("div",{class:"stats"},stat("عدد الجلسات",ss.length),stat("حضر",att.length),stat("غياب محسوب",ss.filter(s=>s.att==="غياب محسوب").length),stat("ملغي",ss.filter(s=>s.att==="ملغي").length),stat("ساعات العمل",hrs(sumMins(ss))),
     ...(seesAll()?[stat("مستحق على الأطفال",money(sum(ss,s=>V(sPrice(s))))),stat("مستحق الأخصائيين",money(sum(ss,s=>V(sDue(s)))))]:[])),
   ss.length?tbl([...cols.map(c=>c[0]),...(ed?[""]:[])],ss.map(r=>[...cols.map(([,g])=>g(r)),...(ed?[h("button",{class:"ghost sm",disabled:!canAdd("sessions"),onclick:()=>edit("sessions",r)},"تعديل")]:[])])):h("div",{class:"box empty"},state==="loading"?"جارٍ التحميل…":"لا توجد جلسات في هذا اليوم. اضغط «إضافة جلسة»."),
   stf.length?h("section",{},h("h3",{},"حسب الأخصائي"),tbl(["الأخصائي","جلسات منفذة","ساعات العمل",...(seesAll()?["مستحقه"]:[])],stf)):null]}
EXTRA.today=todayView;

/* ----- reports hub ----- */
const REPORTS=[["day","تقرير يومي"],["week","تقرير أسبوعي"],["month","تقرير شهري"],["period","تقرير فترة (من - إلى)"],["staff","تقرير أخصائي (الساعات والمستحق)"],["staffall","ساعات كل الأخصائيين"],["kid","تقرير طفل (المدفوع والمتبقي)"],["kidall","تقرير كل الأطفال"],["expenses","تقرير المصروفات"],["receipts","تقرير التحصيل"],["emps","تقرير الموظفين والسلف"],["annual","التقرير السنوي"]];
const rangeCtl=(extra)=>h("div",{class:"bar"},h("span",{class:"mut"},"من"),pick("from","date",from,"من تاريخ",v=>from=v),h("span",{class:"mut"},"إلى"),pick("to","date",to,"إلى تاريخ",v=>to=v),
  [["اليوم",()=>[today(),today()]],["هذا الأسبوع",()=>[weekStart(today()),addDays(weekStart(today()),6)]],["هذا الشهر",()=>{const m=today().slice(0,7);return[m+"-01",lastDay(m)]}],
   ["الشهر الماضي",()=>{const[y,m]=today().slice(0,7).split("-").map(Number),p=m===1?`${y-1}-12`:`${y}-${pad(m-1)}`;return[p+"-01",lastDay(p)]}],["هذه السنة",()=>{const y=today().slice(0,4);return[y+"-01-01",y+"-12-31"]}]]
    .map(([t,f])=>h("button",{class:"ghost sm",onclick:()=>{[from,to]=f();render()}},t)),extra);
const sel=(id,label,opts,val,set)=>h("select",{id,"aria-label":label,onchange:e=>{set(e.target.value);render()}},opts.map(([v,t])=>h("option",{value:v,selected:v===val},t)));
const inRg=r=>inR(r.date,from,to);
function repStaff(){
  const list=all("staff").sort(byName);if(!rStaff||!byId("staff",rStaff))rStaff=list[0]?.id||"";
  const head=[h("div",{class:"bar"},sel("rep-staff","الأخصائي",list.map(p=>[p.id,p.name+" ("+p.level+")"]),rStaff,v=>rStaff=v)),rangeCtl()];
  if(!rStaff)return[...head,h("div",{class:"box empty"},"سجّل أخصائياً أولاً.")];
  const ss=of("sessions","staff",rStaff).filter(inRg).sort((a,b)=>a.date.localeCompare(b.date)),at=ss.filter(s=>s.att==="حضر"),lg=of("ledger","staff",rStaff).filter(inRg),ad=of("sadv","staff",rStaff).filter(inRg),a=staffAgg(rStaff);
  const days=new Map();at.forEach(s=>{const d=days.get(s.date)||{n:0,m:0};d.n++;d.m+=mins(s);days.set(s.date,d)});
  const t=x=>sum(lg.filter(r=>r.type===x),r=>r.amount);
  return[...head,h("div",{class:"stats"},stat("جلسات منفذة",at.length),stat("ساعات العمل",hrs(sumMins(ss))),stat("غياب محسوب",ss.filter(s=>s.att==="غياب محسوب").length),stat("مستحقه من الجلسات",money(sum(ss,s=>V(sDue(s))))),
      stat("مكافآت - خصومات",money(t("مكافأة")-t("خصم"))),stat("دفعات في الفترة",money(t("دفعة"))),stat("سلف في الفترة",money(sum(ad,r=>r.amount))),stat("المتبقي له (كل الفترات)",money(a.rem),a.rem>0?"warn":"good")),
    h("div",{class:"cols"},
     h("section",{},h("h3",{},"الساعات حسب اليوم"),days.size?tbl(["التاريخ","جلسات","ساعات"],[...days.entries()].map(([d,v])=>[fdate(d),v.n,hrs(v.m)]),["الإجمالي",at.length,hrs(sumMins(ss))]):h("div",{class:"box empty"},"لا جلسات منفذة في الفترة.")),
     h("section",{},h("h3",{},"الدفعات والسلف والمكافآت"),lg.length||ad.length?tbl(["التاريخ","النوع","المبلغ"],[...lg.map(r=>[r.date,r.type,money(r.amount)]),...ad.map(r=>[r.date,"سلفة",money(r.amount)])].sort((x,y)=>x[0].localeCompare(y[0])).map(r=>[fdate(r[0]),r[1],r[2]])):h("div",{class:"box empty"},"لا حركات في الفترة."))),
    h("section",{},h("h3",{},"جلسات الفترة"),ss.length?tbl(["التاريخ","الطفل","الحضور","المدة","مستحقه"],ss.map(s=>[fdate(s.date),kidName(s.kid),s.att,mins(s)+" د",sDue(s)==null?X("لا يوجد سعر","bad"):money(sDue(s))])):h("div",{class:"box empty"},"لا جلسات."))]}
function repStaffAll(){
  const rows=all("staff").sort(byName).map(p=>{const ss=of("sessions","staff",p.id).filter(inRg),lg=of("ledger","staff",p.id).filter(inRg),
    paid=sum(lg.filter(x=>x.type==="دفعة"),x=>x.amount)+sum(of("sadv","staff",p.id).filter(inRg),x=>x.amount),bn=sum(lg.filter(x=>x.type==="مكافأة"),x=>x.amount)-sum(lg.filter(x=>x.type==="خصم"),x=>x.amount);
    return{n:p.name,l:p.level,c:ss.filter(s=>s.att==="حضر").length,m:sumMins(ss),d:sum(ss,s=>V(sDue(s))),bn,paid,rem:staffAgg(p.id).rem}});
  return[h("div",{class:"bar"},h("h2",{},"ساعات كل الأخصائيين")),rangeCtl(),
   rows.length?tbl(["الأخصائي","المستوى","جلسات منفذة","ساعات العمل","مستحقه","مكافآت - خصومات","مدفوع له (دفعات + سلف)","المتبقي له"],rows.map(r=>[r.n,r.l,r.c,hrs(r.m),money(r.d),money(r.bn),money(r.paid),money(r.rem)]),["الإجمالي","",sum(rows,r=>r.c),hrs(sum(rows,r=>r.m)),money(sum(rows,r=>r.d)),money(sum(rows,r=>r.bn)),money(sum(rows,r=>r.paid)),money(sum(rows,r=>r.rem))]):h("div",{class:"box empty"},"سجّل الأخصائيين أولاً.")]}
function repKidAll(){
  const q=nz(rq),rows=all("kids").sort(byName).filter(k=>!q||nz(k.name+" "+(k.guardian||"")).includes(q)).map(k=>{const ss=of("sessions","kid",k.id).filter(inRg),a=kidAgg(k.id);
    return[k.name,ss.filter(s=>s.att==="حضر").length,ss.filter(s=>s.att==="غياب محسوب").length,money(sum(ss,s=>V(sPrice(s)))),money(sum(of("receipts","kid",k.id).filter(inRg),r=>r.amount)),money(a.due),money(a.paid),a.rem>0?X(money(a.rem),"bad"):money(a.rem)]});
  return[h("div",{class:"bar"},h("h2",{},"تقرير كل الأطفال"),h("input",{id:"rq",type:"search",placeholder:"بحث باسم الطفل أو ولي الأمر",value:rq,oninput:e=>{rq=e.target.value;render()}})),rangeCtl(),
   rows.length?tbl(["الطفل","جلسات منفذة (الفترة)","غياب محسوب","المستحق (الفترة)","المدفوع (الفترة)","إجمالي المستحق","إجمالي المدفوع","المتبقي"],rows):h("div",{class:"box empty"},"لا توجد نتائج.")]}
function repExpenses(){
  const cats=[...new Set([...CATS,...all("expenses").map(r=>r.cat)])],cur=rCat||"";
  const ex=all("expenses").filter(r=>inRg(r)&&(!cur||r.cat===cur)).sort((a,b)=>a.date.localeCompare(b.date));
  return[h("div",{class:"bar"},h("h2",{},"تقرير المصروفات"),sel("rep-cat","البند",[["","كل البنود"],...cats.map(c=>[c,c])],cur,v=>rCat=v)),rangeCtl(),
   h("div",{class:"cols"},h("section",{},h("h3",{},"حسب البند"),tbl(["البند","ج.م"],cats.map(c=>[c,money(sum(ex.filter(r=>r.cat===c),r=>r.amount))]),["الإجمالي",money(sum(ex,r=>r.amount))])),
    h("section",{},h("h3",{},"حسب طريقة الدفع"),tbl(["الطريقة","ج.م"],METHODS.map(m=>[m,money(sum(ex.filter(r=>r.method===m),r=>r.amount))])))),
   ex.length?tbl(["التاريخ","البند","البيان","المبلغ","الطريقة","الخزينة","ملاحظات"],ex.map(r=>[fdate(r.date),r.cat,r.desc,money(r.amount),r.method,treName(r),r.notes||""])):h("div",{class:"box empty"},"لا مصروفات في الفترة.")]}
function repReceipts(){
  const rc=all("receipts").filter(inRg).sort((a,b)=>a.date.localeCompare(b.date)),kids=new Map();rc.forEach(r=>kids.set(r.kid,(kids.get(r.kid)||0)+num(r.amount)));
  return[h("div",{class:"bar"},h("h2",{},"تقرير التحصيل")),rangeCtl(),
   h("div",{class:"cols"},h("section",{},h("h3",{},"حسب طريقة الدفع"),tbl(["الطريقة","ج.م"],METHODS.map(m=>[m,money(sum(rc.filter(r=>r.method===m),r=>r.amount))]),["الإجمالي",money(sum(rc,r=>r.amount))])),
    h("section",{},h("h3",{},"حسب الطفل"),kids.size?tbl(["الطفل","ج.م"],[...kids.entries()].sort((a,b)=>b[1]-a[1]).map(([k,v])=>[kidName(k),money(v)])):h("div",{class:"box empty"},"لا تحصيل."))),
   rc.length?tbl(["التاريخ","الطفل","المبلغ","الطريقة","الخزينة","ملاحظات"],rc.map(r=>[fdate(r.date),kidName(r.kid),money(r.amount),r.method,treName(r),r.notes||""])):null]}
function repEmps(){
  const rows=all("emps").sort(byName).map(e=>{const p=of("epay","emp",e.id).filter(inRg),ad=of("eadv","emp",e.id).filter(inRg),a=empAgg(e.id);return[e.name,e.job||"",money(sum(p,epayNet)),money(sum(ad,r=>r.amount)),money(sum(p,r=>r.advDeduct)),money(a.rem)]});
  return[h("div",{class:"bar"},h("h2",{},"تقرير الموظفين والسلف")),rangeCtl(),rows.length?tbl(["الموظف","الوظيفة","رواتب مصروفة (الفترة)","سلف (الفترة)","سلف مخصومة (الفترة)","متبقي السلف (الكل)"],rows):h("div",{class:"box empty"},"لا موظفين مسجلين.")]}
const REP={
 day:()=>[h("div",{class:"bar"},h("h2",{},"تقرير يومي"),pick("rep-day","date",rDay,"اليوم",v=>rDay=v)),...summaryBody(rDay,rDay)],
 week:()=>{const a=weekStart(rWeek),b=addDays(a,6);return[h("div",{class:"bar"},h("h2",{},"تقرير أسبوعي"),pick("rep-week","date",rWeek,"أي يوم في الأسبوع",v=>rWeek=v),h("span",{class:"mut"},`الأسبوع من السبت ${fdate(a)} إلى الجمعة ${fdate(b)}`)),...summaryBody(a,b)]},
 month:()=>[h("div",{class:"bar"},h("h2",{},"تقرير شهري"),pick("rep-month","month",month,"الشهر",v=>month=v)),...summaryBody(month+"-01",lastDay(month))],
 period:()=>[h("div",{class:"bar"},h("h2",{},"تقرير فترة")),rangeCtl(),...summaryBody(from,to)],
 staff:repStaff,staffall:repStaffAll,kid:()=>statement(),kidall:repKidAll,expenses:repExpenses,receipts:repReceipts,emps:repEmps,annual:()=>reports()};
EXTRA.reports=()=>[h("h2",{},"التقارير"),h("div",{class:"bar"},REPORTS.map(([k,t])=>h("button",{class:k===rep?"":"ghost",onclick:()=>{rep=k;render()}},t))),warnMissing(),...REP[rep]()];

/* ----- global search ----- */
function searchView(){
  const kinds=Object.keys(ENT).filter(n=>raw[n]&&raw[n].size),holder=h("div",{});
  const run=()=>{
    const toks=nz(sq).split(/\s+/).filter(Boolean),out=[];
    for(const n of kinds){if(sType&&sType!==n)continue;const E=ENT[n],cols=colsFor(n);
      for(const r of all(n)){
        if((sFrom||sTo)&&!(r.date&&(!sFrom||r.date>=sFrom)&&(!sTo||r.date<=sTo)))continue;
        const vals=cols.map(([,g])=>String(txt(g(r))??"")),text=nz(vals.join(" "));
        if(toks.every(t=>text.includes(t)))out.push({n,r,date:r.date||"",desc:vals.filter(Boolean).slice(0,6).join(" · "),amt:r.amount??r.price??r.salary??""})}}
    out.sort((a,b)=>b.date.localeCompare(a.date));
    const shown=out.slice(0,300);
    holder.replaceChildren(h("p",{class:"mut"},`${out.length} نتيجة${out.length>300?" (تم عرض أول 300، ضيّق البحث)":""}`),
      shown.length?tbl(["القائمة","التاريخ","التفاصيل","المبلغ",""],shown.map(x=>[ENT[x.n].title,fdate(x.date),x.desc,x.amt===""?"":money(x.amt),h("button",{class:"ghost sm",onclick:()=>{pendingQ=sq;location.hash=x.n;if(!sq)render()}},"فتح القائمة")])):h("div",{class:"box empty"},"لا توجد نتائج."))};
  const box=h("input",{id:"gsearch",type:"search",placeholder:"اكتب اسم طفل أو أخصائي أو موظف أو بيان أو أي كلمة",value:sq,style:"flex:1;min-width:220px",oninput:e=>{sq=e.target.value;run()}});
  run();
  return[h("h2",{},"بحث شامل"),h("div",{class:"bar"},box,h("select",{id:"gtype","aria-label":"القائمة",onchange:e=>{sType=e.target.value;run()}},h("option",{value:""},"كل القوائم"),kinds.map(n=>h("option",{value:n,selected:n===sType},ENT[n].title))),
    h("span",{class:"mut"},"من"),h("input",{id:"gfrom",type:"date",value:sFrom,onchange:e=>{sFrom=e.target.value;run()}}),h("span",{class:"mut"},"إلى"),h("input",{id:"gto",type:"date",value:sTo,onchange:e=>{sTo=e.target.value;run()}}),
    h("button",{class:"ghost sm",onclick:()=>{sq="";sType="";sFrom="";sTo="";render()}},"مسح")),holder]}
EXTRA.search=searchView;
