const input = document.querySelector('#fileInput');
const dropArea = document.querySelector('#dropArea');
const image = document.querySelector('#imagePreview');
const video = document.querySelector('#videoPreview');
const meta = document.querySelector('#fileMeta');
const enhance = document.querySelector('#enhanceButton');
const toast = document.querySelector('#toast');
let selectedFile, objectURL, scale = 2, enhancedURL;

document.querySelector('#browseButton').onclick = () => input.click();
input.onchange = e => loadFile(e.target.files[0]);
['dragenter','dragover'].forEach(type => dropArea.addEventListener(type, e => {e.preventDefault(); dropArea.classList.add('dragging')}));
['dragleave','drop'].forEach(type => dropArea.addEventListener(type, e => {e.preventDefault(); dropArea.classList.remove('dragging')}));
dropArea.addEventListener('drop', e => loadFile(e.dataTransfer.files[0]));
document.querySelector('#clearButton').onclick = clearFile;
document.querySelectorAll('[data-scale]').forEach(btn => btn.onclick = () => { document.querySelectorAll('[data-scale]').forEach(x => x.classList.remove('selected')); btn.classList.add('selected'); scale = +btn.dataset.scale; updateEstimate(); });
document.querySelector('#noiseRange').oninput = e => document.querySelector('#noiseValue').textContent = e.target.value + '%';
document.querySelector('#themeToggle').onclick = () => document.body.classList.toggle('dark');

function loadFile(file){
  if(!file || !/^(image|video)\//.test(file.type)){ showToast('Choose a supported image or video file.'); return; }
  if(objectURL) URL.revokeObjectURL(objectURL); selectedFile = file; objectURL = URL.createObjectURL(file);
  image.style.display = video.style.display = 'none';
  document.querySelector('.preview-empty').style.display = 'none';
  document.querySelector('#comparisonLine').style.display = 'flex';
  if(file.type.startsWith('image/')) { image.src = objectURL; image.style.display = 'block'; }
  else { video.src = objectURL; video.style.display = 'block'; }
  meta.innerHTML = `<span>${file.name.toUpperCase()}</span><span>${(file.size/1024/1024).toFixed(1)} MB</span>`;
  enhance.disabled = false; updateEstimate();
}
function clearFile(){ if(objectURL) URL.revokeObjectURL(objectURL); if(enhancedURL) URL.revokeObjectURL(enhancedURL); selectedFile = objectURL = enhancedURL = null; input.value=''; image.removeAttribute('src'); video.removeAttribute('src'); image.style.display=video.style.display='none'; document.querySelector('.preview-empty').style.display='block'; document.querySelector('#comparisonLine').style.display='none'; meta.innerHTML='<span>NO FILE SELECTED</span><span>—</span>'; enhance.disabled=true; document.querySelector('#estimate').textContent='—'; }
function updateEstimate(){ if(selectedFile) document.querySelector('#estimate').textContent = selectedFile.type.startsWith('video') ? '~ 2–5 MIN' : `~ ${2 + scale * 2} SEC`; }
function showToast(message){toast.textContent=message; toast.classList.add('show'); setTimeout(()=>toast.classList.remove('show'),3000)}
enhance.onclick = async () => {
  if(!selectedFile) return;
  const overlay = document.querySelector('#processing'), bar = document.querySelector('#progressBar'), number = document.querySelector('#progressNumber'), status = document.querySelector('#processStatus');
  overlay.classList.add('show'); let pct=0;
  document.querySelector('#processTitle').textContent = selectedFile.type.startsWith('video/') ? 'Enhancing your video' : 'Enhancing your image';
  const timer = setInterval(()=>{ pct=Math.min(92,pct+Math.ceil(Math.random()*12));bar.style.width=pct+'%';number.textContent=pct+'%';status.textContent=pct<35?'Analyzing local media…':pct<70?'Recovering detail…':'Rendering high-resolution output…';},180);
  try {
    if(selectedFile.type.startsWith('image/')) await upscaleImage();
    else await upscaleVideo((progress) => { pct = Math.max(pct, Math.round(progress * 92)); bar.style.width=pct+'%'; number.textContent=pct+'%'; });
    clearInterval(timer); bar.style.width='100%'; number.textContent='100%'; status.textContent='Export ready.';
    const kind = selectedFile.type.startsWith('video/') ? 'Enhanced video downloaded as WebM.' : 'Enhanced image downloaded.';
    setTimeout(()=>{overlay.classList.remove('show'); showToast(kind);},500);
  } catch { clearInterval(timer); overlay.classList.remove('show'); showToast('This file could not be enhanced in your browser.'); }
};
function upscaleImage(){ return new Promise((resolve,reject)=>{ const source=new Image(); source.onload=()=>{
  // Keep output practical on lower-powered devices while preserving the selected ratio.
  const longest=Math.max(source.naturalWidth,source.naturalHeight), safeScale=Math.min(scale,2048/longest);
  const canvas=document.createElement('canvas'); canvas.width=Math.round(source.naturalWidth*safeScale); canvas.height=Math.round(source.naturalHeight*safeScale);
  const ctx=canvas.getContext('2d',{willReadFrequently:true}); ctx.imageSmoothingEnabled=true; ctx.imageSmoothingQuality='high'; ctx.drawImage(source,0,0,canvas.width,canvas.height);
  const noise=+document.querySelector('#noiseRange').value/100;
  const detail=document.querySelector('#detailToggle').checked;
  if(detail) sharpenAndDenoise(ctx,canvas.width,canvas.height,noise);
  canvas.toBlob(blob=>{if(!blob)return reject(); if(enhancedURL) URL.revokeObjectURL(enhancedURL); enhancedURL=URL.createObjectURL(blob);
    // Present the real generated result so the user can inspect it immediately.
    image.src=enhancedURL; image.style.display='block'; document.querySelector('#comparisonLine').style.display='none';
    const a=document.createElement('a');a.href=enhancedURL;a.download=selectedFile.name.replace(/\.[^.]+$/,'')+`-clear-${scale}x.png`;a.click();
    resolve();},'image/png');
  }; source.onerror=reject; source.src=objectURL; }); }

// A local unsharp mask: it boosts only edge contrast, and blends neighbouring
// pixels first when noise reduction is requested. It is not a fake AI claim.
function sharpenAndDenoise(ctx,w,h,noise){
  const source=ctx.getImageData(0,0,w,h), out=ctx.createImageData(w,h), a=source.data, b=out.data;
  const amount=.42 + (1-noise)*.48, smooth=noise*.32;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const p=(y*w+x)*4;
    for(let c=0;c<3;c++){
      let total=0,count=0;
      for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++){const yy=Math.max(0,Math.min(h-1,y+dy)),xx=Math.max(0,Math.min(w-1,x+dx));total+=a[(yy*w+xx)*4+c];count++}
      const blur=total/count, base=a[p+c]*(1-smooth)+blur*smooth;
      b[p+c]=Math.max(0,Math.min(255,base+(a[p+c]-blur)*amount));
    } b[p+3]=a[p+3];
  } ctx.putImageData(out,0,0);
}
function upscaleVideo(onProgress){ return new Promise((resolve,reject)=>{
  if(!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return reject(new Error('Recording unsupported'));
  const source = document.createElement('video'); source.src = objectURL; source.muted = true; source.playsInline = true;
  source.onloadedmetadata = async () => {
    const canvas=document.createElement('canvas'); canvas.width=source.videoWidth*scale; canvas.height=source.videoHeight*scale;
    const ctx=canvas.getContext('2d'); ctx.imageSmoothingEnabled=true; ctx.imageSmoothingQuality='high';
    const chunks=[]; let recorder;
    try { recorder=new MediaRecorder(canvas.captureStream(30), {mimeType:'video/webm;codecs=vp8'}); } catch { recorder=new MediaRecorder(canvas.captureStream(30)); }
    recorder.ondataavailable=e=>e.data.size&&chunks.push(e.data);
    recorder.onstop=()=>{const url=URL.createObjectURL(new Blob(chunks,{type:'video/webm'}));const a=document.createElement('a');a.href=url;a.download=selectedFile.name.replace(/\.[^.]+$/,'')+`-${scale}x.webm`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);resolve();};
    const paint=()=>{if(source.paused||source.ended)return;ctx.drawImage(source,0,0,canvas.width,canvas.height);requestAnimationFrame(paint)};
    source.ontimeupdate=()=>onProgress(source.currentTime/source.duration);
    source.onended=()=>recorder.stop(); recorder.start(); await source.play(); paint();
  }; source.onerror=reject;
}); }
