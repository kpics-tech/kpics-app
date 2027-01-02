// ===================== 指導医監修の記録 =====================
// 資料（PDF）と、POCUS-LOOP などのページ教材に「指導医監修済み／未監修」を表示する。
//   ・見る      ：ログインしている部員全員
//   ・記録、取消：コアメンバー、先生、その資料を投稿した人
// 保存先は Supabase の content_supervisions（作り方は content_supervisions.sql）。
// 本当の権限チェックは Supabase 側の設定で行う。ここではボタンの出し分けだけをする。
(function(){
  if (window.__kpSupervision) return;
  window.__kpSupervision = true;

  var TABLE = 'content_supervisions';
  // PDFではない教材：リンク先に含まれる文字 → 記録用の名前
  var PAGES = [
    { match: 'pocus-loop',          key: 'page:pocus-loop',          title: 'POCUS-LOOP' },
    { match: 'shock-pocus-10days',  key: 'page:shock-pocus-10days',  title: 'エコーを用いたショック鑑別' },
    { match: 'shin-basic',          key: 'page:shin-basic',          title: '真・BASIC講座（構想中）' }
  ];

  var sups = null;      // 記録：名前 -> 行
  var owners = {};      // PDFの置き場所 -> 投稿者のID
  var me = null;        // { id, name, staff }
  var ready = false, failed = false, loading = false, queued = false;

  var css = document.createElement('style');
  css.textContent =
    '.kp-sup{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin-top:7px;font-size:12px;line-height:1.5}' +
    '.kp-sup-state{border:1px solid currentColor;border-radius:6px;padding:2px 8px;font-weight:700;color:#A8A8A8}' +
    '.kp-sup-state.ok{color:#141414;background:#E8A020;border-color:#E8A020}' +
    '.kp-sup-btn{border:0;background:none;color:#F5B84A;text-decoration:underline;font:inherit;font-weight:700;padding:8px 4px;cursor:pointer}' +
    '.kp-sup-page{margin:8px 2px 0}';
  document.head.appendChild(css);

  function client(){
    try { if (typeof _supabase !== 'undefined' && _supabase) return _supabase; } catch(e){}
    return window._supabase || null;
  }
  function today(){ var d = new Date(); return d.getFullYear() + '-' + ('0'+(d.getMonth()+1)).slice(-2) + '-' + ('0'+d.getDate()).slice(-2); }
  function canMark(key){
    if (!me) return false;
    return me.staff || (key.indexOf('file:') === 0 && owners[key.slice(5)] === me.id);
  }

  async function load(){
    if (loading) return;
    var sb = client(); if (!sb) return;
    loading = true;
    try {
      var u = await sb.auth.getUser();
      var user = u && u.data && u.data.user;
      if (!user) { return; }
      var r = await Promise.all([
        sb.from('profiles').select('*').eq('id', user.id).maybeSingle(),
        sb.from(TABLE).select('*'),
        sb.from('content_files').select('storage_path, uploaded_by')
      ]);
      var p = r[0].data || {};
      me = { id: user.id, name: p.name || '部員', staff: !!(p.is_core_member || p.is_teacher) };
      if (r[1].error) { failed = true; return; }   // 表がまだ無いときは何も表示しない
      sups = {}; (r[1].data || []).forEach(function(x){ sups[x.target_key] = x; });
      owners = {}; ((r[2] && r[2].data) || []).forEach(function(x){ owners[x.storage_path] = x.uploaded_by; });
      failed = false; ready = true;
    } catch(e){ failed = true; }
    finally { loading = false; }
  }

  function row(key, title){
    var s = sups[key], w = document.createElement('div');
    w.className = 'kp-sup'; w.dataset.supKey = key;
    w.addEventListener('click', function(ev){ ev.stopPropagation(); });
    var st = document.createElement('span');
    st.className = 'kp-sup-state' + (s ? ' ok' : '');
    st.textContent = s ? '指導医監修済み' : '指導医 未監修';
    w.appendChild(st);
    if (canMark(key)) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'kp-sup-btn';
      b.textContent = s ? '監修を取り消す' : '監修済みにする';
      b.addEventListener('click', function(ev){ ev.preventDefault(); ev.stopPropagation(); s ? undo(key, title) : mark(key, title); });
      w.appendChild(b);
    }
    return w;
  }

  // 先生の名前や日付の入力はなし。確認で「OK」を押すだけで監修済みになる。
  // 表には名前と日付の欄が必須で残っているので、名前は「記入なし」、日付は押した日を自動で入れる（画面には出さない）。
  // 誰が押したか（marked_by）も裏で残るので、押し間違いがあれば Supabase で確かめられる。
  async function mark(key, title){
    if (!window.confirm('「' + title + '」を監修済みにします。先生に内容を確認してもらいましたか？')) return;
    var rec = { target_key: key, doctor_name: '記入なし', supervised_on: today(), marked_by: me.id, marked_by_name: me.name };
    try {
      var r = await client().from(TABLE).insert(rec);
      if (r.error) throw r.error;
      sups[key] = rec; redraw();
    } catch(e){ window.alert('記録できませんでした。権限と通信状態を確認してください。'); }
  }

  async function undo(key, title){
    if (!window.confirm('「' + title + '」の指導医監修の記録を取り消します。よろしいですか？')) return;
    try {
      var r = await client().from(TABLE).delete().eq('target_key', key).select('target_key');
      if (r.error || !r.data || !r.data.length) throw r.error || new Error('0');
      delete sups[key]; redraw();
    } catch(e){ window.alert('取り消せませんでした。権限と通信状態を確認してください。'); }
  }

  function redraw(){
    document.querySelectorAll('.kp-sup').forEach(function(x){ x.remove(); });
    decorate();
  }

  async function decorate(){
    queued = false;
    if (failed) return;
    var items = document.querySelectorAll('.pdf-item[data-path]');
    if (!ready) { await load(); if (!ready) return; }
    // 開いたあとに追加された資料があれば、投稿者を取り直す
    var unknown = [].some.call(items, function(i){ return !(i.dataset.path in owners); });
    if (unknown && !decorate.retried) { decorate.retried = true; await load(); setTimeout(function(){ decorate.retried = false; }, 3000); }
    document.querySelectorAll('.pdf-item[data-path]').forEach(function(i){
      var body = i.querySelector('.pdf-item-body');
      if (!body || body.querySelector('.kp-sup')) return;
      var nm = i.querySelector('.pdf-item-name');
      body.appendChild(row('file:' + i.dataset.path, nm ? nm.textContent.trim() : '資料'));
    });
    PAGES.forEach(function(p){
      document.querySelectorAll('a[href*="' + p.match + '"]').forEach(function(a){
        var n = a.nextElementSibling;
        if (n && n.classList.contains('kp-sup')) return;
        var r = row(p.key, p.title); r.classList.add('kp-sup-page');
        a.insertAdjacentElement('afterend', r);
      });
    });
  }
  function schedule(){ if (queued) return; queued = true; setTimeout(decorate, 60); }

  function start(){
    new MutationObserver(function(ms){
      for (var i = 0; i < ms.length; i++) for (var j = 0; j < ms[i].addedNodes.length; j++) {
        var n = ms[i].addedNodes[j];
        if (n.nodeType === 1 && ((n.matches && n.matches('.pdf-item')) || (n.querySelector && n.querySelector('.pdf-item')))) { schedule(); return; }
      }
    }).observe(document.body, { childList: true, subtree: true });
    // ログインが終わるのを待ってから始める（最大12秒）
    var t = 0; (function wait(){ if (ready || failed) return; decorate().then(function(){ if (!ready && !failed && t++ < 20) setTimeout(wait, 600); }); })();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
