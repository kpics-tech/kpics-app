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
    { match: 'shock-pocus-10days',  key: 'page:shock-pocus-10days',  title: 'エコーを用いたショック鑑別' }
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
    '.kp-sup-who{color:#B8B8B8}' +
    '.kp-sup-btn{border:0;background:none;color:#F5B84A;text-decoration:underline;font:inherit;font-weight:700;padding:8px 4px;cursor:pointer}' +
    '.kp-sup-page{margin:8px 2px 0}' +
    '.kp-sup-ov{position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:100000;display:flex;align-items:center;justify-content:center;padding:20px}' +
    '.kp-sup-box{width:100%;max-width:360px;background:#1A1A1A;color:#F0F0F0;border:1px solid #333;border-radius:14px;padding:20px;font-size:14px;line-height:1.7}' +
    '.kp-sup-box h3{margin:0 0 6px;font-size:16px}.kp-sup-box p{margin:0 0 12px;color:#B8B8B8;font-size:13px;overflow-wrap:anywhere}' +
    '.kp-sup-box label{display:block;font-weight:700;margin:10px 0 4px}' +
    '.kp-sup-box input{width:100%;box-sizing:border-box;font-size:16px;padding:10px;border-radius:8px;border:1px solid #444;background:#0C0C0C;color:#F0F0F0;color-scheme:dark}' +
    '.kp-sup-err{color:#FF8A7A;min-height:1.6em;margin-top:8px;font-size:13px}' +
    '.kp-sup-acts{display:flex;gap:10px;margin-top:8px}.kp-sup-acts button{flex:1;padding:12px;border-radius:10px;font:inherit;font-weight:700;cursor:pointer;border:1px solid #444;background:none;color:#F0F0F0}' +
    '.kp-sup-acts .go{background:#E8A020;color:#141414;border-color:#E8A020}.kp-sup-acts button[disabled]{opacity:.5}';
  document.head.appendChild(css);

  function client(){
    try { if (typeof _supabase !== 'undefined' && _supabase) return _supabase; } catch(e){}
    return window._supabase || null;
  }
  function fmt(s){ return String(s || '').slice(0, 10).replace(/-/g, '/'); }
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
    if (s) {
      var who = document.createElement('span'); who.className = 'kp-sup-who';
      who.textContent = s.doctor_name + ' 先生・' + fmt(s.supervised_on) + '（記録：' + (s.marked_by_name || '不明') + '）';
      w.appendChild(who);
    }
    if (canMark(key)) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'kp-sup-btn';
      b.textContent = s ? '監修を取り消す' : '監修済みにする';
      b.addEventListener('click', function(ev){ ev.preventDefault(); ev.stopPropagation(); s ? undo(key, title) : ask(key, title); });
      w.appendChild(b);
    }
    return w;
  }

  function ask(key, title){
    var ov = document.createElement('div'); ov.className = 'kp-sup-ov';
    ov.innerHTML = '<div class="kp-sup-box" role="dialog" aria-modal="true" aria-label="指導医監修を記録"><h3>指導医監修を記録</h3><p></p>' +
      '<label for="kp-sup-dr">監修した先生の名前</label><input id="kp-sup-dr" maxlength="40" placeholder="例：山田" autocomplete="off">' +
      '<label for="kp-sup-dt">監修した日</label><input id="kp-sup-dt" type="date">' +
      '<div class="kp-sup-err" role="alert"></div><div class="kp-sup-acts"><button type="button" class="no">やめる</button><button type="button" class="go">記録する</button></div></div>';
    ov.querySelector('p').textContent = '「' + title + '」を、先生が実際に確認した場合だけ記録してください。';
    var dr = ov.querySelector('#kp-sup-dr'), dt = ov.querySelector('#kp-sup-dt'), er = ov.querySelector('.kp-sup-err'), go = ov.querySelector('.go');
    dt.value = today(); dt.max = today();
    function close(){ ov.remove(); }
    ov.addEventListener('click', function(e){ e.stopPropagation(); if (e.target === ov) close(); });
    ov.querySelector('.no').addEventListener('click', close);
    go.addEventListener('click', async function(){
      var name = dr.value.trim().replace(/\s*先生$/, '');
      if (!name) { er.textContent = '先生の名前を入力してください。'; dr.focus(); return; }
      if (!dt.value || dt.value > today()) { er.textContent = '監修した日を確認してください。'; return; }
      go.disabled = true; er.textContent = '';
      var rec = { target_key: key, doctor_name: name, supervised_on: dt.value, marked_by: me.id, marked_by_name: me.name };
      try {
        var r = await client().from(TABLE).insert(rec);
        if (r.error) throw r.error;
        sups[key] = rec; close(); redraw();
      } catch(e){ go.disabled = false; er.textContent = '記録できませんでした。権限と通信状態を確認してください。'; }
    });
    document.body.appendChild(ov); dr.focus();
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
