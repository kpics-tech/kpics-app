// ================================================================
// K-PICS イベントカレンダー ロジック
// ================================================================

// ---------- スプラッシュ（短縮） ----------
setTimeout(()=>{ document.getElementById('splash').classList.add('hide'); }, 550);

// ---------- 認証ガード ----------
// このページに直接来た場合でもログイン状態を確認し、未ログインならホームへ戻す
let CURRENT_UID = null;
let CURRENT_USER_NAME = '';
let CURRENT_IS_CORE = false;
let CURRENT_IS_TEACHER = false;

// コアメンバー・先生かどうか（予定の削除・「当日受付」の切り替えができる人）
function canManage(){ return CURRENT_IS_CORE || CURRENT_IS_TEACHER; }
// この予定を消せるか（コアメンバー・先生・作った本人）
function canDeleteEvent(e){
  if(!e || !CURRENT_UID) return false;
  return canManage() || (!!e.created_by && e.created_by === CURRENT_UID);
}

_supabase.auth.onAuthStateChange((event, session)=>{
  if(session && session.user){
    CURRENT_UID = session.user.id;
    _supabase.from('profiles').select('name,is_core_member,is_teacher').eq('id', CURRENT_UID).single().then(({data})=>{
      CURRENT_USER_NAME = data?.name || session.user.email || '';
      CURRENT_IS_CORE = !!data?.is_core_member;
      CURRENT_IS_TEACHER = !!data?.is_teacher;
      // プロフィールより先に詳細画面が開かれていた場合は、ボタンの表示を更新する
      const ov = document.getElementById('detail-overlay');
      if(currentDetailId && ov && ov.classList.contains('open')){
        const e = EVENTS.find(x=>x.id===currentDetailId);
        applyDetailPermissions(e);
        if(e) loadAttendances(currentDetailId, e);
      }
    });
  } else {
    location.href = 'index.html';
  }
});

// ---------- 状態 ----------
const MONTH_NAMES = ["1月","2月","3月","4月","5月","6月","7月","8月","9月","10月","11月","12月"];

// ---------- カテゴリと色 ----------
// 色を変えたい時・カテゴリを増やしたい時は、この5行を書き換えるだけでOK。
// key は Supabase に保存される文字なので、あとから変えると過去の予定は「その他」扱いになります。
const CATEGORIES = [
  { key:'BASIC',    label:'BASIC',    color:'#E8A020' }, // オレンジ
  { key:'ADVANCED', label:'ADVANCED', color:'#E0606A' }, // 赤
  { key:'他大',     label:'他大',     color:'#6FA8E0' }, // 青
  { key:'自主練',   label:'自主練',   color:'#7AC88C' }, // 緑
  { key:'その他',   label:'その他',   color:'#9B8FD0' }, // 紫
];
const DEFAULT_CATEGORY = 'その他';

// イベントからカテゴリ情報（色など）を取り出す。未設定なら「その他」扱い。
function catOf(e){
  return CATEGORIES.find(c => c.key === (e && e.category)) ||
         CATEGORIES.find(c => c.key === DEFAULT_CATEGORY) ||
         CATEGORIES[CATEGORIES.length - 1];
}
// 色を薄くする（#E8A020 + "1A" → 10%くらいの薄い色）
function tint(hex, aa){ return hex + aa; }
let viewYear, viewMonth; // 0-indexed month
let EVENTS = []; // 全イベント {id,title,event_date,event_time,location,description,created_by,created_by_name,capacity}
let selectedDateStr = null;
let currentDetailId = null;
let editingId = null;
let _calBadgeMap = {}; // user_id -> {is_teacher, is_core_member, is_certified}
let _calRegionalMap = {}; // user_id -> true（地域枠・県民枠）/ false
let _calYearMap = {};     // user_id -> 学年の数字（profiles.year）/ null

// 出席者一覧の学年ごとの色（profiles.year の数字 → 表示名と色）
// 色を変えたいときはここだけ直せばOK
const YEAR_COLORS = {
  1:  { label:'1年',      color:'#64B5F6' }, // 青
  2:  { label:'2年',      color:'#81C784' }, // 緑
  3:  { label:'3年',      color:'#FFD54F' }, // 黄
  4:  { label:'4年',      color:'#FF8A65' }, // 朱
  5:  { label:'5年',      color:'#BA68C8' }, // 紫
  6:  { label:'6年',      color:'#F06292' }, // ピンク
  9:  { label:'研修医1年目', color:'#A1887F' }, // 茶
  10: { label:'研修医2年目', color:'#BCAAA4' }, // 薄茶
  7:  { label:'先生',     color:'#E8A020' }, // オレンジ（K-PICSの色）
  8:  { label:'その他',   color:'#9E9E9E' }  // 灰
};
const YEAR_ORDER = [1,2,3,4,5,6,9,10,7,8];
function yearStyle(userId){
  if(!(userId in _calYearMap)) return null; // まだ学年を取れていない（SQL未実行など）→ 今まで通りの色
  const y = _calYearMap[userId];
  return YEAR_COLORS[y] || { label:'未設定', color:'#777777' };
}

// 出席一覧の「地域・県民」の印の見た目（calendar.html を触らずに済むよう、ここで追加）
(function(){
  const st = document.createElement('style');
  st.textContent =
    '.att-reg{display:inline-block;margin-left:6px;font-size:9.5px;font-weight:800;padding:1px 6px;border-radius:999px;' +
    'color:#4FC3C7;background:rgba(79,195,199,.12);border:1px solid rgba(79,195,199,.45);vertical-align:1px;}' +
    '.att-reg-sum{width:100%;font-size:11px;color:var(--text-muted);margin-top:4px;}' +
    '.att-reg-sum b{color:#4FC3C7;}' +
    // 学年の色分け
    '.att-chip.you{box-shadow:0 0 0 1px currentColor;}' +
    '.att-year-legend{width:100%;display:flex;flex-wrap:wrap;gap:4px 12px;font-size:10.5px;color:var(--text-muted);margin-top:6px;}' +
    '.att-year-legend span{display:inline-flex;align-items:center;gap:4px;}' +
    '.att-year-legend i{width:8px;height:8px;border-radius:50%;display:inline-block;}' +
    // 「当日受付」まわり
    '.att-sameday-note{font-size:11.5px;font-weight:700;color:#7AC88C;background:rgba(122,200,140,.10);' +
    'border:1px solid rgba(122,200,140,.35);border-radius:8px;padding:7px 10px;margin-bottom:8px;text-align:center;}' +
    '.att-admin{margin-top:10px;padding:10px;border:1px dashed var(--border-light);border-radius:10px;}' +
    '.att-admin-cap{font-size:10.5px;color:var(--text-dim);margin-bottom:7px;}' +
    '.att-sameday-btn{width:100%;padding:10px;border-radius:9px;font-size:12.5px;font-weight:800;font-family:inherit;cursor:pointer;' +
    'background:var(--card);color:var(--orange);border:1px solid rgba(232,160,32,.5);}' +
    '.att-sameday-btn.on{background:rgba(122,200,140,.12);color:#7AC88C;border-color:rgba(122,200,140,.5);}' +
    '.att-sameday-btn:disabled{opacity:.55;cursor:default;}';
  document.head.appendChild(st);
})();

const today = new Date();
viewYear = today.getFullYear();
viewMonth = today.getMonth();

function pad2(n){ return String(n).padStart(2,'0'); }
function dateStr(y,m,d){ return `${y}-${pad2(m+1)}-${pad2(d)}`; }
function todayStr(){ const t=new Date(); return dateStr(t.getFullYear(),t.getMonth(),t.getDate()); }

// ---------- データ取得 ----------
async function loadEvents(){
  const {data, error} = await _supabase.from('events').select('*').order('event_date',{ascending:true});
  if(error){
    console.error(error);
    document.getElementById('agenda-list').innerHTML = `<div class="empty-state">読み込みに失敗しました<br>${escapeHtml(error.message)}</div>`;
    return;
  }
  EVENTS = data || [];
  renderCalendar();
  renderAgenda();
}

// ---------- カレンダー描画 ----------
function renderCalendar(){
  document.getElementById('month-label').textContent = `${viewYear} ${MONTH_NAMES[viewMonth]}`;
  const grid = document.getElementById('cal-grid');
  grid.innerHTML = '';

  const firstDow = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth+1, 0).getDate();
  const tStr = todayStr();

  for(let i=0;i<firstDow;i++){
    const empty = document.createElement('div');
    empty.className = 'cal-cell empty';
    grid.appendChild(empty);
  }

  for(let d=1; d<=daysInMonth; d++){
    const ds = dateStr(viewYear, viewMonth, d);
    const dayEvents = EVENTS.filter(e=>e.event_date===ds);
    const cell = document.createElement('div');
    cell.className = 'cal-cell';
    if(ds===tStr) cell.classList.add('today');
    if(ds===selectedDateStr) cell.classList.add('selected');
    cell.onclick = ()=>selectDate(ds);

    let inner = `<div class="cal-daynum">${d}</div>`;
    if(dayEvents.length){
      const shown = dayEvents.slice(0,2);
      inner += shown.map(e=>{
        const c = catOf(e);
        return `<div class="cal-evt-mini" style="color:${c.color};background:${tint(c.color,'1F')};">${escapeHtml(e.title)}</div>`;
      }).join('');
      if(dayEvents.length>2){
        inner += `<div class="cal-evt-mini" style="color:var(--text-muted);background:rgba(255,255,255,.05);">+${dayEvents.length-2}件</div>`;
      }
    }
    cell.innerHTML = inner;
    grid.appendChild(cell);
  }
}

function selectDate(ds){
  selectedDateStr = (selectedDateStr===ds) ? null : ds;
  renderCalendar();
  renderAgenda();
}

function changeMonth(delta){
  viewMonth += delta;
  if(viewMonth<0){ viewMonth=11; viewYear--; }
  if(viewMonth>11){ viewMonth=0; viewYear++; }
  renderCalendar();
}
function goToday(){
  viewYear = today.getFullYear();
  viewMonth = today.getMonth();
  selectedDateStr = todayStr();
  renderCalendar();
  renderAgenda();
}

// ---------- アジェンダ描画 ----------
function renderAgenda(){
  const label = document.getElementById('agenda-label');
  const list = document.getElementById('agenda-list');

  let items;
  if(selectedDateStr){
    label.textContent = formatDateLabel(selectedDateStr) + ' の予定';
    items = EVENTS.filter(e=>e.event_date===selectedDateStr);
  } else {
    label.textContent = '今後の予定';
    const tStr = todayStr();
    items = EVENTS.filter(e=>e.event_date>=tStr).slice(0,20);
  }

  if(!items.length){
    list.innerHTML = `<div class="empty-state">予定はまだありません<br>右下の + ボタンから追加できます</div>`;
    return;
  }

  list.innerHTML = items.map(e=>{
    const d = new Date(e.event_date+'T00:00:00');
    const c = catOf(e);
    return `
    <div class="evt-card" onclick="openDetail('${e.id}')" style="border-left:3px solid ${c.color};">
      <div class="evt-date-chip" style="background:${tint(c.color,'1F')};">
        <div class="d" style="color:${c.color};">${d.getDate()}</div>
        <div class="m" style="color:${c.color};">${MONTH_NAMES[d.getMonth()]}</div>
      </div>
      <div class="evt-body">
        <div class="evt-title">${escapeHtml(e.title)}<span class="evt-cat-badge" style="color:${c.color};background:${tint(c.color,'1F')};">${escapeHtml(c.label)}</span></div>
        <div class="evt-meta">
          ${e.event_time ? `<div class="evt-meta-item">🕐 ${escapeHtml(e.event_time)}</div>` : ''}
          ${e.location ? `<div class="evt-meta-item">📍 ${escapeHtml(e.location)}</div>` : ''}
        </div>
      </div>
    </div>`;
  }).join('');
}

function formatDateLabel(ds){
  const d = new Date(ds+'T00:00:00');
  const dow = ['日','月','火','水','木','金','土'][d.getDay()];
  return `${d.getMonth()+1}/${d.getDate()}（${dow}）`;
}

function escapeHtml(s){
  if(!s) return '';
  return s.replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ---------- 書きかけの感想を保存する（30分無操作の自動ログアウトで消えないように） ----------
function saveDraft(key, text){
  try{
    if(text && text.trim()) localStorage.setItem(key, text);
    else localStorage.removeItem(key);
  }catch(e){}
}
function loadDraft(key){
  try{ return localStorage.getItem(key) || ''; }catch(e){ return ''; }
}
function clearDraft(key){
  try{ localStorage.removeItem(key); }catch(e){}
}
function bindDraftAutosave(textareaEl, key){
  if(!textareaEl || textareaEl.dataset.draftBound) return;
  textareaEl.dataset.draftBound = '1';
  textareaEl.addEventListener('input', () => saveDraft(key, textareaEl.value));
}
function restoreDraft(textareaEl, key){
  if(!textareaEl) return;
  const saved = loadDraft(key);
  if(saved) textareaEl.value = saved;
}

// ---------- 詳細モーダル ----------
function openDetail(id){
  const e = EVENTS.find(x=>x.id===id);
  if(!e) return;
  currentDetailId = id;
  document.getElementById('detail-title-h').textContent = e.title;
  const d = new Date(e.event_date+'T00:00:00');
  const dow = ['日','月','火','水','木','金','土'][d.getDay()];
  const cat = catOf(e);
  document.getElementById('detail-body').innerHTML = `
    <div class="detail-cat-chip" style="color:${cat.color};background:${tint(cat.color,'1F')};border:1px solid ${tint(cat.color,'55')};">${escapeHtml(cat.label)}</div>
    <div class="detail-meta-row"><span class="ic">📅</span> ${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日（${dow}）</div>
    ${e.event_time ? `<div class="detail-meta-row"><span class="ic">🕐</span> ${escapeHtml(e.event_time)}</div>` : ''}
    ${e.location ? `<div class="detail-meta-row"><span class="ic">📍</span> ${escapeHtml(e.location)}</div>` : ''}
    ${e.capacity ? `<div class="detail-meta-row"><span class="ic">👥</span> 定員 ${e.capacity}人</div>` : ''}
    ${e.description ? `<div class="detail-desc">${escapeHtml(e.description)}</div>` : ''}
    ${e.created_by_name ? `<div class="detail-created">登録: ${escapeHtml(e.created_by_name)}</div>` : ''}
    <div class="att-section">
      <div class="att-head">
        <div class="att-label">出席</div>
        <div class="att-count" id="att-count-${id}"></div>
      </div>
      <div id="att-action-${id}"></div>
      <div class="att-list" id="att-list-${id}"><div class="att-empty">読み込み中...</div></div>
    </div>
    <div class="imp-section">
      <div class="imp-label">感想・学んだこと</div>
      <div class="imp-list" id="imp-list-${id}">
        <div class="empty-state" style="padding:14px 0;">読み込み中...</div>
      </div>
      <div class="imp-form">
        <div class="imp-input-row">
          <textarea class="imp-input" id="imp-input-${id}" rows="1" placeholder="どんなイベントだったか、学んだことを書いてみよう"></textarea>
          <button class="imp-send" onclick="submitImpression('${id}')" aria-label="送信">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/></svg>
          </button>
        </div>
        <label class="imp-anon-toggle">
          <input type="checkbox" id="imp-anon-${id}" style="accent-color:var(--orange);">
          匿名で投稿する
        </label>
      </div>
    </div>
  `;
  applyDetailPermissions(e);
  document.getElementById('detail-overlay').classList.add('open');
  loadImpressions(id);
  loadAttendances(id, e);

  // 書きかけの感想があれば復元する
  const impInputEl = document.getElementById('imp-input-'+id);
  bindDraftAutosave(impInputEl, 'kpics_draft_impression_'+id);
  restoreDraft(impInputEl, 'kpics_draft_impression_'+id);
}

// 削除ボタンは、消せる人（コアメンバー・先生・作った本人）にだけ見せる
function applyDetailPermissions(e){
  const btn = document.getElementById('detail-del-btn');
  if(btn) btn.style.display = canDeleteEvent(e) ? '' : 'none';
}

// ---------- イベント出席（出席のみ・前日締切／コア・先生が「当日受付」をONにすると当日もOK・定員制） ----------
// その日の受付が開いているか
function isAttendanceOpen(event){
  const t = todayStr();
  if(t < event.event_date) return true;                        // 前日まではいつでもOK
  if(t === event.event_date && event.same_day_open) return true; // 当日は「当日受付」がONのときだけ
  return false;
}

async function loadAttendances(eventId, event){
  // 「当日受付」は他の人があとから切り替えることがあるので、毎回最新を取り直す
  const [att, ev] = await Promise.all([
    _supabase.from('event_attendances').select('*').eq('event_id', eventId).order('created_at', {ascending:true}),
    _supabase.from('events').select('same_day_open').eq('id', eventId).maybeSingle()
  ]);
  if(!ev.error && ev.data) event.same_day_open = !!ev.data.same_day_open;
  const {data, error} = att;
  if(error){
    const listEl = document.getElementById('att-list-'+eventId);
    if(listEl) listEl.innerHTML = `<div class="att-empty">出席情報の読み込みに失敗しました</div>`;
    return;
  }
  const ids = (data || []).map(r => r.user_id);
  await Promise.all([ensureRegionalCal(ids), ensureYearsCal(ids)]);
  renderAttendance(eventId, event, data || []);
}

// 出席者の学年を Supabase から取ってくる（get_member_years 関数を使う）
// 関数がまだ無いときは色分けせず、今まで通りの表示になる
async function ensureYearsCal(userIds){
  const need = [...new Set(userIds)].filter(id => id && !(id in _calYearMap));
  if(need.length === 0) return;
  const {data, error} = await _supabase.rpc('get_member_years', { ids: need });
  if(error){ console.error('学年の取得エラー（get_member_years は作成済み？）', error); return; }
  need.forEach(id => { _calYearMap[id] = null; });
  (data || []).forEach(p => {
    const y = parseInt(p.year, 10);
    _calYearMap[p.id] = isNaN(y) ? null : y;
  });
}

// 出席者が地域枠・県民枠かどうかを Supabase から取ってくる（get_regional_flags 関数を使う）
async function ensureRegionalCal(userIds){
  const need = [...new Set(userIds)].filter(id => id && !(id in _calRegionalMap));
  if(need.length === 0) return;
  const {data, error} = await _supabase.rpc('get_regional_flags', { ids: need });
  if(error){ console.error('地域枠・県民枠の取得エラー', error); return; }
  need.forEach(id => { _calRegionalMap[id] = false; });
  (data || []).forEach(p => { _calRegionalMap[p.id] = !!p.is_regional; });
}

function renderAttendance(eventId, event, rows){
  const countEl  = document.getElementById('att-count-'+eventId);
  const actionEl = document.getElementById('att-action-'+eventId);
  const listEl   = document.getElementById('att-list-'+eventId);
  if(!countEl || !actionEl || !listEl) return;

  const eventDate = event.event_date;
  const capacity = event.capacity ? Number(event.capacity) : null;
  const amAttending = rows.some(r => r.user_id === CURRENT_UID);
  const tStr = todayStr();
  const isToday = tStr === eventDate;
  const isOpen = isAttendanceOpen(event); // 前日まで受付（当日は「当日受付」ONのときだけ）
  const isFull = capacity !== null && rows.length >= capacity;

  if(capacity !== null){
    countEl.textContent = `${rows.length}/${capacity}人`;
    countEl.classList.toggle('full', isFull);
  } else {
    countEl.textContent = rows.length ? `${rows.length}人が出席予定` : '';
    countEl.classList.remove('full');
  }

  let actionHtml = '';
  if(!isOpen){
    actionHtml = `<div class="att-closed">出席の受付は締め切りました（前日締切）${amAttending ? '<span class="att-you">あなたは出席予定です</span>' : ''}</div>`;
  } else {
    if(isToday) actionHtml += `<div class="att-sameday-note">本日は当日受付中です</div>`;
    if(amAttending){
      actionHtml += `<button class="att-btn leave" onclick="toggleAttendance('${eventId}')">出席をとりやめる</button>`;
    } else if(isFull){
      actionHtml += `<button class="att-btn full" disabled>満席（定員${capacity}人に達しました）</button>`;
    } else {
      actionHtml += `<button class="att-btn join" onclick="toggleAttendance('${eventId}')">出席する</button>`;
    }
  }
  // コアメンバー・先生だけに見える「当日」ボタン（イベント当日まで表示）
  if(canManage() && tStr <= eventDate){
    const on = !!event.same_day_open;
    actionHtml += `
      <div class="att-admin">
        <div class="att-admin-cap">🔑 コアメンバー・先生だけに表示されています</div>
        <button class="att-sameday-btn ${on ? 'on' : ''}" id="sameday-btn-${eventId}" onclick="toggleSameDay('${eventId}')">
          ${on ? '✓ 当日受付：ON（タップでOFFにする）' : '当日も出席登録を受け付ける'}
        </button>
      </div>`;
  }
  actionEl.innerHTML = actionHtml;

  if(rows.length === 0){
    listEl.innerHTML = `<div class="att-empty">まだ出席予定の人はいません</div>`;
  } else {
    const regCount = rows.filter(r => _calRegionalMap[r.user_id] === true).length;
    listEl.innerHTML = rows.map(r => {
      const you = r.user_id === CURRENT_UID;
      const name = r.user_name || '部員';
      const reg = _calRegionalMap[r.user_id] === true;
      const ys = yearStyle(r.user_id);
      const style = ys ? ` style="color:${ys.color};background:${tint(ys.color,'1F')};border-color:${tint(ys.color,'73')};"` : '';
      const title = ys ? ` title="${ys.label}"` : '';
      return `<div class="att-chip ${you ? 'you' : ''}"${style}${title}>${escapeHtml(name)}${you ? '（あなた）' : ''}${reg ? '<span class="att-reg">地域・県民</span>' : ''}</div>`;
    }).join('') +
    yearLegendHtml(rows) +
    `<div class="att-reg-sum">${regCount ? `地域枠・県民枠の人：<b>${regCount}人</b>` : '地域枠・県民枠の人：まだいません'}</div>`;
  }
}

// 出席者一覧の下に出す「学年の色の見本」（出席している学年だけ・人数つき）
function yearLegendHtml(rows){
  const counts = {};
  let any = false;
  rows.forEach(r => {
    if(!(r.user_id in _calYearMap)) return;
    any = true;
    const y = _calYearMap[r.user_id];
    const key = (y in YEAR_COLORS) ? y : 'none';
    counts[key] = (counts[key] || 0) + 1;
  });
  if(!any) return '';
  const keys = YEAR_ORDER.filter(y => counts[y]);
  if(counts.none) keys.push('none');
  const items = keys.map(k => {
    const ys = (k === 'none') ? { label:'未設定', color:'#777777' } : YEAR_COLORS[k];
    return `<span><i style="background:${ys.color};"></i>${ys.label} ${counts[k]}人</span>`;
  }).join('');
  return `<div class="att-year-legend">${items}</div>`;
}

async function toggleAttendance(eventId){
  if(!CURRENT_UID){ location.href = 'index.html'; return; }
  const event = EVENTS.find(x=>x.id===eventId);
  if(!event) return;
  const eventDate = event.event_date;
  const capacity = event.capacity ? Number(event.capacity) : null;

  // 最新の「当日受付」の状態を取り直してから判定する
  const {data:fresh} = await _supabase.from('events').select('same_day_open').eq('id', eventId).maybeSingle();
  if(fresh) event.same_day_open = !!fresh.same_day_open;
  if(!isAttendanceOpen(event)){
    alert('出席の受付は締め切られています（前日締切）。');
    await loadAttendances(eventId, event);
    return;
  }

  const {data:existing, error:selErr} = await _supabase
    .from('event_attendances')
    .select('id')
    .eq('event_id', eventId)
    .eq('user_id', CURRENT_UID)
    .maybeSingle();
  if(selErr){ alert('出席状態の確認に失敗しました: ' + selErr.message); return; }

  if(existing){
    const {error} = await _supabase.from('event_attendances').delete().eq('id', existing.id);
    if(error){ alert('取り消しに失敗しました: ' + error.message); return; }
  } else {
    // 定員チェック（他の人と同時に登録される可能性があるので、登録直前に最新の人数を数え直す）
    if(capacity !== null){
      const {count, error:cntErr} = await _supabase
        .from('event_attendances')
        .select('id', {count:'exact', head:true})
        .eq('event_id', eventId);
      if(cntErr){ alert('出席人数の確認に失敗しました: ' + cntErr.message); return; }
      if((count || 0) >= capacity){
        alert('ちょうど定員に達してしまいました。満席です。');
        await loadAttendances(eventId, event);
        return;
      }
    }
    const {error} = await _supabase.from('event_attendances').insert({
      event_id: eventId,
      user_id: CURRENT_UID,
      user_name: CURRENT_USER_NAME || '部員'
    });
    if(error){ alert('出席登録に失敗しました: ' + error.message); return; }
  }
  await loadAttendances(eventId, event);
}

// 「当日」ボタン：その予定だけ、当日でも出席登録できるようにする（もう一度押すと元に戻る）
async function toggleSameDay(eventId){
  if(!canManage()) return;
  const event = EVENTS.find(x=>x.id===eventId);
  if(!event) return;
  const next = !event.same_day_open;
  const btn = document.getElementById('sameday-btn-'+eventId);
  if(btn) btn.disabled = true;
  const {data, error} = await _supabase.from('events').update({same_day_open: next}).eq('id', eventId).select('id');
  if(error){
    const m = String(error.message || '');
    alert(/same_day_open/.test(m) && /column|schema/i.test(m)
      ? 'Supabaseに「same_day_open」の列がまだありません。お渡ししたSQLを実行してください。'
      : '切り替えに失敗しました: ' + m);
    if(btn) btn.disabled = false;
    return;
  }
  if(!data || !data.length){
    alert('切り替えできませんでした（権限がない可能性があります）。');
    if(btn) btn.disabled = false;
    return;
  }
  event.same_day_open = next;
  await loadAttendances(eventId, event);
}

// ---------- イベントの感想 ----------
async function ensureBadgesCal(userIds){
  const need = [...new Set(userIds)].filter(id => id && !(id in _calBadgeMap));
  if(need.length === 0) return;
  const {data, error} = await _supabase.rpc('get_badges', { ids: need });
  if(error){ console.error('バッジ取得エラー', error); return; }
  (data || []).forEach(p => { _calBadgeMap[p.id] = p; });
}

function getImpBadgesHtml(userId, isAnonymous){
  if(isAnonymous) return '';
  const b = _calBadgeMap[userId];
  if(!b) return '';
  let html = '';
  if(b.is_teacher)     html += `<span class="imp-badge b-teacher">先生</span>`;
  if(b.is_core_member) html += `<span class="imp-badge b-core">コア</span>`;
  if(b.is_certified)   html += `<span class="imp-badge b-certified">認定</span>`;
  return html ? `<span class="imp-badges">${html}</span>` : '';
}

async function loadImpressions(eventId){
  const listEl = document.getElementById('imp-list-'+eventId);
  if(!listEl) return;
  const {data, error} = await _supabase
    .from('event_impressions')
    .select('*')
    .eq('event_id', eventId)
    .order('created_at', {ascending:true});

  if(error){
    listEl.innerHTML = `<div class="empty-state" style="padding:10px 0;">感想の読み込みに失敗しました</div>`;
    return;
  }
  await ensureBadgesCal((data || []).map(r => r.user_id));
  renderImpressions(eventId, data || []);
}

function renderImpressions(eventId, impressions){
  const listEl = document.getElementById('imp-list-'+eventId);
  if(!listEl) return;
  if(impressions.length === 0){
    listEl.innerHTML = `<div style="font-size:11.5px;color:var(--text-dim);padding:2px 0 4px;">まだ感想・学びの記録はありません</div>`;
    return;
  }
  listEl.innerHTML = impressions.map(imp => {
    const name = imp.is_anonymous ? '匿名' : (imp.author_name || '部員');
    const anonClass = imp.is_anonymous ? 'anon' : '';
    const badgesHtml = getImpBadgesHtml(imp.user_id, imp.is_anonymous);
    const isOwn = imp.user_id === CURRENT_UID;
    const canDel = isOwn || CURRENT_IS_CORE;
    const editBtnHtml = isOwn
      ? `<button class="imp-delete" onclick="startEditImpression('${eventId}','${imp.id}')">編集</button>`
      : '';
    const delBtnHtml = canDel
      ? `<button class="imp-delete" onclick="deleteImpression('${eventId}','${imp.id}')">削除</button>`
      : '';
    return `
      <div class="imp-item" data-imp-id="${imp.id}">
        <div class="imp-head">
          <div class="imp-author ${anonClass}">${escapeHtml(name)}</div>
          ${badgesHtml}
          <div class="imp-time">${formatImpTime(imp.created_at)}</div>
          ${editBtnHtml}
          ${delBtnHtml}
        </div>
        <div class="imp-text" id="imp-text-${imp.id}">${escapeHtml(imp.content)}</div>
      </div>
    `;
  }).join('');
}

// ---------- 感想の編集（自分の感想のみ） ----------
function startEditImpression(eventId, impId){
  const textEl = document.getElementById('imp-text-'+impId);
  if(!textEl) return;
  const currentContent = textEl.textContent;
  textEl.innerHTML = `
    <textarea class="imp-input" id="imp-edit-input-${impId}" rows="2" style="width:100%;margin-bottom:8px;">${escapeHtml(currentContent)}</textarea>
    <div style="display:flex;gap:8px;">
      <button class="btn btn-primary" style="padding:8px;font-size:12px;" onclick="saveEditImpression('${eventId}','${impId}')">保存する</button>
      <button class="btn-ghost" style="padding:8px 12px;font-size:12px;" onclick="loadImpressions('${eventId}')">キャンセル</button>
    </div>
  `;
}

async function saveEditImpression(eventId, impId){
  const input = document.getElementById('imp-edit-input-'+impId);
  const content = input.value.trim();
  if(!content) return;
  const {error} = await _supabase.from('event_impressions').update({content}).eq('id', impId);
  if(error){ alert('更新に失敗しました: ' + error.message); return; }
  await loadImpressions(eventId);
}

async function submitImpression(eventId){
  const input = document.getElementById('imp-input-'+eventId);
  const anonCheckbox = document.getElementById('imp-anon-'+eventId);
  const content = input.value.trim();
  if(!content) return;

  const isAnon = anonCheckbox.checked;
  const {error} = await _supabase.from('event_impressions').insert({
    event_id: eventId,
    user_id: CURRENT_UID,
    is_anonymous: isAnon,
    author_name: isAnon ? null : CURRENT_USER_NAME,
    content: content
  });

  if(error){
    alert('感想の投稿に失敗しました: ' + error.message);
    return;
  }
  input.value = '';
  clearDraft('kpics_draft_impression_'+eventId);
  await loadImpressions(eventId);
}

async function deleteImpression(eventId, impId){
  if(!confirm('この感想を削除しますか？')) return;
  const {error} = await _supabase.from('event_impressions').delete().eq('id', impId);
  if(error){ alert('削除に失敗しました: ' + error.message); return; }
  await loadImpressions(eventId);
}

function formatImpTime(isoString){
  if(!isoString) return '';
  const date = new Date(isoString);
  const now = new Date();
  const diffMs = now - date;
  const diffMin = Math.floor(diffMs / 60000);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);
  if(diffMin < 1) return 'たった今';
  if(diffMin < 60) return `${diffMin}分前`;
  if(diffHour < 24) return `${diffHour}時間前`;
  if(diffDay < 7) return `${diffDay}日前`;
  return `${date.getMonth()+1}/${date.getDate()}`;
}

function closeModal(id){
  document.getElementById(id).classList.remove('open');
}
function closeOnOverlay(ev, id){
  if(ev.target.id===id) closeModal(id);
}

// ---------- 追加・編集モーダル ----------
// いま選ばれているカテゴリ（モーダルの中だけで使う）
let formCategory = DEFAULT_CATEGORY;

// カテゴリ選択ボタンを作る（最初に1回だけ）
function renderCategoryPicker(){
  const box = document.getElementById('f-category');
  if(!box) return;
  box.innerHTML = CATEGORIES.map(c =>
    `<button type="button" class="cat-opt" data-cat="${escapeHtml(c.key)}">${escapeHtml(c.label)}</button>`
  ).join('');
  box.querySelectorAll('.cat-opt').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      formCategory = btn.dataset.cat;
      applyCategoryPicker();
    });
  });
  applyCategoryPicker();
}

// 選ばれているボタンだけ色を塗る
function applyCategoryPicker(){
  const box = document.getElementById('f-category');
  if(!box) return;
  box.querySelectorAll('.cat-opt').forEach(btn=>{
    const c = CATEGORIES.find(x => x.key === btn.dataset.cat);
    if(btn.dataset.cat === formCategory){
      btn.style.background  = c.color;
      btn.style.borderColor = c.color;
      btn.style.color       = '#0C0C0C';
    } else {
      btn.style.background  = '';
      btn.style.borderColor = '';
      btn.style.color       = '';
    }
  });
}

// カレンダー下の凡例（色の説明）を作る
function renderLegend(){
  const el = document.getElementById('cal-legend');
  if(!el) return;
  el.innerHTML = CATEGORIES.map(c =>
    `<div class="cal-legend-item"><span class="cal-legend-dot" style="background:${c.color};"></span>${escapeHtml(c.label)}</div>`
  ).join('');
}

function openCreateModal(){
  editingId = null;
  document.getElementById('form-title-h').textContent = 'イベントを追加';
  document.getElementById('f-title').value = '';
  formCategory = DEFAULT_CATEGORY;
  applyCategoryPicker();
  document.getElementById('f-date').value = selectedDateStr || todayStr();
  document.getElementById('f-time').value = '';
  document.getElementById('f-location').value = '';
  document.getElementById('f-capacity').value = '';
  document.getElementById('f-desc').value = '';
  document.getElementById('form-error').classList.remove('show');
  document.getElementById('form-submit-btn').textContent = '保存する';
  document.getElementById('form-overlay').classList.add('open');
}

function openEditModal(id){
  const e = EVENTS.find(x=>x.id===id);
  if(!e) return;
  closeModal('detail-overlay');
  editingId = id;
  document.getElementById('form-title-h').textContent = 'イベントを編集';
  document.getElementById('f-title').value = e.title || '';
  formCategory = catOf(e).key;
  applyCategoryPicker();
  document.getElementById('f-date').value = e.event_date || '';
  document.getElementById('f-time').value = e.event_time || '';
  document.getElementById('f-location').value = e.location || '';
  document.getElementById('f-capacity').value = e.capacity != null ? e.capacity : '';
  document.getElementById('f-desc').value = e.description || '';
  document.getElementById('form-error').classList.remove('show');
  document.getElementById('form-submit-btn').textContent = '更新する';
  document.getElementById('form-overlay').classList.add('open');
}

async function submitForm(){
  const title = document.getElementById('f-title').value.trim();
  const date = document.getElementById('f-date').value;
  const time = document.getElementById('f-time').value.trim();
  const location = document.getElementById('f-location').value.trim();
  const capacityRaw = document.getElementById('f-capacity').value.trim();
  const desc = document.getElementById('f-desc').value.trim();
  const errEl = document.getElementById('form-error');
  const btn = document.getElementById('form-submit-btn');
  errEl.classList.remove('show');

  if(!title || !date){
    errEl.textContent = 'イベント名と日付は必須です';
    errEl.classList.add('show');
    return;
  }

  let capacity = null;
  if(capacityRaw !== ''){
    capacity = parseInt(capacityRaw, 10);
    if(!Number.isFinite(capacity) || capacity < 1){
      errEl.textContent = '定員は1以上の数字で入力してください（空欄なら人数制限なし）';
      errEl.classList.add('show');
      return;
    }
  }

  btn.disabled = true; btn.textContent = '保存中...';

  const payload = {
    title, event_date: date, event_time: time || null,
    location: location || null, description: desc || null,
    category: formCategory || DEFAULT_CATEGORY,
    capacity: capacity,
  };

  let error;
  if(editingId){
    ({error} = await _supabase.from('events').update(payload).eq('id', editingId));
  } else {
    payload.created_by = CURRENT_UID;
    payload.created_by_name = CURRENT_USER_NAME;
    ({error} = await _supabase.from('events').insert(payload));
  }

  btn.disabled = false; btn.textContent = editingId ? '更新する' : '保存する';

  if(error){
    errEl.textContent = '保存に失敗しました: ' + error.message;
    errEl.classList.add('show');
    return;
  }

  closeModal('form-overlay');
  await loadEvents();
}

async function confirmDelete(id){
  const e = EVENTS.find(x=>x.id===id);
  if(!canDeleteEvent(e)){
    alert('予定を削除できるのは、作成した本人・コアメンバー・先生だけです。');
    return;
  }
  if(!confirm('このイベントを削除しますか？この操作は取り消せません。')) return;
  const {data, error} = await _supabase.from('events').delete().eq('id', id).select('id');
  if(error){ alert('削除に失敗しました: '+error.message); return; }
  if(!data || !data.length){ alert('削除できませんでした（権限がない可能性があります）。'); return; }
  closeModal('detail-overlay');
  await loadEvents();
}

// ---------- 初期化 ----------
selectedDateStr = null;
renderLegend();
renderCategoryPicker();
loadEvents();
