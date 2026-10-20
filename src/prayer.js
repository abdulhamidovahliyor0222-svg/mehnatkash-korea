// Prayer times (adhan-style astronomical calc). Shared by the Mini App (inlined by scripts/build-app.mjs) and tests.
// Config per data/prayer/method.md (KMF: MWL 18/17, Shafi default, Fajr +2, Dhuhr 0).
export const METHODS={MWL:{n:"Muslim World League",f:18,i:17,adj:{fajr:2,dhuhr:0}},ISNA:{n:"ISNA (N. America)",f:15,i:15},Egypt:{n:"Egyptian Authority",f:19.5,i:17.5},Karachi:{n:"Karachi",f:18,i:18},Makkah:{n:"Umm al-Qura",f:18.5,im:90},Turkey:{n:"Diyanet (Turkey)",f:18,i:17}};
const rad=Math.PI/180,dsin=d=>Math.sin(d*rad),dcos=d=>Math.cos(d*rad),dtan=d=>Math.tan(d*rad),darcsin=x=>Math.asin(x)/rad,darccos=x=>Math.acos(Math.max(-1,Math.min(1,x)))/rad,darctan2=(y,x)=>Math.atan2(y,x)/rad,darccot=x=>Math.atan(1/x)/rad;
const fix=(a,b)=>{a=a-b*Math.floor(a/b);return a<0?a+b:a};
function sunPos(jd){const D=jd-2451545,g=fix(357.529+.98560028*D,360),q=fix(280.459+.98564736*D,360),L=fix(q+1.915*dsin(g)+.020*dsin(2*g),360),e=23.439-.00000036*D,RA=fix(darctan2(dcos(e)*dsin(L),dcos(L))/15,24);return{decl:darcsin(dsin(e)*dsin(L)),eqt:q/15-RA}}
export function prayerTimes(date,lat,lng,mk,asrF){ // returns minutes-from-midnight KST (UTC+9)
  const y=date.getFullYear(),m=date.getMonth()+1,d=date.getDate();const A=Math.floor((14-m)/12),Y=y+4800-A,M=m+12*A-3;
  const jd0=d+Math.floor((153*M+2)/5)+365*Y+Math.floor(Y/4)-Math.floor(Y/100)+Math.floor(Y/400)-32045-.5-lng/360;
  const mid=t=>{const s=sunPos(jd0+t/24);return fix(12-s.eqt,24)};
  const angT=(ang,t,ccw)=>{const s=sunPos(jd0+t/24),z=mid(t),v=darccos((-dsin(ang)-dsin(s.decl)*dsin(lat))/(dcos(s.decl)*dcos(lat)))/15;return z+(ccw?-v:v)};
  const asrT=(f,t)=>{const s=sunPos(jd0+t/24);return angT(-darccot(f+dtan(Math.abs(lat-s.decl))),t)};
  const me=METHODS[mk]||METHODS.MWL,tz=9,adj=h=>Math.round((h+tz-lng/15)*60);
  const sr=angT(.833,6,true),ss=angT(.833,18),mg=ss,ad=me.adj||{};
  const t={fajr:angT(me.f,5,true)+(ad.fajr||0)/60,sunrise:sr,dhuhr:mid(12)+(ad.dhuhr||0)/60,asr:asrT(asrF,13),maghrib:mg,isha:me.im?mg+me.im/60:angT(me.i,18)};
  const o={};for(const k in t)o[k]=adj(t[k]);return o}
export const hm=m=>{m=Math.round(m);m=((m%1440)+1440)%1440;return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0")};
