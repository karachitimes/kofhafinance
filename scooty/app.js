'use strict';
{
const $=i=>document.getElementById(i),esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const today=()=>{const n=new Date();return[n.getFullYear(),String(n.getMonth()+1).padStart(2,'0'),String(n.getDate()).padStart(2,'0')].join('-')};
const MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],DN=['Itwar','Peer','Mangal','Budh','Jumerat','Juma','Hafta'];
const fd=d=>{const x=new Date(day(d)*864e5);return x.getUTCDate()+' '+MN[x.getUTCMonth()]+' '+String(x.getUTCFullYear()).slice(2)};
const wd=d=>DN[new Date(day(d)*864e5).getUTCDay()];
const n1=(x,k=1)=>x===null?'–':x.toLocaleString('en-US',{minimumFractionDigits:k,maximumFractionDigits:k}),rs=x=>x===null?'–':'Rs '+Math.round(x).toLocaleString('en-US');
const hm=m=>Math.floor(m/60)+'h '+String(m%60).padStart(2,'0')+'m';
let db=null,raw=[],S={...DEF},rows=[],loaded=false,setLoaded=false,view='entry',type='Ride',edit=null,dateSet=false,warned='',period='all',shown=100,busy=false,sdirty=false,pending=null,delId=null;
const FIELDS=['d','o','plug','p','t1','t2','kwh','mode','load','note'];
const SF=[['rate','Bijli ka rate (Rs per unit)','Bill se dekh kar likhein'],['claimed','Company ki batai range (km)','Brochure ya dealer se'],['volt','Battery volt',''],['ah','Battery Ah',''],['amp','Charger ampere',''],['cyc0','Tracking se pehle ke cycles',''],['kml','Petrol bike ki average (km/l)','Muqable ke liye'],['petrol','Petrol ka rate (Rs/l)','Muqable ke liye']];
const SF2=[['timerTo','Timer ka aam target %',''],['plugAt','Kitne % par charge lagana hai',''],['chargeTo','Kitne % tak charge karna hai','LFP ke liye 100% theek hai'],['reserve','Is % se neeche na jaye',''],['startAt','Charge shuru karne ka time','','time'],['wkKm','Peer se Hafta, rozana km','Khali ho to aapki average'],['sunKm','Itwar ke km','Khali ho to aapki average'],['offRate','Off-peak rate (Rs per unit)','Sirf agar meter mein ho'],['peakRate','Peak rate (Rs per unit)','Sirf agar meter mein ho'],['wYears','Warranty ke saal','Andaza hai, card dekhein'],['wKm','Warranty ke km','Andaza hai, card dekhein'],['wCyc','Warranty ke cycles','Agar card par likhe hon']];
const fld=([k,l,h,t])=>`<label for="s-${k}">${l}<small>${h||'&nbsp;'}</small><input id="s-${k}" ${t?'type="time"':'type="number" inputmode="decimal" step="any" min="0"'}></label>`;
$('sg').innerHTML=SF.map(fld).join('');$('sg2').innerHTML=SF2.map(fld).join('');SF.push(...SF2);
const fillS=()=>SF.forEach(([k])=>$('s-'+k).value=S[k]??'');

function show(v,push){view=['entry','timer','report','plan','log','setup'].includes(v)?v:'entry';for(const x of['entry','timer','report','plan','log','setup'])$('v-'+x).hidden=x!==view;
  document.querySelectorAll('#tabs button').forEach(b=>b.dataset.v===view?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'))}
/* charge ke 2 hisse: start = plug lagaya, end = plug nikala, full = dono ek saath */
let stage='start',tSet=false;
const nowT=()=>new Date().toTimeString().slice(0,5);
const saveTxt=()=>type==='Charge'?{start:'⚡ Charging shuru, save karein',end:'Charging khatam, save karein',full:'Save karein'}[stage]:'Save karein';
const SHOW={start:['d','o','plug','t1'],end:['p','t2','kwh'],full:['d','o','plug','p','t1','t2','kwh']};
const lab=i=>document.querySelector('label[for='+i+']');
function setStage(x){stage=x;const c=type==='Charge',on=c?SHOW[x]:['d','o','p'];['d','o','plug','p','t1','t2','kwh'].forEach(i=>lab(i).hidden=!on.includes(i));
  $('full').hidden=!c||x!=='start';if(c&&!edit&&!tSet)$('t1').value=!$('d').value||$('d').value===today()?nowT():'';
  if(c&&x==='end'){$('etitle').textContent='Charging khatam';$('types').hidden=true}$('save').textContent=saveTxt()}
function setType(t){type=t;document.querySelectorAll('#types button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t===t));
  const st=t==='Start';$('types').hidden=st;document.querySelectorAll('.r').forEach(e=>e.hidden=t!=='Ride');
  $('pl').textContent=t==='Charge'?'Battery % plug nikaalte waqt':'Battery % ab';$('ph').textContent=t==='Charge'?'Charge khatam hone par':st?'Tracking shuru karte waqt':'Ride khatam hone par';
  $('dh').textContent=t==='Charge'?'Jis din charge shuru kiya':st?'Jis din se tracking shuru':'Jis din ride ki';
  $('etitle').textContent=edit?'Entry theek karein':st?'Pehli reading likhein':'Nayi entry';$('cancel').hidden=!edit;warned='';$('err').hidden=true;setStage(edit?'full':'start')}
function reset(){$('extra').open=false;edit=null;dateSet=tSet=false;FIELDS.forEach(i=>$(i).value='');$('d').value=today();setType(raw.length||!loaded?'Ride':'Start')}

function compute(){rows=calc(raw,S)}
function render(){compute();head();drawOpen();week();report();drawPlan();drawTimer();log();
  const l=rows[rows.length-1];$('oh').textContent=l?'Pichli reading '+l.odo+' km':'Meter par jo likha hai';$('save').disabled=!loaded||busy;$('ssave').disabled=!setLoaded||busy;
  if(loaded&&!edit&&!raw.length&&type!=='Start')setType('Start');if(raw.length&&!edit&&type==='Start')setType('Ride')}
function head(){const l=rows[rows.length-1],o=(l?l.odo:0).toFixed(1).padStart(7,'0').replace('.','');
  $('odo').innerHTML=[...o].map(c=>`<i>${esc(c)}</i>`).join('');$('odo').setAttribute('aria-label',l?l.odo+' km':'abhi koi reading nahi');
  const p=l?Math.min(100,Math.max(0,l.pct)):0;$('bpct').textContent=l?p+'%':'–';$('ring').style.setProperty('--p',p);$('ring').dataset.l=p<=S.reserve?'low':p<=S.plugAt?'mid':'ok';
  if(!l){$('btxt').textContent=loaded?'Pehli reading likhein to yahan battery dikhegi.':'Data aa raha hai…';return}
  if(l.open){$('btxt').textContent=`⚡ Charging chal rahi hai: ${l.plug}% par lagayi${l.t1?', '+clock(l.t1,0):''} (${fd(l.d)}).`;return}
  const n=nextCharge(rows,S),t=today();
  $('btxt').textContent=`Battery ${l.pct}% (${fd(l.d)}). `+(!n?'Ek ride likhein to agle charge ka din bataunga.':n===l.d?'Aaj raat charge lagayen.':n<t?`Andaza tha ke ${fd(n)} tak charge chahiye hoga. Meter dekh kar nayi reading likhein.`:`Agla charge: ${wd(n)}, ${fd(n)} ki raat (andaza).`)}
/* adhoore charge ka card: andaza aur "khatam" ka button */
function drawOpen(){$('open').innerHTML=edit?'':rows.filter(r=>r.open).map(r=>{let m='';
  if(r.t1){const el=(Date.now()-new Date(r.d+'T'+r.t1).getTime())/6e4,p=r.plug+el/S.minPer;
    if(el>=0&&p<100){m='Agar plug laga hua hai to ab taqriban <strong>'+Math.floor(p)+'%</strong> hogi.';const T=timer(r.plug,S.timerTo,S);if(T.mins>el)m+=' '+S.timerTo+'% taqriban '+clock(r.t1,T.mins)+' par.'}
    else if(el>=0)m='Ab tak battery full ho jani chahiye.'}
  return`<div class="ok" style="margin:0 0 20px"><h3 style="margin-top:0">⚡ Charging chal rahi hai</h3><p>${r.plug}% par lagayi, ${fd(r.d)}${r.t1?' '+clock(r.t1,0):''}, ${r.odo} km. ${m}</p>${canEdit?`<button class="go" data-end="${esc(r.id)}">Charging khatam, reading likhein</button>`:''}</div>`}).join('')}
function endCharge(id){const r=raw.find(q=>q.id===id);if(!r)return;startEdit(r);setStage('end');$('extra').open=false;const el=r.t1?(Date.now()-new Date(r.d+'T'+r.t1).getTime())/36e5:99;if(!r.t2&&el>=0&&el<12)$('t2').value=nowT();$('p').focus()}
function week(){const k=day(today()),a=k-(new Date(k*864e5).getUTCDay()+6)%7,R=rows.filter(r=>r.d>=fromDay(a)&&r.d<=fromDay(a+6)),t=total(R,S);$('week').hidden=!R.length||!!edit;
  $('week').innerHTML=[[n1(t.km),'km is hafte'],[S.rate?rs(t.rcost):n1(t.bat,2),S.rate?'bijli':'unit'],[S.rate?rs(t.saved):rs(t.petrol),S.rate?'bachat':'petrol lagta']].map(([v,l])=>`<div class="card"><b>${esc(v)}</b><span>${l}</span></div>`).join('')}
function range(){const t=today(),k=day(t),[y,m]=t.split('-').map(Number),M=(a,b)=>new Date(Date.UTC(a,b,1)).getTime()/864e5;
  if(period==='week'){const a=k-(new Date(k*864e5).getUTCDay()+6)%7;return[fromDay(a),fromDay(a+6),'Is hafte']}
  if(period==='month')return[fromDay(M(y,m-1)),fromDay(M(y,m)-1),'Is mahine'];
  if(period==='last')return[fromDay(M(y,m-2)),fromDay(M(y,m-1)-1),'Pichle mahine'];
  if(period==='custom')return[$('from').value||'0000-00-00',$('to').value||'9999-99-99','Chuni hui tareekh mein'];
  return['0000-00-00','9999-99-99','Shuru se ab tak']}
const inP=()=>{const[a,b]=range();return rows.filter(r=>r.d>=a&&r.d<=b)};
function report(){
  document.querySelectorAll('#periods button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.p===period));$('custom').hidden=period!=='custom';
  const R=inP(),t=total(R,S),nm=range()[2];$('copy').disabled=$('csv').disabled=!R.length;
  if(!R.length){$('rtitle').textContent=nm+' koi entry nahi';$('rep').innerHTML='<p>Entry likhein, ya upar se koi aur muddat chunein.</p>';return}
  $('rtitle').textContent=nm+' '+n1(t.km)+' km chale';
  const K=[[n1(t.eff),'km per unit (kWh)'],[n1(t.range)+(t.range?' km':''),'asal range, 100% par'],[n1(t.wall,2),'unit diwar se liye'],[n1(t.added/100,2),'battery cycles, kul '+n1(R[R.length-1].cyc,2)]];
  if(S.rate)K.push([rs(t.cost),'charging ka kharcha'],[t.perkm?'Rs '+n1(t.perkm,2):'–','kharcha per km']);
  K.push([n1(t.wh),'Wh per km'],[t.charges,'dafa charge'+(t.mins?', '+hm(t.mins):'')]);
  if(S.claimed&&t.range)K.push([Math.round(t.range/S.claimed*100)+'%','company ki range ke muqable']);
  let h='<div class="kpi">'+K.map(([a,b])=>`<div><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('')+'</div>';
  if(t.mkm>0){h+='<h3>Petrol se muqabla</h3>';
    if(S.rate){const m=Math.max(t.petrol,t.rcost,1);h+=[['Petrol',t.petrol,'d'],['Bijli',t.rcost,'']].map(([a,v,c])=>`<div class="bar"><span>${a}</span><u class="${c}" style="width:${v/m*100}%"></u><strong>${rs(v)}</strong></div>`).join('')+`<p><strong>${rs(Math.abs(t.saved))} ${t.saved>=0?'ki bachat':'zyada kharch'}.</strong> Bijli mein sirf itni gini hai jitni in ${n1(t.mkm)} km mein lagi.</p>`}
    else h+=`<p>Itne km petrol par <strong>${rs(t.petrol)}</strong> ke parte. Bachat dekhne ke liye bijli ka rate likhein.</p><button class="s" data-go="setup">Rate likhein</button>`}
  const m=R.filter(r=>r.range&&r.used>=5).slice(-30);
  if(m.length){const x=Math.max(...m.map(r=>r.range));h+='<h3>Har ride ki range (km, 100% par)</h3>'+m.map(r=>`<div class="bar"><span>${fd(r.d)}</span><u style="width:${r.range/x*100}%"></u><strong>${n1(r.range)}</strong></div>`).join('');
    const w=r=>esc(fd(r.d)+', '+n1(r.eff)+' km/kWh'+(r.mode?', '+r.mode:'')+(r.load?', '+r.load:''));
    if(t.worst)h+=`<p>Behtareen: <strong>${w(t.best)}</strong><br>Sab se kam: <strong>${w(t.worst)}</strong></p>`;
    h+='<p class="mut">Sirf wo rides jin mein 5% ya zyada battery lagi.</p>'}
  const f=R.flatMap(r=>r.flags.map(x=>fd(r.d)+': '+x));
  h+='<h3>Battery alerts</h3>'+(f.length?'<ul>'+f.slice(-12).reverse().map(x=>`<li>${esc(x)}</li>`).join('')+'</ul>':'<p>Koi alert nahi.</p>');
  $('rep').innerHTML=h}
const clock=(t,m)=>{const[a,b]=t.split(':').map(Number),x=(a*60+b+Math.round(m))%1440,h=Math.floor(x/60);return(h%12||12)+':'+String(x%60).padStart(2,'0')+(h<12?' AM':' PM')};
const nowV=()=>{const x=V('now');return x!==null&&x>=0&&x<=100?x:null};
const cardText=o=>o.next?`${wd(o.next.d)} ${fd(o.next.d)} ko ${clock(S.startAt,0)} par charge lagayen, ${Math.round(o.next.end)}% se ${S.chargeTo}% tak, taqriban ${n1(o.next.h)} ghante${S.rate?', kharcha '+rs((S.chargeTo-o.next.end)/100*S.volt*S.ah/1000/(S.effi/100)*S.rate):''}. Mahine ke ${n1(o.cy/12)} cycles.`:'';
let toSet=false,newF=null;
function drawTimer(){if(!toSet)$('tto').value=S.timerTo;const a=V('tnow'),b=V('tto'),ok=x=>x!==null&&x>=0&&x<=100;
  $('tnowf').textContent=`Abhi ka formula: har 10% par ${n1(S.minPer*10)} minute aur ${n1(S.unitPer*10,2)} unit. 100% par ${n1(S.unitPer*100,2)} unit.`;
  if(!ok(b)){$('tout').textContent='Target 0 se 100 ke darmiyan likhein.';$('thead').textContent='';$('ttab').innerHTML='';return}
  const t=ok(a)?timer(a,b,S):null,d=new Date();
  if(!t)$('tout').textContent='Abhi ki battery % likhein, timer yahan aa jayega.';
  else if(!t.add)$('tout').textContent='Battery pehle hi target par hai. Charge ki zaroorat nahi.';
  else $('tout').innerHTML=`<div>Tuya mein countdown lagayein</div><div class="big" style="font-size:46px;margin:6px 0">${hm(t.mins)}</div><div>${t.add}% charge, ${n1(t.kwh,2)} unit${t.cost===null?'':', '+rs(t.cost)}. Abhi lagayein to ${clock(d.getHours()+':'+d.getMinutes(),t.mins)} par band hoga.</div>${slowEnd(b)?'<div class="mut">Aakhri hissa dheema hota hai, is liye 18 minute zyada rakhe hain. Ye andaza hai.</div>':''}`;
  const L=[20,25,30,35,40,45,50,55,60,65,70].filter(x=>x<b);$('thead').textContent=L.length?b+'% tak ka timer':'';
  $('ttab').innerHTML=L.length?'<table><thead><tr><th>Abhi</th><th>Timer</th><th>Unit</th><th>Kharcha</th></tr></thead><tbody>'+L.map(x=>{const q=timer(x,b,S);return`<tr><td>${x}%</td><td><strong>${hm(q.mins)}</strong></td><td>${n1(q.kwh,2)}</td><td>${rs(q.cost)}</td></tr>`}).join('')+'</tbody></table>':''}
function drawPlan(){const ch=rows.length&&rows[rows.length-1].open&&nowV()===null,o=ch?null:plan(rows,S,today(),nowV());$('ptrip').hidden=!o;
  if(!o){$('ptitle').textContent=ch?'⚡ Charging chal rahi hai':'Charging plan';$('plan').innerHTML=ch?'<p>Charging khatam hone ki reading likhein, phir agla plan yahan ban jayega.</p>':'<p>Plan banane ke liye kam az kam ek ride likhein.</p>';$('plan2').innerHTML='';return}
  const N=o.next,l=rows[rows.length-1];
  $('ptitle').textContent=N?(N.d===today()?'Aaj raat charge lagayen':'Agla charge '+wd(N.d)+' '+fd(N.d)+' ki raat'):'Agle 14 din charge ki zaroorat nahi';
  let h=o.stale?`<div class="msg">Aakhri reading ${fd(l.d)} ki hai. Ye plan us waqt ki ${l.pct}% battery maan kar bana hai. Upar abhi ki % likhein.</div>`:'';
  if(N)h+=`<div class="ok"><p style="margin:0 0 12px"><strong>${esc(cardText(o))}</strong></p><button class="s" id="pcopy">Ye copy karein</button> <span id="pmsg" role="status"></span></div>`;
  h+='<h3>Agle 14 din, raat ko battery</h3>'+o.days.map(x=>`<div class="bar"><span>${['Itw','Peer','Mng','Budh','Jmrt','Juma','Hafta'][new Date(day(x.d)*864e5).getUTCDay()]} ${fd(x.d).slice(0,-3)}</span><div><u class="${x.ch?'d':''}" style="width:${x.end}%"></u>${x.ch?`<strong style="text-align:left">Charge: ${clock(S.startAt,0)} se ${clock(S.startAt,x.h*60)}${x.low?', reserve se neeche':''}</strong>`:''}</div><strong>${Math.round(x.end)}%</strong></div>`).join('')
    +`<p class="mut">${S.wkKm===null&&S.sunKm===null?`Aapki average ${n1(o.u.avg)} km rozana ke hisaab se.`:`Peer se Hafta ${n1(o.u.wk)} km, Itwar ${n1(o.u.sun)} km ke hisaab se.`} <button class="s" data-go="setup">Badlein</button></p>`;
  $('plan').innerHTML=h;
  const K=[[n1(o.each)+' din','ek charge itna chalega'],[n1(o.h)+' ghante',S.plugAt+'% se '+S.chargeTo+'% tak'],[n1(o.kwm),'unit mahine ke'],[n1(o.cy/12),'cycles mahine ke']];
  if(S.rate)K.push([rs(o.rsm),'bijli mahine ki'],[rs(o.petrol-o.rsm),'petrol se bachat, mahine ki']);if(o.off!==null)K.push([rs(o.off),'off-peak par mahine ki bachat']);
  const c=[500,1000,1500,2000].map(n=>n+' cycles: '+n1(n/o.cy,0)+' saal');
  $('plan2').innerHTML='<h3>Mahine ka hisaab</h3><div class="kpi">'+K.map(([a,b])=>`<div><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('')+'</div>'+(S.rate?'':'<p>Kharcha aur bachat ke liye <button class="s" data-go="setup">rate likhein</button></p>')
    +`<h3>Cycles aur warranty</h3><p>Is raftar se saal ke ${n1(o.cy,0)} cycles aur ${n1(o.kmy,0)} km. Warranty mein pehle <strong>${esc(o.first[1])}</strong> poori hogi, ${n1(o.first[0])} saal mein.</p><p class="mut">${c.join(', ')}.</p>`
    +'<h3>Battery ki sehat ka andaza</h3><table><thead><tr><th>Kitne saal baad</th><th>Is plan par</th><th>Roz 100% par</th></tr></thead><tbody>'+o.health.map(x=>`<tr><td>${x.y}</td><td><strong>${Math.round(x.a*100)}%</strong></td><td>${Math.round(x.b*100)}%</td></tr>`).join('')+'</tbody></table><p class="mut">Garm mausam mein LFP ka mota andaza hai, guarantee nahi.</p>';
  drawTrip(o)}
function drawTrip(o){const k=V('trip');if(!o)return;if(k===null||!(k>0)){$('tripout').textContent='Safar ke km likhein.';return}
  const t=trip(k,o.u,S);$('tripout').textContent=(t.ok?`Ho jayega. Safar se pehli raat ${t.to}% tak charge karein.`:`Ek charge kaafi nahi. Raaste mein taqriban ${hm(Math.ceil(t.mins))} charge karna hoga.`)+` Full charge par ${S.reserve}% bacha kar zyada se zyada ${Math.floor(t.max)} km.`}
function log(){const q=$('flt').value,L=rows.filter(r=>!q||r.type===q).reverse();$('more').hidden=L.length<=shown;
  if(!L.length){$('log').innerHTML='<p>Abhi koi entry nahi.</p>';return}
  const H=['Tareekh','Kaam','Odometer','Battery','Chale','km/kWh','Unit','Waqt','Kharcha','Note',''];
  $('log').innerHTML='<table class="stack"><thead><tr>'+H.map(x=>`<th>${x}</th>`).join('')+'</tr></thead><tbody>'+L.slice(0,shown).map(r=>{const C=[fd(r.d),r.type,r.odo+' km',r.open?r.plug+'% → chal rahi hai':r.type==='Charge'?r.plug+'% → '+r.pct+'%':r.pct+'%',r.dist?n1(r.dist)+' km':'',r.eff?n1(r.eff):'',r.wall?n1(r.wall,2):'',r.mins?hm(r.mins):'',r.cost?rs(r.cost):'',[r.mode,r.load,r.note,...r.flags].filter(Boolean).join('. ')];
    return'<tr>'+C.map((c,i)=>`<td data-l="${H[i]}">${esc(c)}</td>`).join('')+(canEdit?`<td data-l=""><span class="row"><button class="s" data-e="${esc(r.id)}">Edit</button>${role==='admin'?`<button class="s" data-x="${esc(r.id)}">${delId===r.id?'Pakka delete?':'Delete'}</button>`:''}</span></td>`:'')+'</tr>'}).join('')+'</tbody></table>'}

const V=i=>$(i).value.trim()===''?null:Number($(i).value);
const fail=e=>e&&e.code==='forbidden'?'Ye kaam sirf admin kar sakta hai.':e&&e.code==='auth'?'Dobara login karein.':e&&e.code==='bad'?'Save nahi hua. Koi reading khali ya ghalat hai.':'Save nahi hua. Internet dekh kar dobara dabayen, aapka likha hua mehfooz hai.';
$('f').onsubmit=async ev=>{ev.preventDefault();if(busy||!loaded)return;const E=m=>{$('err').textContent=m;$('err').hidden=false};
  if(!edit&&!dateSet)$('d').value=today();const c=type==='Charge',st=c&&stage==='start',r=type==='Ride',old=edit&&raw.find(x=>x.id===edit);
  const e={d:$('d').value,type,odo:V('o'),pct:st?null:V('p'),plug:c?V('plug'):null,t1:c?$('t1').value:'',t2:c&&!st?$('t2').value:'',kwh:c&&!st?V('kwh'):null,mode:r?$('mode').value:'',load:r?$('load').value:'',note:$('note').value.trim(),at:old?old.at:Date.now()};
  if(c&&stage==='end'&&e.pct===null)return E('Battery % plug nikaalte waqt likhein.');
  const k=check(e,raw.filter(x=>x.id!==edit),today(),S),sig=JSON.stringify([e.d,e.type,e.odo,e.pct,e.plug,e.t1,e.t2]);
  if(k.error){warned='';$('save').textContent=saveTxt();return E(k.error)}
  if(k.warn&&warned!==sig){warned=sig;$('save').textContent='Readings theek hain, save karein';return E(k.warn)}
  busy=true;$('save').disabled=true;$('save').textContent='Save ho raha hai…';$('err').hidden=true;
  try{const ref=edit?db.doc('entries/'+edit):db.collection('entries').doc();await ref.set(e);const id=ref.id;busy=false;
    raw=[...raw.filter(x=>x.id!==id),{...e,id}];reset();render();done(id)}
  catch(x){busy=false;$('save').disabled=false;$('save').textContent=saveTxt();E(x&&x.code==='bad'&&e.pct===null?'Save nahi hua. Google Apps Script mein nayi Code.gs lagayein aur New version deploy karein.':fail(x))}};
function done(id){const r=rows.find(x=>x.id===id);if(!r)return;let a=[];
  if(r.type==='Start')a=['Shuruaati reading save ho gayi.'];
  else if(r.open){const T=timer(r.plug,S.timerTo,S);a=['Charging '+r.plug+'% se shuru likh li.'];if(T.add)a.push('Tuya mein '+S.timerTo+'% tak ka timer: '+hm(T.mins)+(r.t1?', yani '+clock(r.t1,T.mins)+' tak':''));a.push('Khatam hone par upar "Charging khatam" dabayen')}
  else{if(r.dist)a.push(n1(r.dist)+' km chale'+(r.used>0?', '+r.used+'% battery lagi':''));if(r.eff)a.push(n1(r.eff)+' km/kWh, 100% par range '+n1(r.range)+' km');
    if(r.rcost&&r.dist)a.push('Is ride ki bijli '+rs(r.rcost)+', petrol par '+rs(r.dist/S.kml*S.petrol)+' lagte');
    if(r.added>0)a.push(r.added+'% charge hua, '+n1(r.wall,2)+' unit'+(r.cost?', '+rs(r.cost):'')+(r.mins?', '+hm(r.mins):''))}
  $('done').innerHTML='<h3 style="margin-top:0">Save ho gaya</h3><ul>'+[...a,...r.flags].map(x=>`<li>${esc(x)}</li>`).join('')+'</ul><button class="s" data-go="report">Report dekhein</button>';$('done').hidden=false}
$('tnow').oninput=drawTimer;$('tto').oninput=()=>{toSet=true;drawTimer()};
const MF=['m1','m2','mt1','mt2','mu'];MF.forEach(i=>$(i).oninput=()=>{newF=null;$('msave').hidden=true;$('mmsg').textContent=''});
$('mgo').onclick=()=>{const m=measure(V('m1'),V('m2'),$('mt1').value,$('mt2').value,V('mu'));newF=m.error?null:m;$('msave').hidden=!newF||!setLoaded||role!=='admin';
  $('mmsg').textContent=m.error||`Naya formula: har 10% par ${n1(m.minPer*10)} minute aur ${n1(m.unitPer*10,2)} unit (${Math.round(m.w)} watt). Lagane se purane charges ka kharcha bhi badlega, jin mein meter ke unit nahi likhe.`};
$('msave').onclick=async()=>{if(busy||!newF)return;busy=true;$('msave').disabled=true;try{await db.doc('config/main').set({...S,minPer:newF.minPer,unitPer:newF.unitPer});newF=null;MF.forEach(i=>$(i).value='');$('msave').hidden=true;$('mmsg').textContent='Naya formula lag gaya.'}catch(x){$('mmsg').textContent=fail(x)}busy=false;$('msave').disabled=false;render()};
$('now').oninput=drawPlan;$('trip').oninput=()=>drawTrip(plan(rows,S,today(),nowV()));$('plan').onclick=async e=>{if(e.target.id!=='pcopy')return;try{await copyText(cardText(plan(rows,S,today(),nowV())));$('pmsg').textContent='Copy ho gaya.'}catch(x){$('pmsg').textContent='Copy nahi ho saka.'}};
$('d').oninput=()=>{dateSet=true;if(type==='Charge'&&!edit&&!tSet)$('t1').value=$('d').value===today()?nowT():''};$('cancel').onclick=()=>{const v=stage==='end'&&type==='Charge'?'entry':'log';reset();week();drawOpen();show(v)};
$('f').addEventListener('input',()=>{if(warned){warned='';$('save').textContent=saveTxt();$('err').hidden=true}});
$('types').onclick=e=>{const b=e.target.closest('button');if(b)setType(b.dataset.t)};
$('tabs').onclick=e=>{const b=e.target.closest('button');if(b){show(b.dataset.v);scrollTo(0,0)}};
document.addEventListener('click',e=>{const g=e.target.dataset&&e.target.dataset.go;if(g)show(g,1)});
$('periods').onclick=e=>{const p=e.target.dataset.p;if(p){period=p;$('cmsg').textContent='';report()}};$('from').onchange=$('to').onchange=report;
$('flt').onchange=()=>{shown=100;log()};$('more').onclick=()=>{shown+=100;log()};
function startEdit(r){edit=r.id;dateSet=true;setType(r.type);const m={d:r.d,o:r.odo,plug:r.plug,p:r.pct,t1:r.t1,t2:r.t2,kwh:r.kwh,mode:r.mode,load:r.load,note:r.note};FIELDS.forEach(i=>$(i).value=m[i]??'');$('extra').open=true;week();drawOpen();$('done').hidden=true;show('entry',1);scrollTo(0,0)}
$('open').onclick=e=>{const i=e.target.dataset.end;if(i)endCharge(i)};
$('full').onclick=()=>{setStage('full');$('p').focus()};
$('t1').oninput=()=>tSet=true;
$('log').onclick=async e=>{const a=e.target.dataset.e,x=e.target.dataset.x;
  if(a){const r=raw.find(q=>q.id===a);if(r)startEdit(r)}
  if(x){if(delId!==x){delId=x;return log()}delId=null;e.target.disabled=true;try{await db.doc('entries/'+x).delete();raw=raw.filter(q=>q.id!==x);if(edit===x)reset();render();net('')}catch(q){net('Delete nahi hua. Dobara koshish karein.');log()}}};
$('sf').oninput=()=>{sdirty=true;$('smsg').textContent=''};
$('sf').onsubmit=async e=>{e.preventDefault();if(busy||!setLoaded)return;const n={...S};let bad='';
  for(const[k,l,,tm]of SF){if(tm){const x=$('s-'+k).value;if(!x){bad=l;break}n[k]=x;continue}
    const v=V('s-'+k);if(v===null&&OPT.includes(k)){n[k]=null;continue}if(v===null||!isFinite(v)||v<0||(v===0&&!['cyc0','reserve','wkKm','sunKm'].includes(k))||(['timerTo','plugAt','chargeTo','reserve'].includes(k)&&v>100)){bad=l;break}n[k]=v}
  if(!bad&&!(n.reserve<=n.plugAt&&n.plugAt<n.chargeTo))bad='Charge ki % (reserve sab se kam, phir charge lagane ki, phir charge karne ki)';
  $('serr').hidden=!bad;if(bad){$('serr').textContent=bad+': sahi number likhein.';return}
  busy=true;$('ssave').disabled=true;try{await db.doc('config/main').set(n);S=derive(n);sdirty=false;$('smsg').textContent='Setup save ho gaya.'}catch(x){$('serr').textContent=fail(x);$('serr').hidden=false}busy=false;render()};
$('check').onclick=()=>{const{out,bad}=parseRows($('paste').value),add=[],all=raw.slice();let dup=0;
  out.forEach((e,i)=>{const{line,...x}=e;x.at=Date.now()+i;if(all.some(r=>r.d===x.d&&r.type===x.type&&r.odo===x.odo&&r.pct===x.pct)){dup++;return}
    if(x.type==='Start'&&all.some(r=>r.type==='Start')){bad.push('Line '+line+': Start pehle se maujood hai');return}
    const k=check(x,all,today());if(k.error){bad.push('Line '+line+': '+k.error);return}add.push(x);all.push(x)});
  pending=add;$('imp').hidden=!add.length||!loaded;$('imp').textContent=add.length+' entries save karein';
  $('imsg').innerHTML=`<p>${add.length} nayi entries milin${dup?', '+dup+' pehle se maujood':''}.</p>`+(bad.length?'<ul>'+bad.map(b=>`<li>${esc(b)}</li>`).join('')+'</ul>':'')};
$('paste').oninput=()=>{$('imp').hidden=true;$('imsg').textContent=''};
$('imp').onclick=async()=>{if(busy||!pending)return;busy=true;$('imp').disabled=true;let n=0;const N=pending.length;try{$('imsg').textContent='Save ho raha hai…';await db.many(pending);n=N;$('imsg').textContent=N+' entries save ho gayin.';pending=null;$('paste').value='';$('imp').hidden=true}catch(x){$('imsg').textContent=fail(x)+' Dobara "Check karein" dabayen, dohri entry nahi hogi.';$('imp').hidden=true}busy=false;$('imp').disabled=false;render()};
$('copy').onclick=async()=>{const R=inP(),t=total(R,S),L=['Evee S1 Air report: '+range()[2]+' ('+fd(R[0].d)+' se '+fd(R[R.length-1].d)+')','Chale: '+n1(t.km)+' km','Mileage: '+n1(t.eff)+' km/kWh','Asal range: '+n1(t.range)+' km','Charging: '+n1(t.wall,2)+' unit, '+t.charges+' dafa','Cycles: '+n1(t.added/100,2)+' (kul '+n1(R[R.length-1].cyc,2)+')'];
  if(S.rate)L.push('Charging kharcha: '+rs(t.cost),'Kharcha per km: '+(t.perkm?'Rs '+n1(t.perkm,2):'–'),'Petrol ke muqable bachat: '+rs(t.saved));
  try{await copyText(L.join('\n'));$('cmsg').textContent='Copy ho gayi, WhatsApp mein paste karein.'}catch(e){$('cmsg').textContent='Copy nahi ho saki.'}};
$('csv').onclick=async()=>{const q=v=>{v=v===null||v===undefined?'':typeof v==='number'?String(Math.round(v*1000)/1000):/^[=+\-@\t]/.test(v)?"'"+v:v;return'"'+v.replace(/"/g,'""')+'"'};
  const H=['Date','Type','Odometer km','Battery % before','Battery % after','Start time','End time','Distance km','% used','Battery kWh used','km/kWh','Range at 100% km','Charge minutes','% added','kWh from wall','Charging cost Rs','Cycles total','Mode','Load','Note'];
  const data='\ufeff'+[H,...inP().map(r=>[r.d,r.type,r.odo,r.type==='Charge'?r.plug:r.pct+r.used,r.open?null:r.pct,r.t1,r.t2,r.dist,r.used,r.bat,r.eff,r.range,r.mins,r.added,r.wall,r.cost,r.cyc,r.mode,r.load,r.note])].map(a=>a.map(q).join(',')).join('\r\n');
  try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'text/csv'}));a.download='scooty-report-'+today()+'.csv';a.target='_self';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);$('cmsg').textContent='File ban gayi, downloads mein dekhein.'}catch(e){$('cmsg').textContent='File nahi ban saki. Google Sheet kholein, saara data wahan hai.'}};
function net(m){$('net').textContent=m;$('net').hidden=!m}

async function copyText(t){try{await navigator.clipboard.writeText(t)}catch(e){const x=document.createElement('textarea');x.value=t;x.style.position='fixed';x.style.top='0';document.body.append(x);x.select();const ok=document.execCommand('copy');x.remove();if(!ok)throw e}}
/* Google Sheet se baat: har jawab mein poora taza data aata hai */
const store={get:k=>{try{return localStorage.getItem('scooty.'+k)}catch(e){return null}},set:(k,v)=>{try{v===null?localStorage.removeItem('scooty.'+k):localStorage.setItem('scooty.'+k,v)}catch(e){}}};
const okApi=u=>/^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[\w-]+\/exec$/.test(u);
let token=store.get('token'),role=store.get('role')||'entry',canEdit=false;
const apiUrl=()=>window.SCOOTY_API||store.get('api')||'';
async function post(body,url){let o;try{const r=await fetch(url||apiUrl(),{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(body),redirect:'follow'});o=await r.json()}catch(e){throw{code:'unavailable'}}
  if(o.error){if(o.error==='auth'&&!['login','names'].includes(body.action))logout('Login ki muddat khatam ho gayi. Dobara login karein.');throw{code:o.error}}return o}
const call=(action,data)=>post({action,token,data:typeof data==='string'&&action!=='deleteEntry'?JSON.parse(data):data});
function gate(on){$('gate').hidden=!on;$('app').hidden=on;$('apil').hidden=!!window.SCOOTY_API;if(on){if(!$('api').value)$('api').value=store.get('api')||'';names()}}
/* Users tab ke naam. Purana server ya internet na ho to naam likhne ka khana rehta hai */
function drawNames(l){const on=l.length>0,was=$('pick').value||store.get('user');$('pickl').hidden=!on;$('userl').hidden=on;$('pick').innerHTML=l.map(n=>`<option value="${esc(n)}">${esc(n[0].toUpperCase()+n.slice(1))}</option>`).join('');if(l.includes(was))$('pick').value=was}
async function names(){let c=[];try{c=JSON.parse(store.get('names'))||[]}catch(e){}drawNames(c);const u=window.SCOOTY_API||$('api').value.trim();if(!okApi(u))return;
  try{const o=await post({action:'names'},u);if(!Array.isArray(o.names))return;const l=o.names.filter(n=>typeof n==='string'&&n);store.set('names',JSON.stringify(l));drawNames(l)}catch(e){if(e.code==='auth')drawNames([])}}
function logout(msg){token=null;['token','role','data'].forEach(k=>store.set(k,null));raw=[];S={...DEF};loaded=setLoaded=false;sdirty=false;$('done').hidden=true;reset();render();gate(true);$('lerr').textContent=msg||'';$('lerr').hidden=!msg}
function take(o){raw=o.entries.map(x=>clean(x.id,x)).filter(Boolean);const x=o.config;S={...DEF};
  for(const k in DEF)if(k in x&&(k==='startAt'?/^\d\d:\d\d$/.test(x[k]):num(x[k])!==null||OPT.includes(k)&&x[k]===null))S[k]=x[k];
  derive(S);if(!sdirty)fillS();loaded=setLoaded=true;role=o.role;canEdit=role==='admin'||!!o.canEdit;store.set('role',role);store.set('data',JSON.stringify({entries:o.entries,config:x,role,canEdit,user:o.user,url:o.url}));
  $('whoami').textContent=o.user+' ('+(role==='admin'?'admin':'entry')+')';document.querySelector('[data-v=setup]').querySelector('span').textContent=role==='admin'?'⚙️':'👤';
  $('sf').hidden=role!=='admin';$('sheet').hidden=!o.url;if(o.url){$('sheet').href=o.url;$('sheet').target='_blank';$('sheet').rel='noopener'}const lost=o.entries.length-raw.length;
  net(lost?lost+' row Google Sheet mein adhoori hai, is liye hisaab mein shamil nahi. Tareekh, odometer aur battery % dekhein.':'')}
db={doc:p=>{const ref={id:p.split('/')[1],set:async d=>{if(p.startsWith('config'))return take(await call('saveConfig',JSON.stringify(d)));
    const o=await call('saveEntries',JSON.stringify([{...d,id:ref.id}]));ref.id=o.ids[0];take(o)},delete:async()=>take(await call('deleteEntry',ref.id))};return ref},
  collection:q=>({doc:()=>db.doc(q+'/'+Date.now().toString(36)+Math.random().toString(36).slice(2,8))}),
  many:async l=>take(await call('saveEntries',JSON.stringify(l)))};
let last=0;
async function load(){if(!token)return;last=Date.now();const slow=setTimeout(()=>net('Google Sheet se data aane mein der lag rahi hai…'),8000);
  try{const o=await call('getAll');if(!busy&&token){take(o);render()}else net('')}catch(e){if(e.code!=='auth'){net('Taza data nahi aa saka. Neeche pichli dafa ka data hai. Internet dekhein.');if(!loaded)$('btxt').textContent='Data nahi khula.'}}clearTimeout(slow)}
$('lf').onsubmit=async e=>{e.preventDefault();const E=m=>{$('lerr').textContent=m;$('lerr').hidden=false};
  if(!window.SCOOTY_API){const u=$('api').value.trim();if(!okApi(u))return E('Server link https://script.google.com/... se shuru ho kar /exec par khatam hona chahiye.');store.set('api',u)}
  $('lgo').disabled=true;$('lgo').textContent='Check ho raha hai…';$('lerr').hidden=true;
  try{const o=await post({action:'login',user:$('pickl').hidden?$('user').value:$('pick').value,pass:$('pass').value});token=o.token;store.set('user',o.user);store.set('token',token);$('pass').value='';gate(false);take(o);reset();show('entry');render()}
  catch(x){E(x.code==='login'?'Username ya password ghalat hai.':x.code==='locked'?'Bohat ghalat koshishein. 15 minute baad dobara karein.':'Server se jawab nahi aaya. Internet aur link dekhein.')}
  $('lgo').disabled=false;$('lgo').textContent='Login'};
$('api').onchange=()=>{store.set('names',null);names()};
$('logout').onclick=()=>logout();
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!busy&&Date.now()-last>60000)load()});
setInterval(()=>{if(!document.hidden&&!edit&&rows.some(r=>r.open))drawOpen()},60000);
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js');
fillS();reset();show('entry');gate(!token);
if(token){try{const c=JSON.parse(store.get('data'));if(c)take(c)}catch(e){}}
render();load();
}
