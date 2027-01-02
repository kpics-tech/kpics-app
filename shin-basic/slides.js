// 「基本のキ」の図。このリポジトリは誰でも見られるので、図そのものは置かない。
// 部員だけが開けるPDF（Supabase の content-pdfs）から、必要な所だけを切り出して表示する。
// 名前: [ページ, 左, 上, 右, 下, 白でかくす所…]（横幅を900とした時の位置）
{
const FILE='1792981956136_3erfd9.pdf';   // PDFを差しかえたら、ここと下のページ番号・位置を直す
const CUT={make:[4,40,255,850,500],cut:[5,40,270,870,485],planes:[10,500,0,850,480],dir:[11,510,0,885,500],rad:[12,310,105,870,500,[0,0,526,190],[0,0,521,224],[0,0,512,240]],
axis:[13,5,245,850,490],marker:[15,15,50,870,495,[0,0,590,64],[0,0,150,90]],markerq:[14,510,50,870,495,[0,0,600,66]],mark2:[16,50,110,360,325],
bw:[17,30,230,870,480],hilo:[18,40,85,790,475],parts1:[20,575,40,870,480],probes:[21,5,95,895,485],probeL:[21,308,158,592,290],freq:[22,80,90,790,315],
carry:[23,15,110,830,495],preset:[25,560,205,880,485],gel:[28,85,90,810,415],pose:[30,125,175,800,470],move:[31,20,60,898,490,[0,0,380,68]],
gain:[32,25,110,870,450],gainhigh:[32,610,270,862,448],frz:[33,545,285,885,498],off:[35,515,35,870,490]};
const V='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
let doc=null;const done={};
const lib=()=>window.pdfjsLib?Promise.resolve():new Promise((ok,ng)=>{const s=document.createElement('script');s.src=V+'pdf.min.js';s.onload=ok;s.onerror=()=>ng(Error('pdfjs'));document.head.appendChild(s)});
const open=async()=>{
  const r=await _supabase.from('content_files').select('storage_path').like('storage_path','%'+FILE).limit(1);
  if(r.error||!r.data||!r.data.length)throw Error('nofile');
  const u=await _supabase.storage.from('content-pdfs').createSignedUrl(r.data[0].storage_path,3600);
  if(u.error||!u.data)throw Error('url');
  await lib();pdfjsLib.GlobalWorkerOptions.workerSrc=V+'pdf.worker.min.js';
  return pdfjsLib.getDocument({url:u.data.signedUrl}).promise};
const draw=async n=>{
  doc=doc||open();let d;try{d=await doc}catch(e){doc=null;throw e}
  const[p,x0,y0,x1,y1,...hide]=CUT[n],pg=await d.getPage(p),b=pg.getViewport({scale:1}),k=Math.min(3,1100/(x1-x0));
  const c=document.createElement('canvas');c.width=Math.round((x1-x0)*k);c.height=Math.round((y1-y0)*k);const g=c.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
  await pg.render({canvasContext:g,viewport:pg.getViewport({scale:900/b.width*k,offsetX:-x0*k,offsetY:-y0*k})}).promise;
  g.fillStyle='#fff';for(const[a,t,r,m]of hide)g.fillRect((a-x0)*k,(t-y0)*k,(r-a)*k,(m-t)*k);
  return c.toDataURL('image/jpeg',.85)};
window.SLIDE={has:n=>n in CUT,fill:root=>root.querySelectorAll('img[data-slide]').forEach(async i=>{
  const n=i.dataset.slide;i.removeAttribute('data-slide');
  try{i.src=await(done[n]=done[n]||draw(n));i.parentNode.classList.remove('wait')}
  catch(e){delete done[n];const f=i.parentNode;f.classList.remove('wait');
    f.innerHTML='<p class="mu">図を読み込めなかった。電波のいい所で開き直してみて。続く時は、「まなぶ」の「エコーの基本のキ」のPDFを見てほしい。</p>'}})};
}
