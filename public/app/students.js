// Students hub (Canva announcements/miniapp/students). Data: STATIC.stu from data/students (AGEE). Inlined by scripts/build-app.mjs.
Object.assign(I,{uni:'<path d="M3 9.5L12 4l9 5.5"/><path d="M5 10v7.5M9.7 10v7.5M14.3 10v7.5M19 10v7.5"/><path d="M3 20h18"/>',
lang:'<path d="M4 5.5h10a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3H4A1.5 1.5 0 0 1 2.5 13V7A1.5 1.5 0 0 1 4 5.5z"/><path d="M18 9.5h1.5A1.5 1.5 0 0 1 21 11v5.5a1.5 1.5 0 0 1-1.5 1.5H19v2.5L16 18h-3.5"/><path d="M6.5 8.5h4M8.5 8.5v3.5"/>',
visa:'<rect x="5" y="3" width="14" height="18" rx="2.5"/><circle cx="12" cy="10.5" r="3.2"/><path d="M9 17h6"/>',
prayer:'<path d="M15.5 4.5A7.5 7.5 0 1 0 19.5 16 6 6 0 0 1 15.5 4.5z"/>',
cal:'<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'});
const SU=STATIC.stu,STAB=[["uni","uni"],["sch","grants"],["lang","lang"],["topik","exams"],["visa","visa"]];
const SCOL={uni:"#7A3CF5",sch:"#F2533D",lang:"#FFB020",topik:"#14B88A"};
const kst=()=>new Date(Date.now()+9*3600e3).toISOString().slice(0,10);
const dnum=d=>Math.round((Date.parse(d)-Date.parse(kst()))/864e5);
const DD=(n,big)=>`<span class="dd ${n<=3?"hot":""} ${big?"big":""}">${n<=0?T("dday"):"D-"+n}</span>`;
const fdt=d=>d?new Intl.DateTimeFormat(LOC[lang],{month:"short",day:"numeric",timeZone:"UTC"}).format(new Date(d)):"";
const SV={g:()=>{try{return JSON.parse(LS.g("stsave")||"[]")}catch{return[]}},has:id=>SV.g().includes(id),tog:id=>{const a=SV.g(),i=a.indexOf(id);i<0?a.push(id):a.splice(i,1);LS.s("stsave",JSON.stringify(a));return i<0}};
const kindOf=id=>({u:"uni",s:"sch",l:"lang",t:"topik"})[id[0]];
const byId=id=>SU[kindOf(id)]?.find(x=>x.id===id);
// state of an item: the event that matters now
function evNow(x){const t=kst();let best=null;for(const e of x.ev){const st=e.c&&e.c<t?"closed":e.o&&e.o>t?"soon":"open";const o={...e,st,n:st==="soon"?dnum(e.o):e.c?dnum(e.c):null};
  if(st==="open"&&(!best||best.st!=="open"||o.n<best.n))best=o;else if(st==="soon"&&(!best||best.st==="closed"||(best.st==="soon"&&o.n<best.n)))best=o;else if(!best)best=o;else if(best.st==="closed"&&st==="closed"&&e.c>best.c)best=o}return best}
const UNCB=`<span class="ch unc" title="${esc(T("unc_l"))}">⚠ ${T("unc")}</span>`;
const val=(v,u)=>u?`<span class="uncv">${esc(v)}</span> ${UNCB}`:esc(v);
const ini=s=>String(s).replace(/\(.*?\)/g,"").split(/\s+/).filter(w=>/^[A-Z]/.test(w)&&!/^(of|and|University|Univ)$/.test(w)).slice(0,2).map(w=>w[0]).join("")||String(s).slice(0,2).toUpperCase();
const hostOf=u=>String(u||"").replace(/^https?:\/\/(www\.)?/,"").split("/")[0];
const bm=(id,sz=34)=>{const on=SV.has(id);return `<button class="bm ${on?"on":""}" data-sv="${id}" aria-pressed="${on}" aria-label="${T(on?"saved_s":"save")}" style="width:${sz}px;height:${sz}px"><svg width=17 height=17 viewBox="0 0 24 24" fill="${on?"#7A3CF5":"none"}" stroke="${on?"#7A3CF5":"currentColor"}" stroke-width="2" stroke-linejoin="round"><path d="M6.5 4h11v16l-5.5-4-5.5 4z"/></svg></button>`};
function winBox(e,lbl){if(!e)return `<div class=aw><div class=t><span>${T("win_none")}</span>${UNCB}</div></div>`;
  const t=kst(),span=e.o&&e.c?Math.max(1,dnum(e.c)-dnum(e.o)):1,p=e.st==="closed"?100:e.st==="soon"?0:e.o?Math.min(100,Math.round(100*(span-dnum(e.c))/span)):70;
  const right=e.st==="closed"?`<span class=ch>${T("closed")}</span>`:e.st==="soon"?`<span class=dd>${T("opens_in",{n:e.n})}</span>`:e.n!=null?DD(e.n):"";
  return `<div class=aw><div class=t><span>${esc(lbl)}${e.unc?" "+UNCB:""}</span>${right}</div><div class="pb ${e.st==="open"&&e.n<=3?"hot":""}"><i style="width:${p}%"></i></div><div class=d><span>${e.o?T("opens",{d:fdt(e.o)}):""}</span><span>${e.c?T("closes",{d:fdt(e.c)}):""}</span></div></div>`}
const foot=(x)=>`<div class=uf><span style="font-size:12px;color:var(--hint);font-weight:600">${T("checked_d",{d:x.lc||"—"})}${x.src?` · <a href="#" data-u="${esc(x.src)}" style="color:var(--hint)">${esc(hostOf(x.src))}</a>`:""}</span>${x.url?`<a class=lk href="#" data-u="${esc(x.url)}">${T("official")} ›</a>`:""}</div>`;
const evLbl=k=>T("ev_"+k);
function stuCard(k,x){const e=evNow(x);
  if(k==="uni")return `<div class=uc data-d="${x.id}" role="button" tabindex="0" aria-label="${esc(x.t)}"><div class=r1><div class=um style="background:linear-gradient(145deg,${COLS[x.t.length%6]},${COLS[x.t.length%6]}B0)">${esc(ini(x.t))}</div><div style="flex:1;min-width:0"><h5>${esc(x.t)}</h5><div class=co>${esc([x.ko,x.city].filter(Boolean).join(" · "))}</div></div>${bm(x.id)}</div>
   <div class=chs>${x.en?`<span class="ch en">EN ${T("eng_track")}</span>`:""}${x.levels.map(l=>`<span class=ch>${T("lv_"+l)}</span>`).join("")}${x.unc?UNCB:""}</div>${winBox(e,e?evLbl(e.k):"")}${foot(x)}</div>`;
  if(k==="sch")return `<div class=uc data-d="${x.id}" role="button" tabindex="0" aria-label="${esc(x.t)}"><div class=r1><div class=um style="background:var(--tile-ic)">${sv(I.grants,24)}</div><div style="flex:1;min-width:0"><h5>${esc(x.t)}</h5><div class=co>${esc(x.prov)}</div></div>${bm(x.id)}</div>
   <div class=amt style="font-size:17px">${esc(x.cov.split(/;|\. /)[0].slice(0,90))}</div><div class=chs>${x.level?`<span class=ch>${esc(x.level)}</span>`:""}${x.noUz?`<span class="ch no">✕ ${T("no_uz")}</span>`:/uzbekistan/i.test(x.el)?`<span class="ch ok">✓ ${T("uz_ok")}</span>`:""}${x.unc?UNCB:""}</div>
   ${e?winBox(e,evLbl(e.k)):`<div class=aw><div class=t><span>${val(x.win.slice(0,110),true)}</span></div></div>`}${foot(x)}</div>`;
  if(k==="lang")return `<div class=uc data-d="${x.id}" role="button" tabindex="0" aria-label="${esc(x.t)}"><div class=r1><div class=um style="background:linear-gradient(145deg,#FFB020,#F2533D)">${sv(I.lang,22)}</div><div style="flex:1;min-width:0"><h5>${esc(x.uni||x.t)}</h5><div class=co>${esc(x.t)} · ${esc(x.city)}</div></div>${bm(x.id)}</div>
   <div class=chs><span class=ch>D-4</span>${x.f.filter(f=>f[0]==="fee_term").map(f=>`<span class=ch>₩ ${esc(f[1].split(" (")[0])}</span>`).join("")}</div>${e?winBox(e,evLbl(e.k)):`<div class=aw><div class=t><span>${T("win_none")}</span>${UNCB}</div></div>`}${foot(x)}</div>`;
  return `<div class=uc data-d="${x.id}" role="button" tabindex="0" aria-label="${esc(x.t)}"><div class=r1><div class=um style="background:linear-gradient(145deg,#14B88A,#0E8F6B)">${sv(I.exams,22)}</div><div style="flex:1;min-width:0"><h5>${esc(x.t)} · ${esc(x.year)}</h5><div class=co>${esc(x.region)}</div></div>${x.ev.length?bm(x.id):""}</div>
   <div class=chs>${x.ev.filter(e=>e.k==="test").map(e=>`<span class="ch ${dnum(e.c)>=0?"en":""}">📝 ${fdt(e.c)}${dnum(e.c)>=0?" · D-"+dnum(e.c):""}</span>`).join("")||`<span class=ch>${val(x.test.slice(0,60),UNC_RE.test(x.test)||!x.ev.length)}</span>`}${x.unc?UNCB:""}</div>
   ${x.ev.find(e=>e.k==="reg")?winBox(evNow({ev:x.ev.filter(e=>e.k==="reg")}),evLbl("reg")):`<div class=aw><div class=t><span>${esc(T("ev_reg"))}: ${val(x.reg||"—",UNC_RE.test(x.reg)||/closed/i.test(x.reg)?false:true)}</span></div></div>`}${foot(x)}</div>`}
const UNC_RE=/unverified|secondary|\bold\b|prior|unannounced|not extracted|unconfirmed|estimate|approx|expected/i;
function bindStu(r){r=r||M();r.querySelectorAll("[data-sv]").forEach(b=>b.onclick=e=>{e.stopPropagation();SV.tog(b.dataset.sv);hap();b.outerHTML=bm(b.dataset.sv,parseInt(b.style.width));bindStu(r)});
  r.querySelectorAll("[data-u]").forEach(a=>a.onclick=e=>{e.preventDefault();e.stopPropagation();open(a.dataset.u)});
  r.querySelectorAll("[data-d]").forEach(a=>a.onclick=()=>go("stud",{id:a.dataset.d}))}
// strip on home: opening soon / closing soon (all dated items, ≤30 days)
function stuStrip(){const out=[];for(const k of ["uni","sch","lang","topik"])for(const x of SU[k]){const e=evNow(x);if(!e||e.st==="closed"||e.n==null||e.n>30)continue;out.push({x,k,e})}
  out.sort((a,b)=>a.e.n-b.e.n);return out.slice(0,10)}
window.stuMin=k=>{let m=null;for(const x of SU[k]){const e=evNow(x);if(e&&e.st==="open"&&e.n!=null&&(m==null||e.n<m))m=e.n}return m};
window.stuStripHtml=()=>{const s=stuStrip();if(!s.length)return"";return `<div class=sect style="margin-top:14px"><b>${T("soon_strip")}</b><a href="#" id="mydl">${T("mydl")} ›</a></div><div class=hs>${s.map(({x,k,e})=>`<div class=ic2 data-d="${x.id}" role="button" tabindex="0"><div class=t>${e.st==="soon"?`<span class=dd>${T("opens_in",{n:e.n})}</span>`:DD(e.n)}<span style="font-size:11.5px;color:${SCOL[k]};font-weight:700">${esc(T(STAB.find(t=>t[0]===k)[0]==="sch"?"grants":"st_"+k))}</span></div><h6>${esc(x.t)}</h6><p>${esc(evLbl(e.k))}${e.unc?" · ⚠ "+T("unc"):""}</p></div>`).join("")}</div>`};
Object.assign(SCREENS,{
students(c){c.tab??="uni";c.q??="";c.f??={};const tb=c.tab;
  M().innerHTML=`<div class=tabs role="tablist" style="overflow-x:auto">${STAB.map(([k,i])=>`<span role="tab" tabindex="0" aria-selected="${tb===k}" class="${tb===k?"on":""}" data-tab="${k}">${ic(I[i],15,tb===k?"#fff":"currentColor")}${esc(T("st_"+k))}</span>`).join("")}</div>
  <div style="display:flex;gap:8px;margin-top:10px"><button class="btn sec" id="cal" style="flex:1">📅 ${T("calendar")}</button><button class="btn sec" id="myd" style="flex:1">🔖 ${T("mydl")} · ${SV.g().length}</button></div><div id="sbody"></div>`;
  document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{c.tab=b.dataset.tab;c.q="";c.f={};hap();SCREENS.students(c)});
  document.getElementById("cal").onclick=()=>go("stucal");document.getElementById("myd").onclick=()=>go("mydl");
  const B=document.getElementById("sbody");
  if(tb==="visa"){B.innerHTML=`<div class="warnbox" style="margin-top:12px">⚠️ ${T("visa_note")}</div><div class="card vgd">${SU.visa||T("empty")}</div><div class=foot>${T("checked_d",{d:SU.visaChecked||"—"})} · studyinkorea.go.kr · HiKorea · immigration.go.kr</div>`;bindStu(B);return}
  const L=SU[tb],cities=[...new Set(L.map(x=>x.city||x.region).filter(Boolean))].sort();
  const flt=tb==="uni"?[["city",cities],["level",["ug","grad"]],["en",["1"]],["open",["1"]]]:tb==="sch"?[["level",[...new Set(L.map(x=>x.level).filter(Boolean))]],["uz",["1"]],["open",["1"]]]:tb==="lang"?[["city",cities],["open",["1"]]]:[["region",cities],["up",["1"]]];
  const lab=(k,v)=>k==="en"?T("eng_track"):k==="open"?T("open_now"):k==="uz"?T("uz_ok"):k==="up"?T("upcoming"):k==="level"&&tb==="uni"?T("lv_"+v):v;
  const fold=v=>String(v||"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[ʻʼ'`’]/g,"");const draw=()=>{const q=fold(c.q),t=kst();let f=L.filter(x=>!q||fold([x.t,x.ko,x.city,x.prov,x.uni,x.region,x.el].join(" ")).includes(q));
   const F=c.f;if(F.city)f=f.filter(x=>x.city===F.city);if(F.region)f=f.filter(x=>x.region===F.region);if(F.level)f=f.filter(x=>tb==="uni"?x.levels.includes(F.level):x.level===F.level);
   if(F.en)f=f.filter(x=>x.en);if(F.uz)f=f.filter(x=>!x.noUz&&/uzbekistan|all countries|any nationality|international/i.test(x.el));if(F.open)f=f.filter(x=>{const e=evNow(x);return e&&e.st!=="closed"});if(F.up)f=f.filter(x=>x.ev.some(e=>e.c>=t));
   const rank=x=>{const e=evNow(x);return !e?5e3:e.st==="open"?e.n??999:e.st==="soon"?1e3+e.n:4e3-dnum(e.c)/-1};f.sort((a,b)=>rank(a)-rank(b));
   const sum=tb==="sch"?`<div class=sumb><div><b>${L.filter(x=>evNow(x)?.st==="open").length}</b><span>${T("open_now")}</span></div><div><b style="color:#E5484D">${L.filter(x=>{const e=evNow(x);return e?.st==="open"&&e.n<=3}).length}</b><span>${T("closing3")}</span></div><div><b>${L.filter(x=>!x.noUz&&/uzbekistan/i.test(x.el)).length}</b><span>${T("uz_ok")}</span></div></div>`:"";
   document.getElementById("slist").innerHTML=sum+`<div class=sect style="margin-top:14px"><b>${T("st_"+tb)}</b><span>${T("results",{n:f.length})}</span></div>`+(f.map(x=>stuCard(tb,x)).join("")||`<div class="empty"><span class="em">🔎</span><b>${T("empty")}</b></div>`)+`<div class=foot>${T("stu_foot")}${tb==="uni"?" · "+T("partial"):""}</div>`;bindStu(document.getElementById("slist"))};
  B.innerHTML=`<div class=sbar style="margin-top:12px">${ic('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',18,"var(--hint)")}<input id="sq" aria-label="${T("search")}" placeholder="${T("search")}" value="${esc(c.q)}"></div>
   <div class=fl>${flt.map(([k,vs])=>vs.length===1?`<span role="button" tabindex="0" class="${c.f[k]?"on":""}" data-fk="${k}" data-fv="${vs[0]}">${esc(lab(k,vs[0]))}</span>`:`<select data-fs="${k}" aria-label="${k}" class="${c.f[k]?"on":""}"><option value="">${esc(T("f_"+k))}</option>${vs.map(v=>`<option value="${esc(v)}" ${c.f[k]===v?"selected":""}>${esc(lab(k,v))}</option>`).join("")}</select>`).join("")}</div><div id="slist"></div>`;
  document.getElementById("sq").oninput=e=>{c.q=e.target.value;draw()};
  B.querySelectorAll("[data-fk]").forEach(b=>b.onclick=()=>{c.f[b.dataset.fk]=c.f[b.dataset.fk]?"":b.dataset.fv;b.classList.toggle("on");hap();draw()});
  B.querySelectorAll("[data-fs]").forEach(s=>s.onchange=()=>{c.f[s.dataset.fs]=s.value;s.classList.toggle("on",!!s.value);draw()});
  draw()},
stud(c){const x=byId(c.id),k=kindOf(c.id);if(!x){M().innerHTML=`<div class=empty>${T("empty")}</div>`;return}const e=evNow(x),t=kst();
  const head=`<div class=bnr>${ORN}<div style="display:flex;justify-content:space-between;align-items:flex-start;position:relative"><div class=um>${k==="uni"?esc(ini(x.t)):sv(I[{sch:"grants",lang:"lang",topik:"exams"}[k]||"uni"],28)}</div>${x.unc?`<span class="ch" style="background:rgba(255,255,255,.2);color:#fff">⚠ ${T("unc")}</span>`:""}</div>
   <h1 style="position:relative">${esc(x.t)}</h1><p style="position:relative">${esc([x.ko,x.prov,x.uni,x.city||x.region,x.level].filter(Boolean).join(" · "))}</p>
   ${e&&e.st!=="closed"?`<div style="display:flex;align-items:center;justify-content:space-between;margin-top:14px;position:relative;background:rgba(255,255,255,.14);border-radius:14px;padding:10px 12px"><span style="font-size:13px;font-weight:600">${e.st==="soon"?T("opens",{d:fdt(e.o)}):T("closes",{d:fdt(e.c)})}</span>${e.st==="soon"?`<span class="dd big">${T("opens_in",{n:e.n})}</span>`:DD(e.n,1)}</div>`:""}</div>`;
  const tl=x.ev.length?`<div class=card><h3>${T("timeline")}</h3><div class=tl>${x.ev.flatMap(v=>[v.o?[evLbl(v.k)+" · "+T("open_l"),v.o,v.unc]:null,v.c?[evLbl(v.k)+(v.k==="test"?"":" · "+T("close_l")),v.c,v.unc]:null].filter(Boolean)).sort((a,b)=>a[1]<b[1]?-1:1).map(([l,d,u])=>{const n=dnum(d);return `<div class="${n<0?"done":n<=7?"now":""}"><span><b>${esc(l)}</b><small>${fdt(d)}, ${d.slice(0,4)}${u?" · ⚠ "+T("unc"):""}</small></span>${n>=0?DD(n):""}</div>`}).join("")}</div></div>`:"";
  const rows=k==="sch"?[["coverage",x.cov,false],["eligibility",x.el,false],["deadline_w",x.win,x.unc||UNC_RE.test(x.win)]]:k==="topik"?[["test_date",x.test,UNC_RE.test(x.test)],["ev_reg",x.reg,UNC_RE.test(x.reg)],["result",x.res,UNC_RE.test(x.res)],x.note?["note",x.note,UNC_RE.test(x.note)]:null,x.srcNote?["source",x.srcNote,true]:null].filter(r=>r&&r[1]):x.f;
  const nat=(ME?.profile?.nationality||qs.get("nat")||"").toLowerCase(),uz=nat==="uzbekistan"||nat==="uz";
  const cn=k==="uni"&&uz?[...(x.cn||[]).filter(n=>n.c==="UZ"),...(x.cn?.length?[]:(x.uzRow||[]).map(t=>({t,src:x.src,lc:x.lc,unc:x.unc})))]:[];
  M().innerHTML=head+(cn.length?`<div class="card" style="border:1.5px solid #FFB020"><h3>🇺🇿 ${T("uz_req")}</h3>${cn.map(n=>`<p style="margin-top:6px">${val(n.t,n.unc)}</p><small style="color:var(--hint)">${T("checked_d",{d:n.lc||"—"})}${n.src?` · <a href="#" data-u="${esc(n.src)}">${esc(hostOf(n.src))}</a>`:""}</small>`).join("")}</div>`:"")+(k==="sch"&&x.noUz?`<div class="warnbox" style="margin-top:12px;border-color:#E5484D">✕ <b>${T("no_uz")}</b> — ${esc(x.el)}</div>`:"")+tl+
   `<div class=card><h3>${T("details")}</h3><div class=prg>${rows.map(([l,v,u])=>`<div style="display:block"><small>${esc(T("fl_"+l))}</small><div style="margin-top:3px">${val(v,u)}</div></div>`).join("")||`<div>${T("win_none")} ${UNCB}</div>`}</div></div>
   ${x.unc||rows.some(r=>r[2])?`<div class=note>⚠ ${T("unc_l")}</div>`:""}
   <div class=cta>${x.url?`<a class="btn primary" href="#" data-u="${esc(x.url)}">${T("official")}</a>`:""}${x.ev.length?`<button class="btn ghost" id="rem">🔔 <span id="remt">${T("remind")}</span></button>`:""}${bm(x.id,44)}</div>
   <div class=foot>${T("checked_d",{d:x.lc||"—"})}${x.src?` · ${T("source")}: <a href="#" data-u="${esc(x.src)}">${esc(hostOf(x.src))}</a>`:""}<br>${T("stu_foot")}</div>`;
  bindStu();const rb=document.getElementById("rem");
  if(rb){api("remind").then(j=>{if(j.items?.includes(x.id))document.getElementById("remt").textContent=T("remind_on")}).catch(()=>{});
   rb.onclick=async()=>{rb.disabled=true;try{const r=await fetch("/api/app/remind",{method:"POST",headers:{"content-type":"application/json","x-telegram-init-data":tg?.initData||""},body:JSON.stringify({id:x.id})}).then(r=>r.json());
    document.getElementById("remt").textContent=r.ok?T(r.on?"remind_on":"remind"):T(r.error==="start_bot"?"start_bot":"err");if(r.ok&&r.on&&!SV.has(x.id))SV.tog(x.id);tg?.HapticFeedback?.notificationOccurred?.(r.ok?"success":"error")}catch{document.getElementById("remt").textContent=T("err")}rb.disabled=false}}},
stucal(c){const t=kst();c.ym??=t.slice(0,7);c.sel??=t;const [Y,Mo]=c.ym.split("-").map(Number),first=new Date(Date.UTC(Y,Mo-1,1)),dim=new Date(Date.UTC(Y,Mo,0)).getUTCDate(),lead=(first.getUTCDay()+6)%7;
  const evs={};for(const k of ["uni","sch","lang","topik"])for(const x of SU[k])for(const e of x.ev)for(const [d,w] of [[e.o,"o"],[e.c,"c"]])if(d&&d.startsWith(c.ym))(evs[d]??=[]).push({x,k,e,w});
  const wd=[...Array(7)].map((_,i)=>new Intl.DateTimeFormat(LOC[lang],{weekday:"narrow",timeZone:"UTC"}).format(new Date(Date.UTC(2024,0,1+i))));
  let g=wd.map(w=>`<div class=wd>${w}</div>`).join("");for(let i=0;i<lead;i++)g+=`<div class="dc o"></div>`;
  for(let d=1;d<=dim;d++){const ds=`${c.ym}-${String(d).padStart(2,"0")}`,e=evs[ds]||[];g+=`<div class="dc ${ds===t?"today":""} ${ds===c.sel?"sel":""}" data-day="${ds}" role="button" tabindex="0" aria-label="${ds}${e.length?", "+e.length:""}">${d}${e.length?`<span class=dts>${[...new Set(e.map(v=>v.k))].map(k=>`<i style="background:${SCOL[k]}"></i>`).join("")}</span>`:""}</div>`}
  const mn=new Intl.DateTimeFormat(LOC[lang],{month:"long",year:"numeric",timeZone:"UTC"}).format(first),sel=evs[c.sel]||[];
  M().innerHTML=`<div class=card style="padding:14px 10px 12px"><div class=mh style="margin:0 6px;display:flex;justify-content:space-between;align-items:center"><b>${esc(mn)}</b><span style="display:flex;gap:6px"><button class=ib id="pm" aria-label="prev">‹</button><button class=ib id="nm" aria-label="next">›</button></span></div><div class=cg7>${g}</div>
   <div class=lg style="margin:6px 6px 0">${Object.entries(SCOL).map(([k,col])=>`<span><i style="background:${col}"></i>${T("st_"+k)}</span>`).join("")}</div></div>
   <div class=sect style="margin-top:18px"><b>${esc(new Intl.DateTimeFormat(LOC[lang],{weekday:"short",month:"short",day:"numeric",timeZone:"UTC"}).format(new Date(c.sel)))}</b><span>${T("results",{n:sel.length})}</span></div>
   <div class=lst>${sel.map(({x,k,e,w})=>`<div class=dr data-d="${x.id}" role="button" tabindex="0"><div class=tic style="background:${SCOL[k]}22">${ic(I[{uni:"uni",sch:"grants",lang:"lang",topik:"exams"}[k]],19,SCOL[k])}</div><div class=tx><b>${esc(x.t)}</b><small>${esc(evLbl(e.k))} · ${T(w==="o"?"open_l":"close_l")}${e.unc?" · ⚠ "+T("unc"):""}</small></div>${dnum(c.sel)>=0?DD(dnum(c.sel)):""}</div>`).join("")||`<div class=empty style="padding:18px">—</div>`}</div><div class=foot>${T("stu_foot")}</div>`;
  const sh=m=>{const d=new Date(Date.UTC(Y,Mo-1+m,1));c.ym=d.toISOString().slice(0,7);SCREENS.stucal(c)};document.getElementById("pm").onclick=()=>sh(-1);document.getElementById("nm").onclick=()=>sh(1);
  M().querySelectorAll("[data-day]").forEach(b=>b.onclick=()=>{c.sel=b.dataset.day;hap();SCREENS.stucal(c)});bindStu()},
mydl(c){const ids=SV.g(),its=ids.map(id=>({x:byId(id),k:kindOf(id)})).filter(v=>v.x).map(v=>({...v,e:evNow(v.x)}));
  const G=[["urgent",v=>v.e&&v.e.st==="open"&&v.e.n<=3,1],["month",v=>v.e&&v.e.st!=="closed"&&v.e.n<=31],["later",v=>v.e&&v.e.st!=="closed"],["nodate",v=>!v.e],["closed_g",v=>v.e?.st==="closed"]],used=new Set();
  M().innerHTML=(its.length?G.map(([g,fn,red])=>{const l=its.filter(v=>!used.has(v.x.id)&&fn(v)).sort((a,b)=>(a.e?.n??999)-(b.e?.n??999));l.forEach(v=>used.add(v.x.id));if(!l.length)return"";
   return `<div class="grp ${red?"red":""}">${T("g_"+g)} <em>${l.length}</em></div><div class=lst>${l.map(({x,k,e})=>`<div class=dr data-d="${x.id}" role="button" tabindex="0"><div class=tic style="background:${SCOL[k]}22">${ic(I[{uni:"uni",sch:"grants",lang:"lang",topik:"exams"}[k]],19,SCOL[k])}</div><div class=tx><b>${esc(x.t)}</b><small>${e?esc(evLbl(e.k))+" · "+(e.st==="soon"?T("opens",{d:fdt(e.o)}):T("closes",{d:fdt(e.c)})):T("win_none")}${!e||e.unc?" · ⚠ "+T("unc"):""}</small></div>${e&&e.st==="open"&&e.n!=null?DD(e.n):e&&e.st==="soon"?`<span class=dd>${T("opens_in",{n:e.n})}</span>`:""}</div>`).join("")}</div>`}).join(""):`<div class="empty"><span class="em">🔖</span><b>${T("mydl_empty")}</b><div>${T("mydl_empty_h")}</div></div>`)+`<div class=foot>${T("remind_note")}</div>`;bindStu()}
});
