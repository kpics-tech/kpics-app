// ================================================================
// K-PICS 質問タブ ロジック
// ================================================================
// テーブル構成（Supabase側で作成する想定）：
//   questions        : id, user_id, is_anonymous, content, created_at, kind（question=質問 / idea=アイデア）
//   question_replies : id, question_id, user_id, is_anonymous, content, created_at
//   profiles         : id, name, role, is_teacher, is_core_member, is_certified
//
// 名前の表示ルール：
//   is_anonymous = true  → 「匿名」と表示（バッジも非表示）
//   is_anonymous = false → profilesテーブルのnameを表示（バッジも表示）
//
// 削除ルール：
//   ・自分の投稿・コメントは本人がいつでも削除できる
//   ・コアメンバー（is_core_member）は、誰の投稿・コメントでも削除できる

let _myName = '';
let _myIsCore = false;
let _questionsCache = []; // 取得した質問をキャッシュしておく（コメント開閉時の再取得を避けるため）
const QUESTIONS_PAGE_SIZE = 20; // 一度に読み込む質問の件数
let _questionsHasMore = true; // まだ読み込んでいない古い質問が残っているか
let _questionsLoadingMore = false; // 「もっと見る」の連打防止
let _badgeMap = {}; // user_id -> {is_teacher, is_core_member, is_certified}（取得済みバッジのキャッシュ）
let _qImageUrlMap = {}; // storage_path -> signed url（質問添付画像）
let _postImageFiles = []; // 投稿モーダルで選択中の画像ファイル（最大2枚）
let _qReplyMeta = {}; // question_id -> 現在のコメント件数（未読バッジの判定に使う）

// ---------- 質問／アイデアの切り替え ----------
// 投稿は同じ questions テーブルに入り、kind 列で見分ける。
// kind 列がまだ無い（questions_kind.sql 未実行）ときは、切り替えを出さず従来どおり動く。
const KIND_TEXT = {
  question: {
    intro: 'ふとした疑問を気軽に投稿できる場所です。<strong>匿名・実名</strong>どちらでも投稿できます。コメントで返信し合いましょう。自分の投稿・コメントはいつでも削除できます。',
    title: '質問を投稿', label: '質問の内容', noun: '質問',
    placeholder: '気になったこと、分からないことを書いてみよう',
    empty: 'まだ質問がありません。<br>右下の＋ボタンから最初の質問を投稿してみましょう。',
    draft: 'kpics_draft_question'
  },
  idea: {
    intro: '<strong>「こんなセミナー・企画があったら嬉しい」「こんなことをやってみたい」</strong>など、K-PICSをもっと良くするアイデアを集める場所です。思いつきの一言でも大歓迎。<strong>匿名・実名</strong>どちらでも投稿できます。いいなと思ったら、リアクションやコメントで応援しましょう。',
    title: 'アイデアを投稿', label: 'アイデアの内容', noun: 'アイデア',
    placeholder: '例：〇〇のセミナーを受けてみたい／こんな企画をやってみたい／アプリにこんな機能がほしい',
    empty: 'まだアイデアがありません。<br>右下の＋ボタンから最初のアイデアを投稿してみましょう。',
    draft: 'kpics_draft_idea'
  }
};
let _kind = location.hash === '#idea' ? 'idea' : 'question'; // 今開いているほう
let _kindOK = true;   // kind 列があるか
let _loadSeq = 0;     // 読み込み中に切り替えたとき、古い結果を捨てるための番号

function isMissingKind(error){
  return !!error && (error.code === '42703' || error.code === 'PGRST204') && /kind/.test(error.message || '');
}
function applyKindUI(){
  const t = KIND_TEXT[_kind];
  const set = (id, fn) => { const el = document.getElementById(id); if(el) fn(el); };
  set('q-tabs', el => { el.hidden = !_kindOK; });
  set('q-intro', el => { el.innerHTML = t.intro; });
  set('q-fab', el => { el.title = t.title; el.setAttribute('aria-label', t.title); });
  set('post-title', el => { el.textContent = t.title; });
  set('post-label', el => { el.textContent = t.label; });
  set('post-content', el => { el.placeholder = t.placeholder; });
  document.querySelectorAll('.q-tab').forEach(b => {
    const on = b.dataset.kind === _kind;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
}
async function switchKind(kind){
  if(!_kindOK || kind === _kind || !KIND_TEXT[kind]) return;
  _kind = kind;
  history.replaceState(null, '', kind === 'idea' ? '#idea' : location.pathname + location.search);
  applyKindUI();
  _questionsCache = [];
  _questionsHasMore = false;
  document.getElementById('q-list').innerHTML = '<div class="empty-state">読み込み中...</div>';
  await loadQuestions();
}

// もう一方のタブに新しい投稿があれば、件数を赤い数字で出す（見た時刻はこの端末だけに保存）
const kindSeenKey = kind => 'kp_seen_' + kind;
function markKindSeen(kind){
  try{ localStorage.setItem(kindSeenKey(kind), new Date().toISOString()); }catch(e){}
  setKindBadge(kind, 0);
}
function setKindBadge(kind, n){
  const el = document.querySelector('.q-tab[data-kind="'+kind+'"] .q-tab-new');
  if(!el) return;
  el.hidden = !(n > 0);
  el.textContent = n > 9 ? '9+' : String(n || '');
}
async function refreshOtherKindBadge(){
  const other = _kind === 'idea' ? 'question' : 'idea';
  let seen = null;
  try{ seen = localStorage.getItem(kindSeenKey(other)); }catch(e){ return; }
  if(!seen){
    // 初めてのとき：質問は今までの分を数えない。アイデアは新設なので全部数える
    if(other === 'question'){ markKindSeen(other); return; }
    seen = '2000-01-01T00:00:00Z';
  }
  const {count, error} = await _supabase.from('questions')
    .select('id', {count:'exact', head:true})
    .eq('kind', other).gt('created_at', seen).neq('user_id', window.CURRENT_UID);
  if(!error && other !== _kind) setKindBadge(other, count || 0);
}

// ---------- 未読コメントの判定（「誰かが返信したのに気づかない」問題への対応） ----------
// コメント欄を開いて内容を見た時点の件数を端末に保存しておき、
// 現在の件数がそれより増えていれば「新着あり」として一覧にバッジ表示する。
const REPLY_SEEN_KEY = 'kpics_seen_replies_v1';
function getSeenCounts(){
  try{ return JSON.parse(localStorage.getItem(REPLY_SEEN_KEY) || '{}'); }
  catch(e){ return {}; }
}
function getSeenCount(qid){
  return getSeenCounts()[qid] || 0;
}
function setSeenCount(qid, count){
  try{
    const map = getSeenCounts();
    map[qid] = count;
    localStorage.setItem(REPLY_SEEN_KEY, JSON.stringify(map));
  }catch(e){ /* 保存に失敗しても致命的ではないので無視する */ }
}
// コメント欄を開いて見た質問について、未読バッジ・カード強調を解除する
function markRepliesSeen(qid){
  const count = _qReplyMeta[qid] || 0;
  setSeenCount(qid, count);
  const card = document.getElementById('qcard-'+qid);
  if(card) card.classList.remove('has-unread');
  const badge = document.getElementById('reply-badge-'+qid);
  if(badge){ badge.style.display = 'none'; badge.textContent = ''; }
}

// ---------- 書きかけの下書きを保存する（30分無操作の自動ログアウトで消えないように） ----------
// 画像は保存できないので文章だけが対象。ページを再読み込みしても、
// 同じ入力欄をもう一度開いたときに自動で文章が戻ってくる。
function saveDraft(key, text){
  try{
    if(text && text.trim()){
      localStorage.setItem(key, text);
    } else {
      localStorage.removeItem(key);
    }
  }catch(e){ /* 保存に失敗しても致命的ではないので無視する */ }
}
function loadDraft(key){
  try{ return localStorage.getItem(key) || ''; }catch(e){ return ''; }
}
function clearDraft(key){
  try{ localStorage.removeItem(key); }catch(e){}
}
// テキストエリアに「入力するたびに下書き保存」を仕込む（多重登録を避けるため一度だけ）
function bindDraftAutosave(textareaEl, key){
  if(!textareaEl || textareaEl.dataset.draftBound) return;
  textareaEl.dataset.draftBound = '1';
  textareaEl.addEventListener('input', () => saveDraft(typeof key === 'function' ? key() : key, textareaEl.value));
}
// 入力欄を開いたタイミングで、保存済みの下書きがあれば流し込む
function restoreDraft(textareaEl, key){
  if(!textareaEl) return;
  const saved = loadDraft(key);
  if(saved) textareaEl.value = saved;
}

// ---------- 初期化：自分の名前・権限を取得してから質問一覧を読み込む ----------
async function initQuestionsPage(){
  if(window.CURRENT_UID){
    const {data:profile} = await _supabase.from('profiles').select('name,is_core_member').eq('id', window.CURRENT_UID).single();
    _myName = profile?.name || '';
    _myIsCore = !!profile?.is_core_member;
  }
  await loadQuestions();
}

// auth-guard.js がログイン確認を終えた後に呼ばれるよう、
// CURRENT_UID がセットされるのを少し待ってから初期化する
function waitForAuthThenInit(){
  if(window.CURRENT_UID){
    initQuestionsPage();
  } else {
    setTimeout(waitForAuthThenInit, 150);
  }
}
window.addEventListener('DOMContentLoaded', waitForAuthThenInit);

// ---------- バッジ情報の取得（未取得のユーザーIDだけ問い合わせる） ----------
async function ensureBadges(userIds){
  const need = [...new Set(userIds)].filter(id => id && !(id in _badgeMap));
  if(need.length === 0) return;
  const {data, error} = await _supabase.rpc('get_badges', { ids: need });
  if(error){ console.error('バッジ取得エラー', error); return; }
  (data || []).forEach(p => { _badgeMap[p.id] = p; });
}

function getBadgesHtml(userId, isAnonymous){
  if(isAnonymous) return ''; // 匿名投稿はバッジも非表示にする
  const b = _badgeMap[userId];
  if(!b) return '';
  let html = '';
  if(b.is_teacher)     html += `<span class="q-badge b-teacher">先生</span>`;
  if(b.is_core_member) html += `<span class="q-badge b-core">コア</span>`;
  if(b.is_certified)   html += `<span class="q-badge b-certified">認定</span>`;
  return html ? `<span class="q-badges">${html}</span>` : '';
}

function canDelete(ownerId){
  return ownerId === window.CURRENT_UID || _myIsCore;
}

// ---------- コメント件数の取得（一覧を開かなくても新着に気づけるようにするため） ----------
async function ensureReplyMeta(questions){
  const ids = questions.map(q => q.id);
  if(ids.length === 0) return;
  const {data, error} = await _supabase
    .from('question_replies')
    .select('question_id')
    .in('question_id', ids);
  if(error){ console.error('コメント件数の取得エラー', error); return; }
  ids.forEach(id => { _qReplyMeta[id] = 0; });
  (data || []).forEach(r => {
    if(r.question_id in _qReplyMeta) _qReplyMeta[r.question_id]++;
  });
}

// ---------- 質問一覧の読み込み（最初の20件だけ） ----------
function questionsQuery(from, to){
  let query = _supabase.from('questions').select('*');
  if(_kindOK) query = query.eq('kind', _kind);
  return query.order('created_at', {ascending:false}).range(from, to);
}

async function loadQuestions(){
  const seq = ++_loadSeq;
  _questionsLoadingMore = false;
  const listEl = document.getElementById('q-list');
  let {data, error} = await questionsQuery(0, QUESTIONS_PAGE_SIZE - 1);
  if(_kindOK && isMissingKind(error)){
    _kindOK = false;
    _kind = 'question';
    ({data, error} = await questionsQuery(0, QUESTIONS_PAGE_SIZE - 1));
  }
  if(seq !== _loadSeq) return;
  applyKindUI();

  if(error){
    listEl.innerHTML = `<div class="empty-state">読み込みに失敗しました<br>${escapeHtml(error.message)}</div>`;
    return;
  }
  _questionsCache = data || [];
  _questionsHasMore = (data || []).length === QUESTIONS_PAGE_SIZE;
  if(_kindOK){ markKindSeen(_kind); refreshOtherKindBadge(); }
  if(_questionsCache.length === 0){
    listEl.innerHTML = `<div class="empty-state">${KIND_TEXT[_kind].empty}</div>`;
    return;
  }
  await ensureBadges(_questionsCache.map(q => q.user_id));
  await ensureQuestionImageUrls(_questionsCache);
  await ensureReplyMeta(_questionsCache);
  if(seq !== _loadSeq) return;
  renderQuestions();
}

// ---------- 質問一覧の追加読み込み（「もっと見る」） ----------
async function loadMoreQuestions(){
  if(_questionsLoadingMore || !_questionsHasMore) return;
  _questionsLoadingMore = true;
  const seq = _loadSeq;
  const btn = document.getElementById('q-load-more-btn');
  if(btn){ btn.disabled = true; btn.textContent = '読み込み中...'; }

  const from = _questionsCache.length;
  const to = from + QUESTIONS_PAGE_SIZE - 1;
  const {data, error} = await questionsQuery(from, to);

  if(seq !== _loadSeq) return; // 読み込み中にタブを切り替えた
  _questionsLoadingMore = false;
  if(error){
    if(btn){ btn.disabled = false; btn.textContent = 'もう一度試す'; }
    return;
  }
  const newRows = data || [];
  _questionsHasMore = newRows.length === QUESTIONS_PAGE_SIZE;
  _questionsCache = _questionsCache.concat(newRows);
  await ensureBadges(newRows.map(q => q.user_id));
  await ensureQuestionImageUrls(newRows);
  await ensureReplyMeta(newRows);
  if(seq !== _loadSeq) return;
  renderQuestions();
}

// ---------- 添付画像の署名付きURL取得（未取得のpathだけ問い合わせる） ----------
async function ensureQuestionImageUrls(questions){
  const paths = [];
  questions.forEach(q => {
    (q.image_paths || []).forEach(p => { if(p && !(p in _qImageUrlMap)) paths.push(p); });
  });
  if(paths.length === 0) return;
  await Promise.all(paths.map(async p => {
    const { data } = await _supabase.storage.from('question-images').createSignedUrl(p, 3600);
    if(data) _qImageUrlMap[p] = data.signedUrl;
  }));
}

function renderQuestions(){
  const listEl = document.getElementById('q-list');
  const cardsHtml = _questionsCache.map(q => renderQuestionCard(q)).join('');
  const moreHtml = _questionsHasMore
    ? `<button type="button" id="q-load-more-btn" onclick="loadMoreQuestions()" style="width:100%;padding:12px;margin-top:4px;border:1px solid var(--orange-dark, #7a4a10);border-radius:10px;background:transparent;color:var(--orange, #E8A020);font-size:13px;font-weight:600;cursor:pointer;">もっと見る</button>`
    : '';
  listEl.innerHTML = cardsHtml + moreHtml;
  // 描き直すとコメント欄はすべて閉じるので、開閉の記録も戻す
  _openedReplies.clear();
  _repliesLoaded.clear();
}

function renderQuestionCard(q){
  const displayName = q.is_anonymous ? '匿名' : (q.author_name || '部員');
  const initial = q.is_anonymous ? '?' : (displayName ? displayName[0] : '?');
  const anonClass = q.is_anonymous ? 'anon' : '';
  const badgesHtml = getBadgesHtml(q.user_id, q.is_anonymous);
  const delBtnHtml = canDelete(q.user_id)
    ? `<button class="q-delete-btn" onclick="deleteQuestion('${q.id}')">削除</button>`
    : '';
  const imgPaths = q.image_paths || [];
  const imagesHtml = imgPaths.length > 0
    ? `<div class="q-images">${imgPaths.map(p => {
        const url = _qImageUrlMap[p] || '';
        return url ? `<img src="${url}" alt="" onclick="openLightbox('${url}')">` : '';
      }).join('')}</div>`
    : '';

  // コメントの新着（未読）判定：前回見た時点の件数より増えていれば新着ありとする
  const replyCount = _qReplyMeta[q.id] || 0;
  const seenCount = getSeenCount(q.id);
  const unreadCount = Math.max(0, replyCount - seenCount);
  const hasUnread = unreadCount > 0;
  const replyLabelText = replyCount > 0 ? `コメント (${replyCount})` : 'コメント';
  const newBadgeHtml = `<span class="q-new-badge" id="reply-badge-${q.id}" style="${hasUnread ? '' : 'display:none;'}">新着${unreadCount}件</span>`;

  return `
    <div class="q-card ${hasUnread ? 'has-unread' : ''}" data-qid="${q.id}" id="qcard-${q.id}">
      <div class="q-card-head">
        <div class="q-author-icon ${anonClass}">${escapeHtml(initial)}</div>
        <div class="q-author ${anonClass}">${escapeHtml(displayName)}</div>
        ${badgesHtml}
        <div class="q-time">${formatRelativeTime(q.created_at)}</div>
      </div>
      <div class="q-content">${escapeHtml(q.content)}</div>
      ${imagesHtml}
      <div class="q-actions">
        <button class="q-reply-toggle" onclick="toggleReplies('${q.id}')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"/></svg>
          <span id="reply-label-${q.id}">${replyLabelText}</span>
        </button>
        ${newBadgeHtml}
        ${delBtnHtml}
      </div>
      <div class="q-replies" id="replies-${q.id}">
        <div class="empty-state" style="padding:14px 0;">読み込み中...</div>
      </div>
    </div>
  `;
}

// ---------- 質問の削除 ----------
async function deleteQuestion(qid){
  if(!confirm('この' + KIND_TEXT[_kind].noun + 'を削除します。コメントもすべて削除されます。よろしいですか？')) return;
  // 先にコメントを削除（外部キー制約があっても問題ないようにするため）
  const {error: repErr} = await _supabase.from('question_replies').delete().eq('question_id', qid);
  if(repErr){ alert('削除に失敗しました: ' + repErr.message); return; }
  const {error} = await _supabase.from('questions').delete().eq('id', qid);
  if(error){ alert('削除に失敗しました: ' + error.message); return; }
  await loadQuestions();
}

// ---------- コメント開閉 ----------
const _openedReplies = new Set();
const _repliesLoaded = new Set();

async function toggleReplies(qid){
  const box = document.getElementById('replies-'+qid);
  if(_openedReplies.has(qid)){
    _openedReplies.delete(qid);
    box.classList.remove('open');
    return;
  }
  _openedReplies.add(qid);
  box.classList.add('open');
  if(!_repliesLoaded.has(qid)){
    await loadReplies(qid);
  }
  // コメント欄を開いて見たので、新着バッジ・カードの強調表示を消す
  markRepliesSeen(qid);
}

async function loadReplies(qid){
  const box = document.getElementById('replies-'+qid);
  const {data, error} = await _supabase
    .from('question_replies')
    .select('*')
    .eq('question_id', qid)
    .order('created_at', {ascending:true});

  if(error){
    box.innerHTML = `<div class="empty-state" style="padding:14px 0;">コメントの読み込みに失敗しました</div>`;
    return;
  }
  _repliesLoaded.add(qid);
  _qReplyMeta[qid] = (data || []).length;
  await ensureBadges((data || []).map(r => r.user_id));
  renderReplyBox(qid, data || []);
  markRepliesSeen(qid);
}

function renderReplyBox(qid, replies){
  const box = document.getElementById('replies-'+qid);
  const countLabel = document.getElementById('reply-label-'+qid);
  if(countLabel) countLabel.textContent = replies.length > 0 ? `コメント (${replies.length})` : 'コメント';

  const repliesHtml = replies.map(r => {
    const name = r.is_anonymous ? '匿名' : (r.author_name || '部員');
    const anonClass = r.is_anonymous ? 'anon' : '';
    const badgesHtml = getBadgesHtml(r.user_id, r.is_anonymous);
    const delBtnHtml = canDelete(r.user_id)
      ? `<button class="q-reply-delete" onclick="deleteReply('${qid}','${r.id}')">削除</button>`
      : '';
    return `
      <div class="q-reply-item">
        <div class="q-reply-body">
          <div class="q-reply-head">
            <div class="q-reply-author ${anonClass}">${escapeHtml(name)}</div>
            ${badgesHtml}
            <div class="q-reply-time">${formatRelativeTime(r.created_at)}</div>
            ${delBtnHtml}
          </div>
          <div class="q-reply-text">${escapeHtml(r.content)}</div>
        </div>
      </div>
    `;
  }).join('');

  box.innerHTML = `
    ${repliesHtml || '<div style="font-size:11.5px;color:var(--text-dim);padding:4px 0 2px;">まだコメントはありません</div>'}
    <div class="q-reply-form">
      <div class="q-reply-input-row">
        <textarea class="q-reply-input" id="reply-input-${qid}" rows="1" placeholder="コメントする"></textarea>
        <button class="q-reply-send" onclick="submitReply('${qid}')" aria-label="送信">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/></svg>
        </button>
      </div>
      <label class="q-reply-toggle-anon">
        <input type="checkbox" id="reply-anon-${qid}" style="accent-color:var(--orange);">
        匿名でコメントする
      </label>
    </div>
  `;

  // 書きかけのコメントがあれば復元する
  const replyInputEl = document.getElementById('reply-input-'+qid);
  bindDraftAutosave(replyInputEl, 'kpics_draft_reply_'+qid);
  restoreDraft(replyInputEl, 'kpics_draft_reply_'+qid);
}

async function submitReply(qid){
  const input = document.getElementById('reply-input-'+qid);
  const anonCheckbox = document.getElementById('reply-anon-'+qid);
  const content = input.value.trim();
  if(!content) return;

  const isAnon = anonCheckbox.checked;
  const {error} = await _supabase.from('question_replies').insert({
    question_id: qid,
    user_id: window.CURRENT_UID,
    is_anonymous: isAnon,
    author_name: isAnon ? null : _myName,
    content: content
  });

  if(error){
    alert('コメントの投稿に失敗しました: ' + error.message);
    return;
  }
  input.value = '';
  clearDraft('kpics_draft_reply_'+qid);
  _repliesLoaded.delete(qid);
  await loadReplies(qid);
}

// ---------- コメントの削除 ----------
async function deleteReply(qid, replyId){
  if(!confirm('このコメントを削除しますか？')) return;
  const {error} = await _supabase.from('question_replies').delete().eq('id', replyId);
  if(error){ alert('削除に失敗しました: ' + error.message); return; }
  _repliesLoaded.delete(qid);
  await loadReplies(qid);
}

// ---------- 質問投稿モーダル ----------
function openPostModal(){
  document.getElementById('post-content').value = '';
  document.getElementById('post-anon-toggle').checked = false;
  document.getElementById('post-error').classList.remove('show');
  _postImageFiles = [];
  renderImgAttachRow();
  document.getElementById('post-overlay').classList.add('open');

  // 下書きがあれば復元する（30分無操作の自動ログアウトなどで消えた場合の救済）
  const postContentEl = document.getElementById('post-content');
  bindDraftAutosave(postContentEl, () => KIND_TEXT[_kind].draft);
  restoreDraft(postContentEl, KIND_TEXT[_kind].draft);
}
function closeModal(id){
  document.getElementById(id).classList.remove('open');
}
function closeOnOverlay(ev, id){
  if(ev.target.id === id) closeModal(id);
}

// ---------- 画像添付（質問投稿・最大2枚） ----------
function renderImgAttachRow(){
  const row = document.getElementById('img-attach-row');
  const thumbs = _postImageFiles.map((file, i) => {
    const url = URL.createObjectURL(file);
    return `<div class="img-attach-thumb"><img src="${url}" alt="">
      <button type="button" class="img-attach-remove" onclick="removeAttachImage(${i})">✕</button>
    </div>`;
  }).join('');
  const addBtn = _postImageFiles.length < 2
    ? `<button type="button" class="img-attach-add" onclick="document.getElementById('post-image-input').click()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
        画像
      </button>`
    : '';
  row.innerHTML = thumbs + addBtn;
}

function removeAttachImage(i){
  _postImageFiles.splice(i, 1);
  renderImgAttachRow();
}

document.getElementById('post-image-input').addEventListener('change', () => {
  const input = document.getElementById('post-image-input');
  const files = Array.from(input.files || []);
  input.value = '';
  if(files.length === 0) return;

  const remaining = 2 - _postImageFiles.length;
  if(remaining <= 0){
    alert('画像は1投稿あたり2枚までです');
    return;
  }
  if(files.length > remaining){
    alert('画像は1投稿あたり2枚までです。先頭の' + remaining + '枚のみ追加します');
  }
  _postImageFiles.push(...files.slice(0, remaining));
  renderImgAttachRow();
});

// ---------- ライトボックス ----------
function openLightbox(url){
  if(!url) return;
  document.getElementById('lightbox-img').src = url;
  document.getElementById('lightbox-overlay').classList.add('open');
}
function closeLightbox(){
  document.getElementById('lightbox-overlay').classList.remove('open');
  document.getElementById('lightbox-img').src = '';
}

async function submitQuestion(){
  const content = document.getElementById('post-content').value.trim();
  const isAnon = document.getElementById('post-anon-toggle').checked;
  const errEl = document.getElementById('post-error');
  const btn = document.getElementById('post-submit-btn');
  errEl.classList.remove('show');

  if(!content){
    errEl.textContent = KIND_TEXT[_kind].label + 'を入力してください';
    errEl.classList.add('show');
    return;
  }

  btn.disabled = true; btn.textContent = '投稿中...';

  // 画像を先にアップロードしてパスを集める（最大2枚）
  const imagePaths = [];
  for(const file of _postImageFiles){
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const path = (window.CURRENT_UID || 'anon') + '/' + Date.now() + '_' + imagePaths.length + '.' + ext;
    const { error: upErr } = await _supabase.storage.from('question-images').upload(path, file);
    if(upErr){
      btn.disabled = false; btn.textContent = '投稿する';
      errEl.textContent = '画像のアップロードに失敗しました: ' + upErr.message;
      errEl.classList.add('show');
      return;
    }
    imagePaths.push(path);
  }

  const row = {
    user_id: window.CURRENT_UID,
    is_anonymous: isAnon,
    author_name: isAnon ? null : _myName,
    content: content,
    image_paths: imagePaths.length > 0 ? imagePaths : null
  };
  if(_kindOK) row.kind = _kind;
  const { error } = await _supabase.from('questions').insert(row);
  btn.disabled = false; btn.textContent = '投稿する';

  if(error){
    errEl.textContent = '投稿に失敗しました: ' + error.message;
    errEl.classList.add('show');
    return;
  }
  closeModal('post-overlay');
  clearDraft(KIND_TEXT[_kind].draft);
  await loadQuestions();
}

// ---------- ユーティリティ ----------
function escapeHtml(str){
  if(str == null) return '';
  return String(str)
    .replaceAll('&','&amp;')
    .replaceAll('<','&lt;')
    .replaceAll('>','&gt;')
    .replaceAll('"','&quot;');
}

function formatRelativeTime(isoString){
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
