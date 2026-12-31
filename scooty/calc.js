const DEF={volt:76.8,ah:35,amp:6,effi:89.6,rate:null,claimed:null,cyc0:0,kml:45,petrol:265,plugAt:35,reserve:15,chargeTo:100,startAt:'23:00',wkKm:null,sunKm:null,offRate:null,peakRate:null,wYears:3,wKm:30000,wCyc:null,minPer:3.46,unitPer:.03,timerTo:80};
/* efficiency naape hue unit se nikalti hai */
const derive=S=>{S.effi=S.volt*S.ah/1000/S.unitPer;return S};
const slowEnd=to=>to>=95?18:0;
function timer(from,to,S){const add=Math.max(0,to-from);return{add,mins:add?Math.round(add*S.minPer+slowEnd(to)):0,kwh:add*S.unitPer,cost:S.rate?add*S.unitPer*S.rate:null}}
function measure(a,b,t1,t2,u){
  if([a,b,u].some(x=>x===null)||!t1||!t2)return{error:'Paanchon readings likhein.'};
  if(a<0||b>100||b-a<20)return{error:'Kam az kam 20% ka charge chahiye.'};
  const m=mins({t1,t2});if(!m||!(u>0))return{error:'Time aur unit dobara dekhein.'};
  const minPer=Math.round(m/(b-a)*1e4)/1e4,unitPer=Math.round(u/(b-a)*1e5)/1e5,w=u/(m/60)*1000;
  if(w<200||w>900||unitPer<.02||unitPer>.045)return{error:'Readings aapas mein nahi milti ('+Math.round(w)+' watt, 100% par '+(unitPer*100).toFixed(1)+' unit). Dobara dekhein.'};
  return{minPer,unitPer,w};
}
const OPT=['rate','claimed','wkKm','sunKm','offRate','peakRate','wCyc'];
const num=x=>typeof x==='number'&&isFinite(x)?x:null;
const day=d=>{const[a,b,c]=d.split('-').map(Number);return Date.UTC(a,b-1,c)/864e5};
const fromDay=n=>new Date(n*864e5).toISOString().slice(0,10);
const order=(a,b)=>a.d<b.d?-1:a.d>b.d?1:a.odo-b.odo||a.at-b.at;
function clean(id,x){
  if(!x||!/^\d{4}-\d\d-\d\d$/.test(x.d)||num(x.odo)===null||!['Start','Ride','Charge'].includes(x.type))return null;
  if(num(x.pct)===null&&x.type!=='Charge')return null;
  if(x.type==='Charge'&&num(x.plug)===null)return null;
  const s=k=>typeof x[k]==='string'?x[k]:'';
  return{id,d:x.d,type:x.type,odo:x.odo,pct:num(x.pct),plug:num(x.plug),t1:s('t1'),t2:s('t2'),kwh:num(x.kwh),mode:s('mode'),load:s('load'),note:s('note'),at:num(x.at)||0};
}
function mins(e){if(!e.t1||!e.t2)return null;const m=t=>{const[a,b]=t.split(':').map(Number);return a*60+b};const v=(m(e.t2)-m(e.t1)+1440)%1440;return v||null}
function calc(list,S){
  const cap=S.volt*S.ah/1000,ef=S.effi/100;let prev=null,cyc=S.cyc0||0,km=0,used=0;const full=[];
  return list.slice().sort(order).map(x=>{
    /* open = charging chal rahi hai, khatam ki % abhi nahi likhi */
    const open=x.type==='Charge'&&x.pct===null,e=open?{...x,pct:x.plug,open}:x;
    const pre=e.type==='Charge'?e.plug:e.pct;
    if(!prev||e.type==='Start')prev={odo:e.odo,pct:pre};
    const r={...e,pre,dist:e.odo-prev.odo,used:prev.pct-pre,flags:[]};
    r.ok=r.used>=0;r.bat=r.used/100*cap;
    r.eff=r.used>0&&r.dist>0?r.dist/r.bat:null;r.range=r.eff?r.dist/r.used*100:null;
    r.added=e.type==='Charge'?e.pct-e.plug:0;
    r.wall=r.added>0?(e.kwh??r.added/100*cap/ef):0;
    r.cost=S.rate?r.wall*S.rate:null;r.rcost=S.rate&&r.ok?r.bat/ef*S.rate:null;
    r.mins=r.added>0?mins(e):null;r.speed=r.mins?r.added/(r.mins/60):null;
    if(!r.ok)r.flags.push('Battery % barh gayi, shayad koi charge likhna reh gaya. Ye row mileage mein shamil nahi.');
    if(r.range&&r.used>=5){if(used>0&&r.range<.9*km/used*100)r.flags.push('Range aapki average se 10% se zyada kam');}
    if(pre<S.reserve&&e.type!=='Start')r.flags.push('Battery '+S.reserve+'% se neeche gayi');
    if(r.speed){const n=60/S.minPer;if(r.speed<.85*n)r.flags.push('Charging naapi hui raftar se dheemi thi');if(r.speed>1.4*n)r.flags.push('Time ya battery % ghalat lagti hai, charger itna tez nahi')}
    if(r.added>0&&e.pct>=100){if(full.some(x=>day(e.d)-x<7))r.flags.push('7 din mein ek se zyada full charge');full.push(day(e.d))}
    const c0=cyc;cyc+=Math.max(0,r.added)/100;r.cyc=cyc;
    for(const m of[300,500,800,1000])if(c0<m&&cyc>=m)r.flags.push(m+' cycles poore, warranty card dekhein');
    if(r.ok){km+=r.dist;used+=r.used}
    prev={odo:e.odo,pct:e.pct};return r;
  });
}
function total(rows,S){
  const t={km:0,mkm:0,used:0,bat:0,wall:0,added:0,charges:0,mins:0,n:rows.length};
  for(const r of rows){t.km+=r.dist;if(r.ok){t.mkm+=r.dist;t.used+=r.used;t.bat+=r.bat}t.wall+=r.wall;t.added+=Math.max(0,r.added);if(r.added>0)t.charges++;t.mins+=r.mins||0}
  const has=t.mkm>0&&t.bat>0;
  t.eff=has?t.mkm/t.bat:null;t.wh=has?t.bat*1000/t.mkm:null;t.range=has?t.mkm/t.used*100:null;
  t.cost=S.rate?t.wall*S.rate:null;t.rcost=S.rate?t.bat/(S.effi/100)*S.rate:null;t.perkm=S.rate&&has?t.rcost/t.mkm:null;
  t.petrol=t.mkm/S.kml*S.petrol;t.saved=S.rate?t.petrol-t.rcost:null;
  const m=rows.filter(r=>r.eff&&r.used>=5).sort((a,b)=>b.eff-a.eff);t.best=m[0]||null;t.worst=m.length>1?m[m.length-1]:null;
  return t;
}
/* daily riding: Setup values if given, else the logged average */
function usage(rows,S){
  if(!rows.length)return null;const t=total(rows,S);if(!t.range)return null;
  const avg=t.km/Math.max(1,day(rows[rows.length-1].d)-day(rows[0].d)),wk=S.wkKm??avg,sun=S.sunKm??avg;
  if(6*wk+sun<=0)return null;
  return{avg,wk,sun,week:6*wk+sun,kpp:t.range/100,range:t.range,km:k=>((k%7+11)%7===0?sun:wk)};
}
/* charge tonight if at the plug-in level, or if tomorrow's riding would go below the reserve */
const due=(p,k,u,S)=>p<=S.plugAt+1e-9||p-u.km(k+1)/u.kpp<S.reserve-1e-9;
const hours=(from,S)=>timer(from,S.chargeTo,S).mins/60;
function nextCharge(rows,S){
  if(!rows.length)return null;const l=rows[rows.length-1];if(l.pct<=S.plugAt)return l.d;
  const u=usage(rows,S);if(!u)return null;let k=day(l.d),p=l.pct;if(due(p,k,u,S))return l.d;
  for(let i=0;i<1000;i++){k++;p-=u.km(k)/u.kpp;if(due(p,k,u,S))return fromDay(k)}return null;
}
/* now = battery % typed today, or null to use the last reading */
function plan(rows,S,today,now){
  const u=usage(rows,S);if(!u)return null;const l=rows[rows.length-1],cap=S.volt*S.ah/1000,ef=S.effi/100,T=day(today);
  const typed=now!==null,base=typed?T:day(l.d),stale=T-base>2,days=[];let p=typed?now:l.pct;
  for(let i=0;i<14;i++){const k=T+i,km=k===base?0:u.km(k),end=Math.max(0,p-km/u.kpp),ch=due(end,k,u,S);
    days.push({d:fromDay(k),km,end,ch,h:ch?hours(end,S):0,low:end<S.reserve});p=ch?S.chargeTo:end}
  const o={u,stale,typed,start:typed?now:l.pct,days,next:days.find(x=>x.ch)||null};
  o.pw=u.week/u.kpp;o.add=S.chargeTo-S.plugAt;o.each=o.add/(o.pw/7);o.h=hours(S.plugAt,S);o.kwh=o.add/100*cap/ef;
  o.kwm=o.pw/100*cap/ef*52/12;o.kmm=u.week*52/12;o.petrol=o.kmm/S.kml*S.petrol;o.rsm=S.rate?o.kwm*S.rate:null;
  o.off=S.offRate&&S.peakRate?o.kwm*(S.peakRate-S.offRate):null;
  o.cy=o.pw/100*52;o.kmy=u.week*52;
  const L=[[S.wYears,S.wYears+' saal ki muddat'],[S.wKm/o.kmy,S.wKm.toLocaleString('en-US')+' km'],...(S.wCyc?[[S.wCyc/o.cy,S.wCyc+' cycles']]:[])].sort((a,b)=>a[0]-b[0]);o.first=L[0];
  o.health=[1,2,3,5,8].map(y=>({y,a:Math.max(0,1-y*.023-y*o.cy*.0001),b:Math.max(0,1-y*.031-y*o.cy*.0001)}));
  return o;
}
function trip(km,u,S){const need=km/u.kpp+S.reserve;return{need,ok:need<=100,to:Math.min(100,Math.ceil(need/10-1e-9)*10),mins:need>100?(need-100)*S.minPer:0,max:(100-S.reserve)*u.kpp}}
/* returns {error} or {warn} or {} */
function check(e,others,today,S){
  if(!e.d)return{error:'Tareekh likhein.'};if(e.d>today)return{error:'Tareekh aane wale din ki hai, theek karein.'};
  if(e.odo===null||e.odo<0)return{error:'Odometer ki reading likhein.'};
  const open=e.type==='Charge'&&e.pct===null;
  if(!open&&(e.pct===null||e.pct<0||e.pct>100))return{error:'Battery % 0 se 100 ke darmiyan likhein.'};
  if(e.type==='Charge'){if(e.plug===null||e.plug<0||e.plug>100)return{error:'Plug lagate waqt ki battery % likhein.'};if(open&&(e.t2||e.kwh!==null))return{error:'Charge khatam hone ki battery % bhi likhein.'};if(!open&&e.pct<=e.plug)return{error:'Charge ke baad ki % pehle se zyada honi chahiye.'};if(e.t2&&!e.t1)return{error:'Charge shuru hone ka time bhi likhein.'};if(e.kwh!==null&&e.kwh<=0)return{error:'Meter ke unit 0 se zyada hon, ya khana khali chhorein.'}}
  const s=[...others,e].sort(order),i=s.indexOf(e),a=s[i-1],b=s[i+1];
  if(e.type!=='Start'&&b&&b.type==='Start')return{error:'Ye tareekh tracking shuru hone ('+b.d+') se pehle ki hai.'};
  if(a&&e.odo<a.odo)return{error:'Odometer pichli reading ('+a.odo+' km, '+a.d+') se kam hai.'};
  if(b&&e.odo>b.odo)return{error:'Odometer agli entry ('+b.odo+' km, '+b.d+') se zyada hai.'};
  if(a&&a.type==='Charge'&&a.pct===null)return{warn:'Pichla charge ('+a.d+', '+a.plug+'% se) abhi mukammal nahi hua. Pehle us ki khatam wali reading likhein to hisaab sahi rahega.'};
  if(a&&e.type!=='Start'){const u=a.pct-(e.type==='Charge'?e.plug:e.pct),k=e.odo-a.odo;
    if(u<0)return{warn:'Pichli entry mein battery '+a.pct+'% thi, ab zyada hai. Kya koi charge likhna reh gaya?'};
    if(u===0&&k>5||u>=5&&k/u>2)return{warn:k.toFixed(1)+' km mein sirf '+u+'% battery lagi. Readings dobara dekh lein.'};
    if(u>=5&&k/u<.2)return{warn:k.toFixed(1)+' km mein '+u+'% battery lagi. Readings dobara dekh lein.'}}
  if(S&&e.type==='Charge'&&!open){const m=mins(e),n=(e.pct-e.plug)*S.minPer;if(m&&m*1.4<n)return{warn:(e.pct-e.plug)+'% charge mein taqriban '+Math.floor(n/60)+'h '+Math.round(n%60)+'m lagte hain, aap ne '+Math.floor(m/60)+'h '+m%60+'m likha hai. Time aur % dobara dekh lein.'}}
  return{};
}
function parseRows(txt){
  const out=[],bad=[];const N=s=>{s=(s||'').replace(/[%,\s]/g,'');return s===''||!isFinite(s)?null:+s};
  const T=s=>{const m=/^(\d{1,2}):(\d\d)(?::\d\d)?\s*([ap]m)?$/i.exec((s||'').trim());if(!m)return'';let h=+m[1];if(m[3])h=h%12+(/p/i.test(m[3])?12:0);return h<24?String(h).padStart(2,'0')+':'+m[2]:''};
  txt.split(/\r?\n/).forEach((line,i)=>{
    if(!line.trim())return;const c=line.split('\t').map(x=>x.trim()),m=/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2}|\d{4})$/.exec(c[0]);
    if(!m){if(/\d/.test(c[0]))bad.push('Line '+(i+1)+': tareekh samajh nahi aayi');return}
    const y=m[3].length===2?'20'+m[3]:m[3],d=y+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
    if(+m[2]<1||+m[2]>12||fromDay(day(d))!==d){bad.push('Line '+(i+1)+': tareekh ghalat hai');return}
    let type=['Start','Ride','Charge'].find(t=>t.toLowerCase()===(c[1]||'').toLowerCase());
    if(!type)type=c[3]&&c[4]||c[5]||c[6]||c[7]?'Charge':'Ride';
    const e={d,type,odo:N(c[2]),plug:type==='Charge'?N(c[3]):null,pct:N(c[4])??(type==='Ride'?N(c[3]):null),t1:type==='Charge'?T(c[5]):'',t2:type==='Charge'?T(c[6]):'',kwh:type==='Charge'?N(c[7]):null,mode:c[8]||'',load:c[9]||'',note:(c[10]||'').slice(0,200)};
    if(e.odo===null||e.pct===null||type==='Charge'&&e.plug===null){bad.push('Line '+(i+1)+' ('+c[0]+'): odometer ya battery % khali hai');return}
    out.push({...e,line:i+1});
  });return{out,bad};
}
