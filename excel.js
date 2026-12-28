"use strict";
/* ---------- Excel export / import (uses SheetJS, loaded before this file) ---------- */
const isoFromSerial=n=>new Date(Math.round((n-25569)*864e5)).toISOString().slice(0,10);
const serialFromIso=s=>{const[y,m,d]=s.split("-").map(Number);return Date.UTC(y,m-1,d)/864e5+25569};
const norm=s=>String(s??"").replace(/\s+/g," ").trim();
const isEmptyVal=v=>v==null||(typeof v==="string"&&!v.trim());
function toIso(v){
  if(typeof v==="number")return v>20000&&v<80000?isoFromSerial(v):null;
  const s=String(v).trim();let m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/),y,mo,d;
  if(m){y=+m[1];mo=+m[2];d=+m[3]}else{m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);if(!m)return null;y=+m[3];mo=+m[2];d=+m[1]}
  if(mo<1||mo>12||d<1||d>31)return null;return `${y}-${pad(mo)}-${pad(d)}`}
/* column = [header, field, kind, options]. kinds: t text, phone, n number, d date, m month, e enum, ref (name of kid/staff/employee) */
const MET=["طريقة الدفع","method","e",{list:METHODS,def:"نقدي"}],NOT=["ملاحظات","notes"],TRC=["الخزينة","tr","ref",{to:"tre",def:"t-main"}];
const XL=[
 {n:"tre",sheet:"الخزائن",key:["name"],req:["name"],cols:[["اسم الخزينة","name"],["رصيد أول المدة","opening","n"],NOT],calc:[["الرصيد الحالي",r=>treBalance(r.id)]]},
 {n:"kids",sheet:"الأطفال",key:["name"],req:["name"],cols:[["اسم الطفل","name"],["ولي الأمر","guardian"],["الموبايل","phone","phone"],["تاريخ التسجيل","date","d",{def:""}],["الحالة","state","e",{list:["نشط","متوقف"],def:"نشط"}],NOT],
  calc:[["سعر الجلسة الحالي",r=>kidPriceAt(r.id,today())??""],["جلسات منفذة",r=>kidAgg(r.id).att],["إجمالي المستحق",r=>kidAgg(r.id).due],["المدفوع",r=>kidAgg(r.id).paid],["المتبقي",r=>kidAgg(r.id).rem]]},
 {n:"staff",sheet:"الأخصائيين",key:["name"],req:["name","level"],cols:[["اسم الأخصائي","name"],["المستوى","level","e",{list:LEVELS}],NOT],
  calc:[["سعر الجلسة الحالي",r=>rateAt(r.level,today())??""],["جلسات منفذة",r=>staffAgg(r.id).att],["إجمالي المستحق",r=>staffAgg(r.id).due],["الدفعات",r=>staffAgg(r.id).pay],["السلف",r=>staffAgg(r.id).adv],["المتبقي له",r=>staffAgg(r.id).rem]]},
 {n:"emps",sheet:"الموظفين",key:["name"],req:["name"],cols:[["اسم الموظف","name"],["الوظيفة","job"],["الراتب الشهري","salary","n"],["تاريخ التعيين","date","d",{def:""}],["الحالة","state","e",{list:["نشط","متوقف"],def:"نشط"}],NOT],
  calc:[["إجمالي المصروف له",r=>empAgg(r.id).paid],["السلف المأخوذة",r=>empAgg(r.id).taken],["سلف مخصومة",r=>empAgg(r.id).ded],["متبقي السلف",r=>empAgg(r.id).rem]]},
 {n:"kidprices",sheet:"أسعار الأطفال",key:["kid","date"],req:["date","kid","price"],pos:["price"],cols:[["ساري من تاريخ","date","d"],["اسم الطفل","kid","ref",{to:"kids"}],["سعر الجلسة","price","n"],NOT]},
 {n:"staffprices",sheet:"أسعار الأخصائيين",key:["level","date"],req:["date","level","amount"],pos:["amount"],cols:[["ساري من تاريخ","date","d"],["المستوى","level","e",{list:LEVELS}],["مبلغ الأخصائي عن الجلسة","amount","n",{alias:["مبلغ الجلسة"]}],NOT]},
 {n:"receipts",sheet:"التحصيل",req:["date","kid","amount"],pos:["amount"],cols:[["التاريخ","date","d"],["اسم الطفل","kid","ref",{to:"kids"}],["المبلغ","amount","n"],MET,TRC,NOT]},
 {n:"sessions",sheet:"الجلسات",req:["date","kid","staff"],cols:[["التاريخ","date","d"],["اسم الطفل","kid","ref",{to:"kids"}],["اسم الأخصائي","staff","ref",{to:"staff"}],["الحضور","att","e",{list:ATT,def:"حضر"}],["المدة بالدقائق","mins","n",{def:60,alias:["المدة"]}],NOT],
  calc:[["سعر الجلسة على الطفل",r=>sPrice(r)??""],["مستوى الأخصائي",r=>sLevel(r)],["مستحق الأخصائي عن الجلسة",r=>sDue(r)??""]]},
 {n:"expenses",sheet:"المصروفات",req:["date","cat","amount"],pos:["amount"],cols:[["التاريخ","date","d"],["البند","cat"],["البيان","desc"],["المبلغ","amount","n"],MET,TRC,NOT]},
 {n:"ledger",sheet:"دفعات الأخصائيين",req:["date","staff","amount"],pos:["amount"],cols:[["التاريخ","date","d"],["اسم الأخصائي","staff","ref",{to:"staff"}],["المبلغ","amount","n"],["النوع","type","e",{list:LTYPES,def:"دفعة"}],MET,TRC,NOT]},
 {n:"sadv",sheet:"سلف الأخصائيين",req:["date","staff","amount"],pos:["amount"],cols:[["التاريخ","date","d"],["اسم الأخصائي","staff","ref",{to:"staff"}],["مبلغ السلفة","amount","n"],MET,TRC,NOT]},
 {n:"epay",sheet:"رواتب الموظفين",req:["date","emp"],cols:[["تاريخ الصرف","date","d"],["اسم الموظف","emp","ref",{to:"emps"}],["عن شهر","forMonth","m"],["الراتب الأساسي","base","n"],["مكافآت","bonus","n"],["خصومات أخرى","deduct","n",{alias:["خصومات"]}],["سلف مخصومة","advDeduct","n"],MET,TRC,NOT],
  calc:[["صافي المصروف",r=>epayNet(r)]]},
 {n:"xfer",sheet:"تحويلات الخزائن",req:["date","from","to","amount"],pos:["amount"],cols:[["التاريخ","date","d"],["من خزينة","from","ref",{to:"tre"}],["إلى خزينة","to","ref",{to:"tre"}],["المبلغ","amount","n"],NOT]},
 {n:"eadv",sheet:"سلف الموظفين",req:["date","emp","amount"],pos:["amount"],cols:[["التاريخ","date","d"],["اسم الموظف","emp","ref",{to:"emps"}],["مبلغ السلفة","amount","n"],MET,TRC,NOT]},
];
const REFN={kids:"kids",staff:"staff",emps:"emps",tre:"tre"};
const headOf=(s,f)=>s.cols.find(c=>c[1]===f)?.[0]||f;

function downloadBlob(blob,filename){const a=h("a",{href:URL.createObjectURL(blob),download:filename});document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}
function expVal(c,r){const v=r[c[1]],k=c[2]||"t";
  if(k==="d")return v&&/^\d{4}-\d{2}-\d{2}$/.test(v)?serialFromIso(v):"";
  if(k==="n")return num(v);
  if(k==="ref")return byId(c[3].to,v||(c[3].to==="tre"?mainTre():""))?.name??"";
  return v??""}
function exportExcel(blank){
  if(!window.XLSX){saveErr="مكتبة إكسل لم تُحمَّل. أعد فتح التطبيق.";render();return}
  const wb=XLSX.utils.book_new();
  for(const s of XL){
    const heads=[...s.cols.map(c=>c[0]),...(blank?[]:(s.calc||[]).map(c=>c[0]))];
    const recs=blank?[]:[...all(s.n)].sort((a,b)=>s.key?String(a.name||"").localeCompare(String(b.name||""),"ar"):String(a.date||"").localeCompare(String(b.date||"")));
    const rows=recs.map(r=>[...s.cols.map(c=>expVal(c,r)),...(s.calc||[]).map(c=>c[1](r))]);
    const ws=XLSX.utils.aoa_to_sheet([heads,...rows]);
    s.cols.forEach((c,i)=>{if(c[2]==="d")for(let r=1;r<=rows.length;r++){const a=XLSX.utils.encode_cell({r,c:i});if(ws[a]&&typeof ws[a].v==="number")ws[a].z="dd/mm/yyyy"}});
    ws["!cols"]=heads.map(x=>({wch:Math.max(14,x.length+4)}));
    XLSX.utils.book_append_sheet(wb,ws,s.sheet)}
  wb.Workbook={Views:XL.map(()=>({RTL:true}))};
  const out=XLSX.write(wb,{bookType:"xlsx",type:"array"});
  downloadBlob(new Blob([out],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),(blank?"template-":"accounts-")+today()+".xlsx")}

function conv(c,v,ctx){
  const kind=c[2]||"t",ex=c[3]||{};
  if(isEmptyVal(v)){if(ex.def!==undefined)return{v:typeof ex.def==="function"?ex.def():ex.def};return{v:kind==="n"?0:""}}
  switch(kind){
    case"phone":{let s=String(v).trim();if(typeof v==="number"&&/^1\d{9}$/.test(s))s="0"+s;return{v:s}}
    case"n":{const x=typeof v==="number"?v:Number(String(v).replace(/[,\s]/g,""));return isNaN(x)?{err:"رقم غير صالح"}:{v:x}}
    case"d":{const i=toIso(v);return i?{v:i}:{err:"تاريخ غير صالح"}}
    case"m":{if(typeof v==="number")return{v:isoFromSerial(v).slice(0,7)};const s=String(v).trim(),a=s.match(/^(\d{4})-(\d{1,2})$/),b=s.match(/^(\d{1,2})[\/\-](\d{4})$/);
      return{v:a?`${a[1]}-${pad(a[2])}`:b?`${b[2]}-${pad(b[1])}`:s}}
    case"e":{const s=String(v).trim();return ex.list.includes(s)?{v:s}:{err:`قيمة غير مسموحة «${s}»`}}
    case"ref":{const nm=String(v).trim(),id=ctx.idx[ex.to].get(nm);return id?{v:id}:{err:`«${nm}» غير مسجل`}}
    default:return{v:String(v).trim()}}}
const sigOf=(s,r)=>s.cols.map(c=>String(c[1]==="tr"?(r.tr||mainTre()):c[1]==="mins"?(r.mins||60):(r[c[1]]??""))).join("|");
const keyOf=(s,r)=>s.key.map(f=>r[f]).join("|");
function parseWorkbook(wb){
  const idx={};for(const k of Object.keys(REFN))idx[k]=new Map(all(k).map(r=>[String(r.name).trim(),r.id]));
  const ctx={idx},res=[],errs=[],skipped=[];
  for(const s of XL){
    const ws=wb.Sheets[s.sheet];if(!ws)continue;
    const rows=XLSX.utils.sheet_to_json(ws,{header:1,raw:true,defval:null,blankrows:false});
    if(!rows.length)continue;
    const hdr=rows[0].map(norm),col=s.cols.map(c=>{const names=[c[0],...(c[3]?.alias||[])].map(norm);return hdr.findIndex(x=>names.includes(x))});
    const miss=s.cols.filter((c,i)=>col[i]<0&&s.req.includes(c[1]));
    if(miss.length){errs.push(`ورقة «${s.sheet}»: ناقص العمود ${miss.map(c=>c[0]).join("، ")}. تم تخطي الورقة.`);continue}
    const op={s,rows:0,add:[],upd:[],same:0,bad:0},existing=all(s.n),master=!!s.key,ops=new Map(),ex=new Map(),sigC=new Map(),seen=new Map();
    if(master)existing.forEach(r=>ex.set(keyOf(s,r),r));else existing.forEach(r=>{const g=sigOf(s,r);sigC.set(g,(sigC.get(g)||0)+1)});
    rows.slice(1).forEach((row,ri)=>{
      if(col.every(ci=>ci<0||isEmptyVal(row[ci])))return;
      op.rows++;const line=ri+2,rec={},bad=[];
      s.cols.forEach((c,i)=>{const r=conv(c,col[i]<0?null:row[col[i]],ctx);if(r.err)bad.push(`${c[0]}: ${r.err}`);else rec[c[1]]=r.v});
      if(!bad.length){for(const f of s.req)if(rec[f]===""||rec[f]==null)bad.push(`${headOf(s,f)} فارغ`);for(const f of s.pos||[])if(!(rec[f]>0))bad.push(`${headOf(s,f)} لازم يكون أكبر من صفر`)}
      if(bad.length){op.bad++;if(errs.length<200)errs.push(`«${s.sheet}» سطر ${line}: ${bad.join("؛ ")}`);return}
      if(s.n==="ledger"&&rec.type!=="دفعة")rec.method="";
      if(s.n==="epay"&&!rec.base)rec.base=num(byId("emps",rec.emp)?.salary);
      if(master){
        const k=keyOf(s,rec);
        if(ops.has(k)){const o=ops.get(k);o.rec={...o.rec,...rec};return}
        const old=ex.get(k);
        if(old){if(s.cols.some(c=>String(old[c[1]]??"")!==String(rec[c[1]]??""))){ops.set(k,{rec:{...old,...rec},isNew:false})}else op.same++}
        else{const id=uid()+ops.size;ops.set(k,{rec:{...rec,id},isNew:true});if(REFN[s.n])idx[s.n].set(String(rec.name).trim(),id)}
      }else{
        const g=sigOf(s,rec),c=(seen.get(g)||0)+1;seen.set(g,c);
        if(c<=(sigC.get(g)||0)){op.same++;return}
        op.add.push({...rec,id:uid()+op.add.length})}
    });
    for(const o of ops.values())(o.isNew?op.add:op.upd).push(o.rec);
    res.push(op)}
  return{res,errs,total:res.reduce((t,o)=>t+o.add.length+o.upd.length,0)}}
function putMany(n,recs){
  recs.forEach(r=>raw[n].set(r.id,r));ver++;render();
  for(let i=0;i<recs.length;i+=500){const chunk=recs.slice(i,i+500).map(({id,...data})=>({coll:n,id,data}));enqueue(()=>sb.from("records").upsert(chunk))}}
let imp=null,impMsg="";
function excelCards(){
  const file=h("input",{id:"xl-file",type:"file",accept:".xlsx,.xls",disabled:!full(),onchange:async e=>{
    const f=e.target.files[0];if(!f)return;imp=null;impMsg="";
    try{if(!window.XLSX)throw new Error("lib");const wb=XLSX.read(await f.arrayBuffer(),{type:"array"});imp=parseWorkbook(wb);
      if(!imp.res.length&&!imp.errs.length)impMsg="لم أجد أي ورقة بأسماء القوائم المعروفة (الأطفال، الجلسات، التحصيل...). استخدم ملف التصدير أو القالب الفاضي."}
    catch{impMsg="تعذّرت قراءة الملف. اختر ملف إكسل بصيغة xlsx."}
    render()}});
  const preview=imp&&[
    imp.res.length?tbl(["القائمة","سطور في الملف","جديد","تحديث","متطابق أو مكرر","بها أخطاء"],imp.res.map(o=>[o.s.sheet,o.rows,o.add.length,o.upd.length,o.same,o.bad?X(o.bad,"bad"):0])):null,
    imp.errs.length?h("div",{class:"box"},h("h3",{class:"bad"},`ملاحظات وأخطاء (${imp.errs.length}${imp.errs.length>=200?"+":""})`),h("ul",{style:"margin:0;padding-inline-start:20px;max-height:220px;overflow:auto"},imp.errs.slice(0,60).map(t=>h("li",{},t))),imp.errs.length>60?h("p",{class:"mut"},"تم عرض أول 60 فقط."):null):null,
    h("div",{class:"bar"},h("button",{disabled:!imp.total||!canEdit(),onclick:()=>{const n=imp.total;for(const o of imp.res){const rs=[...o.add,...o.upd];if(rs.length)putMany(o.s.n,rs)}imp=null;impMsg=`تم استيراد ${n} سجل. السطور التي بها أخطاء لم تُستورد.`;document.getElementById("xl-file")&&(document.getElementById("xl-file").value="");render()}},imp.total?`تنفيذ الاستيراد (${imp.total} سجل)`:"لا يوجد ما يُستورد"),h("button",{class:"ghost",onclick:()=>{imp=null;render()}},"إلغاء"))];
  return[h("div",{class:"box"},h("h3",{},"تصدير إلى إكسل"),h("p",{class:"mut"},"ملف واحد فيه كل القوائم بأسماء الأطفال والأخصائيين والموظفين، مع أعمدة المستحق والمتبقي. نفس شكل ملف الإكسل الأصلي."),
    h("div",{class:"bar"},h("button",{onclick:()=>exportExcel(false)},"تنزيل كل البيانات (إكسل)"),h("button",{class:"ghost",onclick:()=>exportExcel(true)},"تنزيل قالب فاضي"))),
   h("div",{class:"box"},h("h3",{},"استيراد من إكسل"),
    h("p",{class:"mut"},"اختر ملف إكسل بنفس أسماء الأوراق والأعمدة (ملف التصدير أو القالب الفاضي أو ملف الإكسل القديم). تظهر لك نتيجة الفحص أولا، ولا يُحفظ شيء إلا بعد الضغط على «تنفيذ الاستيراد». الأطفال والأخصائيون والموظفون الموجودون بنفس الاسم يتحدّثون، والباقي يُضاف، وما سبق استيراده لا يتكرر."),
    file,impMsg&&h("p",{role:"status"},impMsg),preview)]}
