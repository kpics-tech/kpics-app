// 教材の図（基本のキ・予習の心臓と肺）。このリポジトリは誰でも見られるので、図そのものは置かない。
// 部員だけが開けるPDF（Supabase の content-pdfs）から、必要な所だけを切り出して表示する。
// 名前: [ページ, 左, 上, 右, 下, かくす所…]（横幅を900とした時の位置）
// かくす所は [左,上,右,下,文字,色]。文字と色を書かなければ白。h_ で始まる図は心臓、l_ は肺のPDFから切り出す
{
const FILES={l:'1792306859894_zc9kzn.pdf',h:'1794871703690_cl4cnt.pdf','':'1792981956136_3erfd9.pdf'};   // PDFを差しかえたら、ここと下のページ番号・位置を直す
const box=(x,y,t,w=26)=>[x-w,y-13,x+w,y+13,t,'#E8A020'],black=(x,y,w=40)=>[x-w,y-12,x+w,y+12,'','#0a0a0a'];
const CUT={make:[4,40,255,850,500],cut:[5,40,270,870,485],planes:[10,500,0,850,480],dir:[11,510,0,885,500],rad:[12,310,105,870,500,[0,0,526,190],[0,0,521,224],[0,0,512,240]],
axis:[13,5,245,850,490],marker:[15,15,50,870,495,[0,0,590,64],[0,0,150,90]],markerq:[14,510,50,870,495,[0,0,600,66]],mark2:[16,50,110,360,325],
bw:[17,30,230,870,480],hilo:[18,40,85,790,475],parts1:[20,575,40,870,480],probes:[21,5,95,895,485],probeL:[21,308,158,592,290],freq:[22,80,90,790,315],
carry:[23,15,110,830,495],preset:[25,560,205,880,485],gel:[28,85,90,810,415],pose:[30,125,175,800,470],move:[31,20,60,898,490,[0,0,380,68]],
gain:[32,25,110,870,450],gainhigh:[32,610,270,862,448],frz:[33,545,285,885,498],off:[35,515,35,870,490],
l_rib:[5,47,182,405,450],l_probe:[6,47,93,468,478],l_slide:[9,48,186,512,406],
h_rooms:[2,5,90,440,502],h_pos:[3,80,85,405,395],h_posq:[3,80,85,405,395,box(241,200,'？',31),box(307,267,'',31),box(241,334,'',31),box(175,267,'',31)],
h_chord:[6,520,160,875,430],h_chord2:[7,50,205,755,500],h_septa:[8,40,115,435,470],h_flow:[9,5,90,440,502],h_wall:[10,95,115,810,485],h_peri:[11,630,258,882,500],
h_bones:[17,35,120,500,488],h_xi:[18,428,185,868,412,[0,401,560,420]],h_subc:[19,88,177,470,462],h_subcd:[19,500,112,893,440],h_subc2:[20,490,170,880,466],
h_subcq:[19,88,177,470,462,box(263,267,'①'),box(206,300,'②'),box(315,305,'③'),box(222,358,'④')],
h_ivc:[21,208,174,640,468],h_ivcq:[21,208,174,640,468,box(387,347,'？',38)],h_ivcbody:[22,610,135,885,498],h_para:[23,462,212,885,448],
h_plax:[24,78,178,482,471],h_plaxd:[24,545,190,845,475],h_plaxq:[24,78,178,482,471,black(172,250),black(306,251,22),black(407,236,38),black(267,306,22),black(385,296,30),box(315,345,'？'),black(197,421,30)],
h_psax:[25,86,181,410,451],h_psaxd:[25,495,160,760,502],h_psaxq:[25,86,181,410,451,box(354,242,'？',44)],h_apex:[26,430,182,872,422],
h_a4:[27,103,169,419,477],h_a4d:[27,495,165,805,485],h_a4b:[28,455,175,810,500],
h_a4q:[27,103,169,419,477,box(240,296,'①'),box(313,312,'②'),box(222,369,'③'),box(292,385,'④'),black(151,211),black(143,273,30),black(384,403,30),black(149,450)]};
const V='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
const docs={},done={};
const lib=()=>window.pdfjsLib?Promise.resolve():new Promise((ok,ng)=>{const s=document.createElement('script');s.src=V+'pdf.min.js';s.onload=ok;s.onerror=()=>ng(Error('pdfjs'));document.head.appendChild(s)});
const open=async FILE=>{
  const r=await _supabase.from('content_files').select('storage_path').like('storage_path','%'+FILE).limit(1);
  if(r.error||!r.data||!r.data.length)throw Error('nofile');
  const u=await _supabase.storage.from('content-pdfs').createSignedUrl(r.data[0].storage_path,3600);
  if(u.error||!u.data)throw Error('url');
  await lib();pdfjsLib.GlobalWorkerOptions.workerSrc=V+'pdf.worker.min.js';
  return pdfjsLib.getDocument({url:u.data.signedUrl}).promise};
const draw=async n=>{
  const f=FILES[n[1]=='_'?n[0]:''];let d;docs[f]=docs[f]||open(f);try{d=await docs[f]}catch(e){delete docs[f];throw e}
  const[p,x0,y0,x1,y1,...hide]=CUT[n],pg=await d.getPage(p),b=pg.getViewport({scale:1}),k=Math.min(3,1100/(x1-x0));
  const c=document.createElement('canvas');c.width=Math.round((x1-x0)*k);c.height=Math.round((y1-y0)*k);const g=c.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
  await pg.render({canvasContext:g,viewport:pg.getViewport({scale:900/b.width*k,offsetX:-x0*k,offsetY:-y0*k})}).promise;
  for(const[a,t,r,m,w,col]of hide){g.fillStyle=col||'#fff';g.fillRect((a-x0)*k,(t-y0)*k,(r-a)*k,(m-t)*k);
    if(w){g.fillStyle='#111';g.font=`900 ${20*k}px "Noto Sans JP",sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillText(w,((a+r)/2-x0)*k,((t+m)/2-y0)*k)}}
  return c.toDataURL('image/jpeg',.85)};
window.SLIDE={has:n=>n in CUT,fill:root=>root.querySelectorAll('img[data-slide]').forEach(async i=>{
  const n=i.dataset.slide;i.removeAttribute('data-slide');
  try{i.src=await(done[n]=done[n]||draw(n));i.parentNode.classList.remove('wait')}
  catch(e){delete done[n];const f=i.parentNode;f.classList.remove('wait');
    f.innerHTML='<p class="mu">図を読み込めなかった。電波のいい所で開き直してみて。続く時は、「まなぶ」にある元の教材（PDF）を見てほしい。</p>'}})};
}
