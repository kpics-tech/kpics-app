// K-PICS 真・BASIC講座（構想中）。教材の文章は data3.js / data9.js、図の切り出しは slides.js
window.startShinBasic=()=>{
const $=s=>document.querySelector(s),UID=window.CURRENT_UID||'',KEY='kpics-shin-basic-v1:'+UID,DAY=864e5;
const TOMORROW=1; // 復習：正解したら終わり。まちがいと「自信なし」だけ、翌日にもう一度
let st={log:[]},online=false;
try{st=Object.assign(st,JSON.parse(localStorage.getItem(KEY)||'{}'))}catch(e){}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(st))}catch(e){}};
const dayNo=t=>{const d=new Date(t);return Math.round(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/DAY)};
const today=()=>dayNo(Date.now());
// 解答の記録は消さずに全部ためる。状態は、記録からそのつど計算する
// まだ送れていない解答だけを Supabase へ送る（同じ記録は id が同じなので、2回送っても増えない）
const row=l=>({id:l.id,question_id:l.q,choice:l.c,correct:l.ok,unsure:!!l.un,mode:l.m,answered_at:new Date(l.t).toISOString()});
let sending=false;
const sync=async()=>{if(!online||sending)return;const w=st.log.filter(l=>!l.s&&!l.hold);if(!w.length)return;sending=true;
  try{const r=await _supabase.from('basic_answers').upsert(w.map(row),{onConflict:'id',ignoreDuplicates:true});if(!r.error){w.forEach(l=>l.s=1);save()}}catch(e){}sending=false};
const pull=async()=>{let all=[];for(let i=0;;i+=1000){const r=await _supabase.from('basic_answers').select('*').order('answered_at').order('id').range(i,i+999);if(r.error)return false;all=all.concat(r.data);if(r.data.length<1000)break}
  online=true;const have=new Set(all.map(x=>x.id));
  st.log=all.map(x=>({id:x.id,q:x.question_id,c:x.choice,ok:x.correct,un:x.unsure,m:x.mode,t:Date.parse(x.answered_at),d:dayNo(Date.parse(x.answered_at)),s:1})).concat(st.log.filter(l=>!have.has(l.id)&&!l.s)).sort((x,y)=>x.t-y.t);
  st.log.forEach(l=>delete l.hold);save();sync();return true};
const state=id=>{const s={n:0,last:null,due:null,miss:0,un:false};
  for(const l of st.log)if(l.q===id){s.n++;s.last=l.ok;s.un=l.ok&&!!l.un;
    if(!l.ok)s.miss++;
    if(!l.ok||l.un)s.due=l.d+TOMORROW;            // まちがい・自信なし → 翌日
    else if(s.due!==null&&l.d>=s.due)s.due=null}  // 翌日以降に正解 → 終わり（当日の解き直しでは消えない）
  return s};
const C={3:S3,4:S4,9:S9},SIMPLE={1:S1,2:S2},Q={};
for(const n in C)C[n].parts.forEach((p,pi)=>p.items.forEach((it,ii)=>Q[it.id]={...it.q,id:it.id,it,n:+n,pi,ii}));
for(const n in SIMPLE)SIMPLE[n].q.forEach(q=>Q[q.id]={...q,n:+n});
const ok=id=>{const s=state(id);return s.last===true&&!s.un};
const itemsOf=n=>C[n]?C[n].parts.flatMap(p=>p.items.map(i=>i.id)):SIMPLE[n].q.map(q=>q.id);
const due=()=>Object.keys(Q).filter(i=>{const s=state(i);return s.due!==null&&s.due<=today()});
const pct=(a,b)=>b?Math.round(a/b*100):0,meter=p=>`<div class="meter"><i style="width:${p}%"></i></div>`;
const title=n=>C[n]?C[n].title:SIMPLE[n]?SIMPLE[n].title:GUIDE[n][0];
const uid=()=>crypto.randomUUID?crypto.randomUUID():'10000000-1000-4000-8000-100000000000'.replace(/[018]/g,c=>(c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16));
const shuf=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const go=h=>{if(location.hash==='#'+h)route();else location.hash=h};

const T=(x,y,s,o='')=>`<text x="${x}" y="${y}" text-anchor="middle" font-size="13" font-weight="700" fill="#222" ${o}>${s}</text>`;
const ring=(x,y,t,k)=>{const a={n:9,h:4,d:7,o:4,c:4}[k],v={n:11,h:4,d:6,o:17,c:17}[k],cap={n:10,h:5,d:28,o:5,c:5}[k];
 return `<g transform="translate(${x} ${y})"><path d="M38 52Q40 26 75 26" stroke="#D2463C" stroke-width="${a}" fill="none"/><path d="M75 26Q122 26 122 56T75 86" stroke="#B98AC9" stroke-width="${cap}" fill="none"/><path d="M75 86Q40 86 38 62" stroke="#3F73B8" stroke-width="${v}" fill="none"/><path d="M38 75C12 58 14 38 27 38c6 0 10 4 11 8 1-4 5-8 11-8 13 0 15 20-11 37z" fill="${k=='c'?'#999':'#D2463C'}"/>${k=='c'?'<path d="M36 44l6 9-8 6 6 10" stroke="#fff" stroke-width="3" fill="none"/>':''}${k=='o'?'<path d="M8 36l16 10M8 78l16-10M70 42l-14-10" stroke="#111" stroke-width="5"/><path d="M5 57h13" stroke="#111" stroke-width="5"/>':''}${T(76,116,t)}</g>`};
// 胸膜：外から 胸の壁 → 壁側胸膜 → 胸膜腔 → 臓側胸膜 → 肺。q が true なら、問題用に名前をかくす
const pleura=q=>{const L='M62 40C38 46 22 84 22 122c0 14 46 12 50-2 3-24 4-76-10-80z',O='M62 32C32 38 14 82 14 138q32-16 66-10c4-30 2-92-18-96z',o='#E07B00',v='#1E7F8C';
 const one=`<path d="${O}" fill="#fff" stroke="${o}" stroke-width="4"/><path d="${L}" fill="#F3B9B5" stroke="${v}" stroke-width="4"/>`;
 const tx=(y,s,c='#222')=>`<text x="252" y="${y}" font-size="13" font-weight="700" fill="${c}">${s}</text>`;
 return `<svg viewBox="0 0 340 190" role="img" aria-label="${q?'胸の断面。肺の表面にくっついた膜に？がついている':'胸の壁と肺の間にある2枚の胸膜'}">${one}<g transform="translate(180 0) scale(-1 1)">${one}</g><path d="M8 152Q90 112 172 152" stroke="#888" stroke-width="5" fill="none"/>${T(46,92,'肺')}${T(134,92,'肺')}${T(90,174,'横隔膜','font-size="12"')}
<rect x="155" y="70" width="18" height="18" fill="none" stroke="#111" stroke-width="2"/><path d="M173 70L196 22M173 88L196 168" stroke="#111" stroke-dasharray="3 3"/><rect x="196" y="22" width="50" height="34" fill="#D9D9D9"/><rect x="196" y="56" width="50" height="9" fill="${o}"/><rect x="196" y="65" width="50" height="24" fill="#fff"/><rect x="196" y="89" width="50" height="9" fill="${v}"/><rect x="196" y="98" width="50" height="70" fill="#F3B9B5"/><rect x="196" y="22" width="50" height="146" fill="none" stroke="#111"/>
${tx(43,'胸の壁')}${q?tx(65,''):tx(65,'壁側胸膜',o)}${q?'':tx(82,'胸膜腔')}${q?`<rect x="251" y="84" width="34" height="21" rx="4" fill="#E8A020"/>${T(268,100,'？')}`:tx(99,'臓側胸膜',v)}${tx(138,'肺')}</svg>`};
const SV={
pleura:pleura(false),pleuraq:pleura(true),
thorax:`<svg viewBox="0 0 340 230" role="img" aria-label="胸を横から見た断面。前に胸骨、後ろに胸椎、下に横隔膜"><path d="M150 20Q236 14 250 40V186Q170 120 96 168 84 92 150 20z" fill="#CFE6F2"/>${[0,1,2,3,4].map(i=>`<path d="M250 ${44+i*26}Q190 ${52+i*26} ${134-i*9} ${72+i*22}" stroke="#D8C9A3" stroke-width="9" fill="none" stroke-linecap="round" opacity=".85"/>`).join('')}<path d="M146 24Q112 60 100 138" stroke="#B99A55" stroke-width="13" fill="none" stroke-linecap="round"/>${[0,1,2,3,4,5,6].map(i=>`<rect x="246" y="${26+i*24}" width="26" height="20" rx="4" fill="#B99A55"/>`).join('')}<path d="M92 170Q170 116 254 192" stroke="#C0504D" stroke-width="8" fill="none" stroke-linecap="round"/>${T(62,82,'胸骨')}${T(304,108,'胸椎')}${T(304,124,'（背骨）','font-size="11"')}${T(180,186,'横隔膜','style="fill:#A33"')}${T(196,90,'肋骨')}${T(178,128,'胸腔','font-size="16"')}${T(30,220,'← 前')}${T(304,220,'後ろ →')}</svg>`,
rings:`<svg viewBox="0 0 340 290" role="img" aria-label="4つのショックを循環の輪で表した図">${T(170,18,'赤：動脈　紫：末梢の血管　青：静脈','font-size="11"')}${ring(10,18,'量が足りない','h')}${ring(180,18,'血管が広がりすぎ','d')}${ring(10,155,'外からふさがれた','o')}${ring(180,155,'ポンプの故障','c')}</svg>`,
obst:`<svg viewBox="0 0 340 150" role="img" aria-label="閉塞性ショックの3大原因">${[['空気',55,'緊張性気胸','#BFE3F5'],['液体',170,'心タンポナーデ','#3b3b3b'],['血栓',285,'肺血栓塞栓症','#fff']].map(([w,x,n,c],i)=>`<g>${i==1?`<ellipse cx="${x}" cy="62" rx="44" ry="42" fill="${c}"/>`:i==0?`<rect x="${x-46}" y="16" width="36" height="90" rx="17" fill="${c}" stroke="#7bb"/><path d="M${x-8} 42l14 8M${x-8} 82l14-8" stroke="#111" stroke-width="4"/>`:`<path d="M${x} 48V22q0-8 30-8" stroke="#3F73B8" stroke-width="13" fill="none"/><circle cx="${x+8}" cy="17" r="9" fill="#6b1512"/>`}<path transform="translate(${x-26+(i==0?20:0)} 12)" d="M26 80C-6 58-2 30 14 30c7 0 11 4 12 9 1-5 5-9 12-9 16 0 20 28-12 50z" fill="#D2463C"/>${i==1?T(x,35,'液体','style="fill:#fff" font-size="11"'):i==0?T(x-28,66,'空気','font-size="12"'):T(x-22,18,'血栓','font-size="12"')}${T(x,136,n)}</g>`).join('')}</svg>`,
tampo:`<svg viewBox="0 0 340 190" role="img" aria-label="心膜液と右心のへこみの模式図"><rect width="340" height="190" rx="8" fill="#0b0b0b"/><path d="M170 8L330 168Q170 210 10 168Z" fill="#555"/><ellipse cx="172" cy="112" rx="94" ry="60" fill="#050505"/><ellipse cx="176" cy="114" rx="70" ry="42" fill="#8d8d8d"/><path d="M122 92q24 16 52-6 20-6 44 6-16 18-46 16-32 2-50-16z" fill="#1c1c1c"/><path d="M128 130q46-22 104-6-6 24-52 26-40 0-52-20z" fill="#1c1c1c"/><path d="M100 60l38 34M240 60l-12 20" stroke="#F5B84A" stroke-width="3"/><g fill="#fff" font-size="13" font-weight="700"><text x="22" y="54">右心がへこむ</text><text x="236" y="54">黒＝心膜液</text></g></svg>`,
dshape:`<svg viewBox="0 0 340 175" role="img" aria-label="正常とD-shapeの比較">${[[0,'正常'],[170,'肺血栓塞栓症']].map(([x,n],i)=>`<g transform="translate(${x} 0)">${i?'<ellipse cx="58" cy="76" rx="48" ry="60" fill="#7FA6D6"/><path d="M86 26Q150 30 150 76T86 128Z" fill="#E58B80" stroke="#8f2a28" stroke-width="5"/>':'<path d="M84 26Q22 34 24 84 28 122 78 126 60 78 84 26z" fill="#7FA6D6"/><circle cx="104" cy="77" r="46" fill="#E58B80" stroke="#8f2a28" stroke-width="5"/>'}${T(i?52:44,82,'右室')}${T(i?117:105,82,'左室')}${T(85,162,n)}</g>`).join('')}</svg>`,
ivc:`<svg viewBox="0 0 340 150" role="img" aria-label="太いIVCとつぶれたIVC"><rect x="8" y="8" width="156" height="96" rx="8" fill="#8a8a8a"/><rect x="176" y="8" width="156" height="96" rx="8" fill="#8a8a8a"/><rect x="8" y="34" width="156" height="44" fill="#080808"/><path d="M176 51Q254 60 332 51V60Q254 62 332 60 254 66 176 60Z" fill="#080808"/>${T(86,126,'太い・呼吸で変わらない')}${T(254,126,'ペシャンコ')}${T(86,144,'閉塞性・心原性','font-size="12"')}${T(254,144,'血液が足りない型','font-size="12"')}</svg>`};
const pic=(n,alt)=>SLIDE.has(n)?`<span class="ph wait"><img data-slide="${n}" alt="${alt}"></span>`:`<img src="shin-basic/img/${n}.jpg" alt="${alt}">`;
const one=(n,g)=>`<figure class="fig">${pic(n,g+'の図')}</figure>`;
const figs=i=>i.talk.filter(x=>x[0]=='f'&&x[1]).map(x=>one(x[1],i.g)).join('')+fig(i);
const fig=i=>(i.f?`<figure class="fig">${pic(i.f,i.g+'の図')}${i.cap?`<figcaption>${i.cap}</figcaption>`:''}</figure>`:'')+(i.svg?`<figure class="fig">${SV[i.svg]}<figcaption>新しく描いた模式図（監修前）</figcaption></figure>`:'')+(i.bars?i.bars.map(b=>`<div class="hb"><span>${b[0]}</span>${meter(b[1])}<b>約${b[1]}%</b></div>`).join('')+`<p class="mu" style="font-size:13px">${i.cap}</p>`:'')+(i.flow?`<div class="flow">${i.flow.map(f=>{const[a,b]=f.split('|');return`<div><b>${a}</b>${b}</div>`}).join('')}</div>`:'');
// 改善案・質問。質問はカードの下に全員に見える。改善案は本人とコアメンバー・先生だけ
const FK='kpics-shin-basic-draft:'+UID,esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
let fb={on:false,staff:false,list:[],draft:{}};
try{fb.draft=JSON.parse(localStorage.getItem(FK)||'{}')||{}}catch(e){}
const keep=()=>{try{localStorage.setItem(FK,JSON.stringify(fb.draft))}catch(e){}};
const loadVoice=async()=>{const r=await _supabase.rpc('basic_voice_list');if(r.error)return;fb.on=true;fb.list=(r.data||[]).filter(v=>Q[v.card_id]).map(v=>({...v,card:v.card_id,t:Date.parse(v.created_at)}))};
const send=async v=>{try{const r=await _supabase.from('basic_voice').insert(v);if(r.error)return false;await loadVoice();return true}catch(e){return false}};
const KIND={idea:['このカードの改善案','例：この例えが分かりにくい。図がほしい。'],ask:['質問する','例：マーカーが右の時と左の時で、何が変わるの？']};
const when=t=>{const d=new Date(t);return `${d.getMonth()+1}/${d.getDate()}`};
const who=v=>(v.author?esc(v.author):'匿名')+(v.mine?'（自分）':'');
const voice=v=>`<div class="vo"><p>${esc(v.body)}</p><small>${who(v)}・${when(v.t)}${v.done?'・対応ずみ':''}</small>${v.mine?`<button class="del" data-del="${v.id}">取り消す</button>`:''}</div>`;
const asked=id=>{const l=k=>fb.list.filter(v=>v.card==id&&v.kind==k),q=l('ask'),m=l('idea').filter(v=>v.mine);return(q.length?`<h2>このカードへの質問　${q.length}件</h2>${q.map(voice).join('')}`:'')+(m.length?`<h2>自分が送った改善案</h2>${m.map(voice).join('')}`:'')};
const voices=id=>!fb.on?'<section class="fb"><p class="mu">改善案・質問を送る機能は準備中。</p></section>':`<section class="fb"><p class="mu">気づいたこと、分からないことを送れる。途中でも大丈夫。質問は部員全員に見え、改善案はコアメンバーと先生だけが見る。</p><div class="two"><button class="sub small" data-fb="idea" aria-expanded="false">改善案を送る</button><button class="sub small" data-fb="ask" aria-expanded="false">質問する</button></div><div id="form"></div><div id="asked">${asked(id)}</div></section>`;
const openForm=(id,k)=>{const el=$('#form'),b=document.querySelectorAll('[data-fb]'),shut=el.dataset.k==k;
 b.forEach(x=>x.setAttribute('aria-expanded',!shut&&x.dataset.fb==k));if(shut){el.dataset.k='';el.innerHTML='';return}
 el.dataset.k=k;const dk=id+k;
 el.innerHTML=`<form><label for="fbt">${KIND[k][0]}</label><textarea id="fbt" rows="4" maxlength="500" placeholder="${KIND[k][1]}">${esc(fb.draft[dk]||'')}</textarea><p class="mu" id="fbc"></p><label class="an"><input type="checkbox" id="fba">匿名で送る（ほかの部員や先生の画面に、名前が出ない）</label><button class="go">送る</button><p id="fbe" role="alert"></p></form>`;
 const t=$('#fbt'),cnt=()=>$('#fbc').textContent=`${t.value.length} / 500`;cnt();t.focus();
 t.oninput=()=>{cnt();fb.draft[dk]=t.value;keep()};
 el.firstChild.onsubmit=async e=>{e.preventDefault();const btn=el.querySelector('.go');if(btn.disabled)return;const body=t.value.trim();if(!body){$('#fbe').textContent='内容を書いてから送ろう。';return}
  // どの問いかけまで進んでいたかも、いっしょに残す
  const s=document.querySelectorAll('#talk .say strong'),at=mode!='talk'?'要点だけ':!$('#rest').hidden?'最後まで読んだ':s.length?s[s.length-1].textContent:'';
  btn.disabled=true;btn.textContent='送っています…';
  const good=await send({card_id:id,kind:k,body,is_anonymous:$('#fba').checked,place:at.slice(0,200)});if(!el.isConnected){if(good){delete fb.draft[dk];keep()}return}
  if(!good){btn.disabled=false;btn.textContent='送る';$('#fbe').textContent='送れなかった。書いた内容は残してあるので、もう一度試してみて。';return}
  delete fb.draft[dk];keep();
  el.dataset.k='';el.innerHTML=`<p class="ok-msg" role="status">${k=='ask'?'質問':'改善案'}を送った。ありがとう。</p>`;b.forEach(x=>x.setAttribute('aria-expanded',false));$('#asked').innerHTML=asked(id)}};
let only='all';
const inbox=()=>{const l=[...fb.list].reverse().filter(v=>only=='all'||v.kind==only),n=k=>fb.list.filter(v=>(k=='all'||v.kind==k)&&!v.done).length;
 draw('届いた声',`<h1>届いた改善案・質問</h1><p class="mu" style="margin-top:8px">コアメンバーと先生だけが見る画面。</p><div class="tabs" style="grid-template-columns:repeat(3,1fr)">${[['all','すべて'],['idea','改善案'],['ask','質問']].map(([k,t])=>`<button aria-selected="${only==k}" data-only="${k}">${t} ${n(k)}</button>`).join('')}</div>
${l.length?l.map(v=>`<article class="in ${v.done?'done':''}"><small>${v.kind=='ask'?'質問':'改善案'}・${who(v)}・${when(v.t)}</small><p>${esc(v.body)}</p><button class="it" data-go="s${Q[v.card].n}-${v.card}" style="grid-template-columns:1fr 14px"><span>${Q[v.card].it.g}${v.place?`<br><span class="mu">送った時の場所：${esc(v.place)}</span>`:''}</span></button><button class="sub small" data-done="${v.id}">${v.done?'未対応に戻す':'対応ずみにする'}</button></article>`).join(''):'<p style="margin-top:22px">まだ何も届いていない。カードの下のボタンから送ると、ここに並ぶ。</p>'}`,'home')};
const box=id=>{const s=state(id);return s.un?'<span class="ck ng" aria-label="自信なし">?</span>':s.last===true?'<span class="ck ok" aria-label="できた">✓</span>':s.last===false?'<span class="ck ng" aria-label="もう一度">!</span>':'<span class="ck" aria-label="まだ"></span>'};

let back='home';
const draw=(t,html,b,right='')=>{back=b;$('#bar').innerHTML=`<div class="bar">${b?`<button data-go="${b}">‹ 戻る</button>`:'<a href="manabu.html#shin">‹ まなぶ</a>'}<b>${t}</b><span>${right}</span></div>`;$('#m').innerHTML=html;SLIDE.fill($('#m'));scrollTo(0,0)};

const setOf=(n,p)=>(C[n].sets||[]).find(s=>s.k==p.set)||C[n];
const plan=()=>{const d=due();if(d.length)return[`今日の復習が${d.length}問ある。先に思い出しておこう。`,'復習する','review'];
 for(const n of [1,2])if(!itemsOf(n).every(ok))return[`まずはSTEP ${n}「${title(n)}」から。`,'はじめる','s'+n];
 for(const n of [3,4,9])for(const[pi,p]of C[n].parts.entries()){const ids=p.items.map(i=>i.id),w=ids.filter(i=>state(i).n&&!ok(i));
  if(w.length)return[`「${p.t}」に、もう一度見たい項目が${w.length}個ある。`,'カードで確かめる',`s${n}-${w[0]}`];
  const x=p.items.find(i=>!ok(i.id));if(x)return[`次は「${title(n)}」の「${p.t}」。`,'続きから',`s${n}-${x.id}`]}
 return['今できる所は、全部クリア。復習の日にまた会おう。','得意・苦手を見る','stats']};
const home=()=>{const[t,l,h]=plan();draw('構想中',`<div class="brand"><img src="shin-basic/img/logo.png" alt="K-PICS"><h1>真・BASIC講座</h1></div>
<div class="next"><p>${t}</p><button class="go" data-go="${h}">${l}</button></div>
<div class="road">${[1,2,3,4,5,6,7,8,9,10].map(n=>{const g=GUIDE[n];if(g)return`<button class="step off" data-go="s${n}"><i>${n}</i><div><strong>${g[0]}</strong><small>${g[1]=='wait'?'教材を待っています':'案内'}</small></div></button>`;
 const ids=itemsOf(n),k=ids.filter(ok).length;return`<button class="step ${k==ids.length?'done':''}" data-go="s${n}"><i>${n}</i><div><strong>${title(n)}</strong><small>${C[n]?`チェック ${k} / ${ids.length}`:k==ids.length?'確認ずみ':`確認 ${ids.length}問`}</small>${C[n]?meter(pct(k,ids.length)):''}</div></button>`}).join('')}</div>
<div class="stack"><button class="sub" data-go="stats">得意・苦手を見る</button>${fb.staff&&fb.on?`<button class="sub" data-go="inbox">届いた改善案・質問（${fb.list.filter(v=>!v.done).length}件）</button>`:''}</div>
<div class="foot mu"><p><b>構想中の教材。</b>問いかけ・問題・「なぜ学ぶのか」と模式図は、元の教材をもとにAI（Claude）が作ったもので、<b>指導医の監修はまだ</b>。</p><p style="margin-top:8px">${online?'解いた記録は、自分だけが見られる。':'今は、解いた記録をこの端末にだけ保存している。'}</p></div>`,'')};

const step=n=>{if(GUIDE[n]){const g=GUIDE[n];return draw('STEP '+n,`<h1>${g[0]}</h1><p style="margin-top:14px">${g[2]}</p><p class="mu" style="margin-top:14px">${g[1]=='guide'?''+`<a href="manabu.html#n${n}">「まなぶ」のSTEP ${n}を開く</a>`+'':''}</p>`,'home')}
 if(SIMPLE[n]){const s=SIMPLE[n];return draw('STEP '+n,`<h1>${s.title}</h1><div class="why">${s.txt.map(x=>`<p>${x}</p>`).join('')}</div><button class="go" data-quiz="${itemsOf(n)}" data-b="s${n}">確認する（${s.q.length}問）</button>`,'home')}
 const s=C[n],key='<div class="key"><span><i class="ck ok" style="font-style:normal">✓</i>正解した</span><span><i class="ck ng" style="font-style:normal">!</i>もう一度</span><span><i class="ck ng" style="font-style:normal">?</i>自信なし</span><span><i class="ck"></i>まだ</span></div>';
 const block=(b,ps)=>{const its=ps.flatMap(p=>p.items),ids=its.map(x=>x.id),k=ids.filter(ok).length;return`<h2>なぜ学ぶの？</h2><div class="why" style="margin-top:0">${b.why.map(x=>`<p>${x}</p>`).join('')}</div>${b.note?`<p class="mu">${b.note}</p>`:''}
<div class="stack"><button class="go" data-go="s${n}-${(its.find(i=>!ok(i.id))||its[0]).id}">${k?'続きから学ぶ':'はじめから学ぶ'}</button><button class="sub" data-quiz="${ids}" data-b="s${n}" data-test="1">先に問題を解く（全${ids.length}問）</button></div>
<p class="mu" style="margin-top:8px">知っている人・復習の人は「先に問題」へ。正解した項目にはチェックがつき、<b>まちがえた項目のカードだけ</b>読めばいい。単元ごとにも選べる。</p>
<h2>チェックリスト　${k} / ${ids.length}</h2>${meter(pct(k,ids.length))}${key}
${ps.map(p=>{const q=p.items.map(x=>x.id);return`<section><div class="part"><h2>${p.t}</h2><span>${q.filter(ok).length} / ${q.length}</span></div><p class="mu">${p.w}</p>${p.items.map(x=>`<button class="it" data-go="s${n}-${x.id}">${box(x.id)}<span>${x.g}</span></button>`).join('')}<div class="two" style="margin-top:12px"><button class="sub small" data-go="s${n}-${q[0]}">カードで学ぶ</button><button class="sub small" data-quiz="${q}" data-b="s${n}">小テスト ${q.length}問</button></div></section>`}).join('')}
<p class="mu" style="margin-top:28px">元の教材：${b.src}</p>`};
 draw('STEP '+n,`<h1>${s.title}</h1>${s.sets?s.sets.map(b=>`<section class="set"><h2 class="st">${b.t}</h2>${b.wait?'<p class="mu">準備中。教材が届いたら、ここに同じ形で作る。</p>':block(b,s.parts.filter(p=>p.set==b.k))}</section>`).join(''):block(s,s.parts)}`,'home')};

let mode='talk';
const card=(n,id)=>{const q=Q[id];if(!q||!q.it)return home();const i=q.it,p=C[n].parts[q.pi],ids=p.items.map(x=>x.id),nx=ids[q.ii+1];
 const pts=`<ul class="pts">${i.pts.map(x=>`<li>${x}</li>`).join('')}</ul>${i.yk?`<div class="yk"><b>要確認</b>　${i.yk}</div>`:''}`;
 const end=`<div class="stack">${nx?`<button class="go" data-go="s${n}-${nx}">次のカードへ</button>`:`<button class="go" data-quiz="${ids}" data-b="s${n}">小テストで思い出す（${ids.length}問）</button>`}${nx?`<button class="sub" data-quiz="${id}" data-b="s${n}-${id}">この項目の問題だけ解く</button>`:''}</div><p class="mu" style="margin-top:20px;font-size:14px">元の教材：${n==9?`10日間コース ${i.p}`:`${n==3?'基本のキ':setOf(n,p).ref} ${i.p}ページ`}</p>`;
 draw(p.t,`<h1 style="font-size:23px">${i.g}</h1><div class="tabs" role="tablist"><button role="tab" aria-selected="${mode=='talk'}" data-mode="talk">考えながら学ぶ</button><button role="tab" aria-selected="${mode!='talk'}" data-mode="pts">要点だけ</button></div>${mode=='talk'?'<div id="talk" aria-live="polite"></div><div id="rest" hidden>'+(i.talk.some(x=>x[0]=='f')?'':fig(i))+'<h2>まとめ</h2>'+pts+end+'</div>':figs(i)+pts+end}${voices(id)}`,'s'+n,`${q.ii+1} / ${ids.length}`);
 document.querySelectorAll('[data-fb]').forEach(b=>b.onclick=()=>openForm(id,b.dataset.fb));if(mode=='talk')talk(i,0)};
const logo='<img class="ic" src="shin-basic/img/logo.png" alt="K-PICS">';
const bub=h=>`<div class="say">${logo}<div>${h}</div></div>`,mine=h=>`<div class="you"><div>${h}</div></div>`;
// 答えるまで、次の吹き出しを出さない
const talk=(it,i)=>{const el=$('#talk'),t=it.talk,add=h=>{el.insertAdjacentHTML('beforeend',h);return el.lastElementChild};
 for(;i<t.length;i++){const[k,q,o,a,r]=t[i],nx=i+1;
  if(k=='s'){add(bub(q));continue}
  if(k=='f'){SLIDE.fill(add(`<div>${q?one(q,it.g):fig(it)}</div>`));continue}
  const b=add(bub(`<strong>${q}</strong>`)),g=add(`<div class="guess">${k=='?'?shuf(o.map((x,j)=>`<button data-j="${j}">${x}</button>`)).join(''):'<button class="think">考えた。答えを見る</button>'}</div>`);
  g.onclick=e=>{const c=e.target.closest('button');if(!c)return;g.remove();
   let f;if(k=='?'){const j=+c.dataset.j;f=add(mine(o[j]));add(bub((j==a?'<b>そのとおり。</b>':`<b>「${o[a]}」が正解。</b>`)+r))}else f=add(bub('<b>答え</b>　'+o));
   talk(it,nx);f.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})};
  return}
 $('#rest').hidden=false};

let z=null;
const start=(ids,b,test)=>{z={ids:shuf(ids),i:0,b,test,ng:[],un:[]};ask()};
const ask=()=>{const q=Q[z.ids[z.i]],o=shuf(q.c.map((_,i)=>i));
 draw(z.test?'先に問題':z.b=='review'?'復習':'小テスト',`${meter(pct(z.i,z.ids.length))}<p class="q">${q.s}</p>${q.svg?`<figure class="fig">${SV[q.svg]}</figure>`:''}${q.img?`<figure class="fig">${pic(q.img,"問題の画像")}</figure>`:''}<div id="cs">${o.map(i=>`<button class="ch" data-i="${i}"><span>${q.c[i]}</span><em></em></button>`).join('')}</div><div id="ans" aria-live="polite"></div>`,z.b=='review'?'home':z.b,`${z.i+1} / ${z.ids.length}`);
 $('#cs').onclick=e=>{const b=e.target.closest('button');if(!b||b.disabled)return;const i=+b.dataset.i,good=i===0;
  const rec={id:uid(),hold:good,q:q.id,c:i,ok:good,d:today(),t:Date.now(),m:z.test?'test':z.b=='review'?'review':'quiz'};st.log.push(rec);save();if(!good)sync();if(!good)z.ng.push(q.id);
  $('#cs').querySelectorAll('button').forEach(x=>{x.disabled=true;if(x.dataset.i=='0'){x.classList.add('ok');x.lastChild.textContent='正解'}else if(x==b){x.classList.add('ng');x.lastChild.textContent='選んだ答え'}});
  $('#ans').innerHTML=`<p class="res">${good?'正解':'もう一度確かめよう'}</p><p>${q.e}</p><div class="stack"><button class="go" id="nx">${z.i+1<z.ids.length?'次の問題へ':'結果を見る'}</button>${good?'<button class="sub" id="un">自信なし・たまたま正解<br><span class="mu">明日もう一度出す</span></button>':''}</div>`;const nxt=()=>{delete rec.hold;save();sync();z.i++;z.i<z.ids.length?ask():result()};if(good)$('#un').onclick=()=>{rec.un=true;save();z.un.push(q.id);nxt()};
  $('#nx').onclick=nxt;$('#ans').lastElementChild.scrollIntoView({block:'nearest'})}};
const result=()=>{const n=z.ids.length,g=n-z.ng.length,b=z.b=='review'?'home':z.b.replace(/-.*/,'');
 draw('結果',`<p class="big">${g} / ${n}</p><p style="font-weight:700;margin-top:8px">${z.ng.length?'まちがえた所が、今いちばん伸びる所。':'全部正解。'}</p>
${z.ng.length+z.un.length?`<h2>カードで確かめる項目</h2>${[...z.ng,...z.un].map(i=>Q[i].it?`<button class="it" data-go="s${Q[i].n}-${i}">${box(i)}<span>${Q[i].it.g}</span></button>`:`<p class="it">${box(i)}<span>${Q[i].s}</span></p>`).join('')}<p class="mu" style="margin-top:12px">この${z.ng.length+z.un.length}問だけ、明日もう一度出す。自信をもって正解した問題は、これで終わり。</p>`:'<p class="mu" style="margin-top:12px">復習はなし。これで終わり。</p>'}
<div class="stack">${z.ng.length?'<button class="go" id="re">まちがえた問題だけ解き直す</button>':''}<button class="${z.ng.length?'sub':'go'}" data-go="${b}">${b=='home'?'ホームへ':'チェックリストへ'}</button></div>`,b);
 const r=$('#re');if(r)r.onclick=()=>start(z.ng,z.b,z.test)};

const stats=()=>{const rows=[3,4,9].flatMap(n=>C[n].parts.map(p=>{const q=p.items.map(i=>i.id),a=q.filter(i=>state(i).n);return{n,t:p.t,a:a.length,k:a.filter(ok).length,f:a.filter(i=>st.log.find(l=>l.q==i).ok).length,all:q.length}}));
 const done=rows.filter(r=>r.a),weak=Object.keys(Q).map(i=>[i,state(i)]).filter(x=>x[1].miss||x[1].un).sort((a,b)=>b[1].miss-a[1].miss).slice(0,8);
 const wait=Object.keys(Q).map(i=>state(i).due).filter(d=>d!==null),t=today(),c=(a,b)=>wait.filter(d=>d-t>=a&&d-t<=b).length;
 draw('得意・苦手',`<h1>得意・苦手</h1>${done.length?`<p class="mu" style="margin-top:8px">単元ごとの「最初の1回」の正解率。低い順に並べている。</p>${[...done].sort((a,b)=>a.f/a.a-b.f/b.a).map(r=>`<div class="hb" style="grid-template-columns:9.5em 1fr 3.6em"><span>${r.t}</span>${meter(pct(r.f,r.a))}<b>${r.f} / ${r.a}問</b></div>`).join('')}`:'<p style="margin-top:12px">まだ記録がない。どれか1つ小テストを解くと、ここに単元ごとの結果が出る。</p>'}
${weak.length?`<h2>まちがえた・自信がなかった項目</h2>${weak.map(([i,s])=>Q[i].it?`<button class="it" data-go="s${Q[i].n}-${i}">${box(i)}<span>${Q[i].it.g}<span class="mu">（${s.miss?s.miss+'回':'自信なし'}）</span></span></button>`:'').join('')}`:''}
<h2>復習の予定</h2><p>今日まで：<b>${c(-999,0)}問</b>　明日：<b>${c(1,1)}問</b></p>${c(-999,0)?'<div class="stack"><button class="go" data-go="review">今日の復習をする</button></div>':''}`,'home')};

const route=()=>{const h=location.hash.slice(1)||'home';let m;
 if(h=='stats')stats();else if(h=='inbox'&&fb.staff)inbox();else if(h=='review'){const d=due();d.length?start(d,'review'):home()}
 else if(m=h.match(/^s(\d+)-(\d+-\d+)$/))card(+m[1],m[2]);else if(m=h.match(/^s(10|[1-9])$/))step(+m[1]);else home()};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.go)go(d.go);else if(d.quiz)start(d.quiz.split(','),d.b,!!d.test);else if(d.mode){mode=d.mode;route()}
 else if(d.only){only=d.only;inbox()}
 else if(d.done){const v=fb.list.find(x=>x.id==d.done);b.disabled=true;_supabase.rpc('basic_voice_done',{p_id:v.id,p_done:!v.done}).then(r=>{if(r.error){b.disabled=false;b.textContent='変更できなかった。もう一度押す';return}v.done=!v.done;if(location.hash=='#inbox'){const y=scrollY;inbox();scrollTo(0,y)}})}
 else if(d.del){if(!d.sure){d.sure=1;b.textContent='本当に取り消す？もう一度押す';return}const v=fb.list.find(x=>x.id==d.del);b.disabled=true;_supabase.from('basic_voice').delete().eq('id',v.id).then(r=>{if(r.error){b.disabled=false;b.textContent='取り消せなかった。もう一度押す';return}fb.list=fb.list.filter(x=>x!=v);const el=$('#asked');if(el)el.innerHTML=asked(v.card)})}});
const lim=p=>Promise.race([p.catch(()=>{}),new Promise(r=>setTimeout(r,6000))]);
(async()=>{await lim(Promise.all([pull(),loadVoice(),_supabase.from('profiles').select('is_core_member,is_teacher').eq('id',UID).maybeSingle().then(r=>{fb.staff=!!(r.data&&(r.data.is_core_member||r.data.is_teacher))})]));
addEventListener('hashchange',route);addEventListener('online',sync);route()})();
}
