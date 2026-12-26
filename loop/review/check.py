#!/usr/bin/env python3
"""教材データの形を確かめ、目次（data/index.json）を作り直す。使い方: python3 review/check.py"""
import json, re, os, sys, html
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
OK = {'strong','b','em','br','ul','ol','li','p','div','span','table','thead','tbody','tr','td','th','sub','sup','code','svg','rect','text'}
err, idx, seen = [], [], set()
def body(where, s):
    if not isinstance(s, str) or not s.strip(): err.append(f'{where}: 空'); return
    for t in re.findall(r'</?([a-zA-Z][\w-]*)', re.sub(r'\[\[要確認:.*?\]\]', '', s, flags=re.S)):
        if t.lower() not in OK: err.append(f'{where}: 使えないタグ <{t}>（「<」は &lt; と書く）')
    if re.search(r'\son\w+\s*=|javascript:', s, re.I): err.append(f'{where}: スクリプトは入れられない')
    for t in ('strong','ul','ol','li','div','table','tr','td','th','p','span'):
        if len(re.findall(rf'<{t}\b', s)) != len(re.findall(rf'</{t}>', s)): err.append(f'{where}: <{t}> の開きと閉じの数が違う')
    if s.count('[[') != s.count(']]') or s.count('[[') != len(re.findall(r'\[\[要確認:[^\[\]]+\]\]', s)): err.append(f'{where}: 要確認の書き方')
def uid(w, x):
    if x in seen: err.append(f'{w}: 番号 {x} が重複')
    seen.add(x)
for i in range(1, 25):
    f = f'ch{i:02d}.json'
    try: c = json.load(open(os.path.join(R, f), encoding='utf-8'))
    except Exception as e: err.append(f'{f}: 読めない {e}'); continue
    for it in c['items']:
        uid(f, it['id'])
        if not it['title'] or not it['parts']: err.append(f"{f} {it['id']}: 題か中身が空")
        for p in it['parts']:
            uid(f, p['id']); body(f"{f} {p['id']}", p['html'])
            if not p['id'].startswith(it['id'] + '-') or not p['label']: err.append(f"{f} {p['id']}: 番号か見出し")
    for n in c['notes']: body(f'{f} notes', n)
    for q in c['quiz']:
        uid(f, q['id']); w = f"{f} {q['id']}"
        if not re.fullmatch(rf'{i:02d}-\d\d+', q['id']): err.append(f'{w}: 番号の形')
        if q['level'] not in ('初級','中級','上級'): err.append(f'{w}: 難しさ')
        if len(q['choices']) != 4 or len(set(q['choices'])) != 4: err.append(f'{w}: 選択肢は違うものを4つ')
        if q['answer'] not in (0,1,2,3): err.append(f'{w}: 正解')
        for s in [q['q'], q['exp'], *q['choices']]: body(w, s)
        if '要確認' in q['q'] or any('要確認' in s for s in q['choices']): err.append(f'{w}: 要確認は解説にだけ入れる')
        # 解説が「正解はX」と書くとき、設定と合っているか
        m = re.search(r'正解は\s*([A-D])(?![a-zA-Z])', q['exp'])
        if m and 'ABCD'.index(m.group(1)) != q['answer']: err.append(f'{w}: 解説の正解と設定が違う')
    idx.append({'ch': i, 'title': c['title'], 'range': c['range'], 'part': c['part'], 'checked': c['checked'], 'improved': c['improved'],
                'items': len(c['items']), 'quiz': [q['id'] for q in c['quiz']]})
if err: print('\n'.join(err[:60])); print(f'NG {len(err)}件'); sys.exit(1)
json.dump({'chapters': idx}, open(os.path.join(R, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('OK', sum(x['items'] for x in idx), '項目', sum(len(x['quiz']) for x in idx), '問')
