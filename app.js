const DEFAULT_DECK = null;
let deck = null;
let originalDeck = null;
let selectedIndex = 0;
let presentIndex = 0;
let lastDirection = 'next';
let storageAvailable = true;
let saveTimer = null;

const $ = (id) => document.getElementById(id);
const clone = (obj) => JSON.parse(JSON.stringify(obj));
const safe = (value) => String(value ?? '');
const esc = (value) => safe(value).replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

init();

async function init(){
  computeTopOffset();
  window.addEventListener('resize', computeTopOffset);
  try{
    const res = await fetch('content.json', {cache:'no-store'});
    if(!res.ok) throw new Error('content.json could not be loaded');
    originalDeck = await res.json();
  }catch(err){
    showFileWarning();
    originalDeck = fallbackDeck();
  }
  deck = loadDraft(originalDeck);
  $('deckTitle').textContent = deck.meta?.title || 'FlowPitch';
  wireControls();
  renderAll();
  setupPdfExport();
}

function computeTopOffset(){
  const topbar = $('topbar');
  const height = topbar ? Math.ceil(topbar.getBoundingClientRect().height) : 74;
  document.documentElement.style.setProperty('--topOffset', `${height}px`);
}

function fallbackDeck(){
  return {
    meta:{deckId:'invest-melbourne-fallback',title:'Invest Melbourne · Advisory Board Interview Preparation',theme:'invest-editorial'},
    slides:[{type:'title',eyebrow:'SECTION ONE',headline:'INVEST MELBOURNE · ADVISORY BOARD Interview Preparation',subheadline:'City of Melbourne, 2026',label:'CANDIDATE BRIEF',name:'Dr. Stephen Rando',role:'Advisory Board Candidacy',body:'Open through a simple local server to load the full content.json file.',metrics:[{value:'$115B',label:'INVESTMENT ECONOMY'}],nav:['BOARD BRIEF']}]
  };
}

function showFileWarning(){
  const div = document.createElement('div');
  div.className = 'file-warning';
  div.innerHTML = '<strong>Local file notice</strong><p>Some browsers block fetch("content.json") when opening index.html directly. Run a simple local server in this folder, for example <code>python -m http.server</code>, then open the shown localhost address.</p>';
  document.body.appendChild(div);
}

function storageKey(){ return `flowpitch:${deck?.meta?.deckId || originalDeck?.meta?.deckId || 'deck'}:draft`; }
function loadDraft(base){
  try{
    localStorage.setItem('__flowpitch_test','1'); localStorage.removeItem('__flowpitch_test');
    const raw = localStorage.getItem(`flowpitch:${base.meta.deckId}:draft`);
    return raw ? JSON.parse(raw) : clone(base);
  }catch(e){ storageAvailable = false; $('storageHint') && ($('storageHint').textContent = 'Autosave unavailable; edits stay in memory.'); return clone(base); }
}
function autosave(){
  if(!storageAvailable) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try{ localStorage.setItem(storageKey(), JSON.stringify(deck)); }
    catch(e){ storageAvailable = false; $('storageHint').textContent = 'Autosave unavailable; edits stay in memory.'; }
  }, 180);
}

function wireControls(){
  $('presentBtn').addEventListener('click', enterPresentMode);
  $('downloadJsonBtn').addEventListener('click', downloadJson);
  $('resetDeckBtn').addEventListener('click', resetDeck);
  $('addSlideBtn').addEventListener('click', addSlide);
  $('duplicateSlideBtn').addEventListener('click', duplicateSlide);
  $('deleteSlideBtn').addEventListener('click', deleteSlide);
  $('moveUpBtn').addEventListener('click', () => moveSlide(-1));
  $('moveDownBtn').addEventListener('click', () => moveSlide(1));
  $('slideType').addEventListener('change', (e)=> changeSlideType(e.target.value));
  $('speakerNote').addEventListener('input', (e)=>{ deck.slides[selectedIndex].note = e.target.value; autosave(); });
  $('prevBtn').addEventListener('click', () => goPresent(-1));
  $('nextBtn').addEventListener('click', () => goPresent(1));
  document.addEventListener('keydown', onKey);
}

function renderAll(){ renderThumbs(); renderEditor(); updateInspector(); }
function renderThumbs(){
  const rail = $('thumbRail'); rail.innerHTML = '';
  deck.slides.forEach((slide,i)=>{
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = `thumb ${i===selectedIndex?'active':''}`;
    btn.innerHTML = `<div class="thumb-num">${String(i+1).padStart(2,'0')}</div><div class="thumb-frame">${renderSlide(slide,i,'thumbnail')}</div>`;
    btn.addEventListener('click',()=>{ selectedIndex=i; renderAll(); });
    rail.appendChild(btn);
  });
}
function renderEditor(){
  $('editorCanvas').innerHTML = renderSlide(deck.slides[selectedIndex], selectedIndex, 'edit');
  bindEditable($('editorCanvas'));
}
function updateInspector(){
  $('slideType').value = deck.slides[selectedIndex].type || 'content';
  $('speakerNote').value = deck.slides[selectedIndex].note || '';
}

function editable(path, value, tag='div', cls='', attrs=''){
  return `<${tag} class="${cls}" ${attrs} ${currentEditableAttr(path)}>${esc(value)}</${tag}>`;
}
function currentEditableAttr(path){ return `contenteditable="true" spellcheck="true" data-edit-path="${path}"`; }
function itemPath(base, index, key){ return `${base}.${index}.${key}`; }
function renderEditableText(path, value, tag, cls, attrs=''){ return editable(path,value,tag,cls,attrs); }

function renderSlide(slide, index, mode='present'){
  const activeClass = mode === 'present' ? ' is-active' : '';
  const edit = mode === 'edit';
  const attrs = mode === 'present' ? `data-dir="${lastDirection}"` : '';
  const S = (field, tag='div', cls='', extra='') => edit ? renderEditableText(`slides.${index}.${field}`, slide[field], tag, cls, extra) : `<${tag} class="${cls}" ${extra}>${esc(slide[field])}</${tag}>`;
  const A = (n=0) => mode === 'present' ? `data-animate style="--d:${n}"` : '';
  const editableField = (path,value,tag,cls,extra='') => edit ? renderEditableText(path,value,tag,cls,extra) : `<${tag} class="${cls}" ${extra}>${esc(value)}</${tag}>`;
  const spans = (text) => esc(text).replace('governance is not the cost of investment — it is the condition of it.','<span class="accent">governance is not the cost of investment — it is the condition of it.</span>');

  if(slide.type === 'title'){
    return `<article class="slide title-slide${activeClass}" ${attrs}>
      <div class="title-layout">
        <div ${A(0)}>${editableField(`slides.${index}.headline`, slide.headline, 'div', 'slide-kicker')}</div>
        <div ${A(1)}>${editableField(`slides.${index}.label`, slide.label, 'div', 'slide-label title-label')}${editableField(`slides.${index}.name`, slide.name, 'div', 'name')}${editableField(`slides.${index}.role`, slide.role, 'div', 'role')}</div>
        <div ${A(2)}>${editableField(`slides.${index}.body`, slide.body, 'p', 'title-body')}</div>
        <div class="metric-row" ${A(3)}>${(slide.metrics||[]).map((m,j)=>`<div class="metric"><div class="metric-value" ${edit?currentEditableAttr(`slides.${index}.metrics.${j}.value`):'data-count'}>${esc(m.value)}</div><div class="metric-label" ${edit?currentEditableAttr(`slides.${index}.metrics.${j}.label`):''}>${esc(m.label)}</div></div>`).join('')}</div>
        <div class="nav-strip" ${A(4)}>${(slide.nav||[]).map((n,j)=>`<span ${edit?currentEditableAttr(`slides.${index}.nav.${j}`):''}>${esc(n)}</span>`).join('')}</div>
        <div class="slide-kicker" ${A(5)}>${edit ? `<span ${currentEditableAttr(`slides.${index}.eyebrow`)}>${esc(slide.eyebrow)}</span>` : esc(slide.eyebrow)}</div>
      </div>
    </article>`;
  }

  if(slide.type === 'fit'){
    return `<article class="slide fit-slide${activeClass}" ${attrs}>
      <div class="board-grid">
        <div ${A(0)}>${S('headline','h1','')}${S('subheadline','p','sub')}</div>
        <div class="purpose-box" ${A(1)}>${(slide.cards||[]).map((c,j)=>`<section class="purpose-card" data-animate style="--d:${j+2}"><h3 ${edit?currentEditableAttr(`slides.${index}.cards.${j}.title`):''}>${esc(c.title)}</h3><p ${edit?currentEditableAttr(`slides.${index}.cards.${j}.body`):''}>${esc(c.body)}</p></section>`).join('')}</div>
      </div>
      <div ${A(6)}><div class="section-label" ${edit?currentEditableAttr(`slides.${index}.sectionLabel`):''}>${esc(slide.sectionLabel)}</div><div class="quote-box"><p ${edit?currentEditableAttr(`slides.${index}.quote`):''}>“${esc(slide.quote)}”</p></div></div>
    </article>`;
  }

  if(slide.type === 'section'){
    return `<article class="slide section-slide${activeClass}" ${attrs}>
      <div class="slide-kicker" ${A(0)}>${edit?`<span ${currentEditableAttr(`slides.${index}.eyebrow`)}>${esc(slide.eyebrow)}</span>`:esc(slide.eyebrow)}</div>
      <div class="rule" ${A(1)}></div>
      <div ${A(2)}>${S('headline','h1','')}${S('subheadline','p','sub')}</div>
      <div class="section-metrics" ${A(3)}>${(slide.metrics||[]).map((m,j)=>`<div class="section-metric"><div class="metric-value" ${edit?currentEditableAttr(`slides.${index}.metrics.${j}.value`):'data-count'}>${esc(m.value)}</div><div class="metric-label" ${edit?currentEditableAttr(`slides.${index}.metrics.${j}.label`):''}>${esc(m.label)}</div></div>`).join('')}</div>
      <p class="sub" ${A(4)} ${edit?currentEditableAttr(`slides.${index}.quote`):''}>— ${esc(slide.quote)}</p>
    </article>`;
  }

  if(slide.type === 'cards'){
    return `<article class="slide contribution-slide${activeClass}" ${attrs}>
      <div ${A(0)}>${S('headline','h1','')}${S('subheadline','p','sub')}</div>
      <div class="contribution-list">${(slide.cards||[]).map((c,j)=>`<section class="contribution-card" data-animate style="--d:${j+1}">
        <div class="card-eyebrow" ${edit?currentEditableAttr(`slides.${index}.cards.${j}.eyebrow`):''}>${esc(c.eyebrow)}</div>
        <div class="tag-row">${(c.tags||[]).map((t,k)=>`<span class="tag" ${edit?currentEditableAttr(`slides.${index}.cards.${j}.tags.${k}`):''}>${esc(t)}</span>`).join('')}</div>
        <h3 ${edit?currentEditableAttr(`slides.${index}.cards.${j}.title`):''}>${esc(c.title)}</h3>
        <p ${edit?currentEditableAttr(`slides.${index}.cards.${j}.body`):''}>${esc(c.body)}</p>
      </section>`).join('')}</div>
    </article>`;
  }

  if(slide.type === 'closing'){
    return `<article class="slide closing${activeClass}" ${attrs}>
      <div class="slide-kicker" ${A(0)}>${edit?`<span ${currentEditableAttr(`slides.${index}.eyebrow`)}>${esc(slide.eyebrow)}</span>`:esc(slide.eyebrow)}</div>
      ${edit ? S('headline','h1','quote-main') : `<h1 class="quote-main" ${A(1)}>“${spans(slide.headline)}”</h1>`}
      <div class="cta" ${A(2)} ${edit?currentEditableAttr(`slides.${index}.cta`):''}>${esc(slide.cta)}</div>
    </article>`;
  }

  return `<article class="slide${activeClass}" ${attrs}>
    <div ${A(0)}>${S('headline','h1','')}${S('subheadline','p','sub')}</div>
    <div class="generic-grid" ${A(1)}>${(slide.cards||slide.bullets||[]).map((it,j)=> typeof it === 'string' ? `<div class="generic-card" ${edit?currentEditableAttr(`slides.${index}.bullets.${j}`):''}>${esc(it)}</div>` : `<div class="generic-card"><h3 ${edit?currentEditableAttr(`slides.${index}.cards.${j}.title`):''}>${esc(it.title)}</h3><p ${edit?currentEditableAttr(`slides.${index}.cards.${j}.body`):''}>${esc(it.body)}</p></div>`).join('')}</div>
  </article>`;
}

function bindEditable(root){
  root.querySelectorAll('[contenteditable="true"]').forEach(el=>{
    el.addEventListener('paste', (e)=>{ e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain')); });
    el.addEventListener('input', ()=>{ setPath(deck, el.dataset.editPath, el.textContent); autosave(); });
    el.addEventListener('blur', ()=>{ renderThumbs(); });
  });
}
function setPath(obj,path,value){
  const parts = path.split('.');
  let cur = obj;
  for(let i=0;i<parts.length-1;i++) cur = cur[parts[i]];
  cur[parts.at(-1)] = value;
}

function enterPresentMode(){
  presentIndex = selectedIndex; lastDirection = 'next';
  $('app').style.opacity = '0';
  setTimeout(()=>{ $('app').hidden = true; $('presenter').hidden = false; renderPresent(); $('presenter').requestFullscreen?.().catch(()=>{}); }, 180);
}
function exitPresentMode(){
  if(document.fullscreenElement) document.exitFullscreen?.().catch(()=>{});
  $('presenter').hidden = true; $('app').hidden = false; $('app').style.opacity = '1'; selectedIndex = presentIndex; renderAll();
}
function renderPresent(){
  $('presentStage').innerHTML = renderSlide(deck.slides[presentIndex], presentIndex, 'present');
  const slide = $('presentStage').querySelector('.slide');
  requestAnimationFrame(()=> slide?.classList.add('is-active'));
  $('slideCounter').textContent = `${presentIndex+1} / ${deck.slides.length}`;
  $('presentProgress').style.width = `${((presentIndex+1)/deck.slides.length)*100}%`;
}
function goPresent(delta){
  const next = Math.max(0, Math.min(deck.slides.length-1, presentIndex + delta));
  if(next === presentIndex) return;
  lastDirection = delta > 0 ? 'next' : 'prev'; presentIndex = next; renderPresent();
}
function onKey(e){
  if($('presenter').hidden) return;
  if(e.key === 'Escape') exitPresentMode();
  if(e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); goPresent(1); }
  if(e.key === 'ArrowLeft') goPresent(-1);
}

function addSlide(){
  const slide = {type:'content',headline:'New slide headline',subheadline:'Add your supporting message here.',cards:[{title:'Editable card title',body:'Editable card body.'}],note:''};
  deck.slides.splice(selectedIndex+1,0,slide); selectedIndex++; autosave(); renderAll();
}
function duplicateSlide(){ deck.slides.splice(selectedIndex+1,0,clone(deck.slides[selectedIndex])); selectedIndex++; autosave(); renderAll(); }
function deleteSlide(){
  if(deck.slides.length === 1){ deck.slides[0] = {type:'content',headline:'Empty slide',subheadline:'Start writing here.',cards:[{title:'Editable title',body:'Editable body'}]}; }
  else { deck.slides.splice(selectedIndex,1); selectedIndex = Math.max(0, selectedIndex-1); }
  autosave(); renderAll();
}
function moveSlide(dir){
  const target = selectedIndex + dir; if(target<0 || target>=deck.slides.length) return;
  [deck.slides[selectedIndex], deck.slides[target]] = [deck.slides[target], deck.slides[selectedIndex]];
  selectedIndex = target; autosave(); renderAll();
}
function changeSlideType(type){ deck.slides[selectedIndex].type = type; ensureDefaults(deck.slides[selectedIndex]); autosave(); renderAll(); }
function ensureDefaults(s){
  s.headline ??= 'Editable headline'; s.subheadline ??= 'Editable supporting line'; s.note ??= '';
  if(['cards','fit','content'].includes(s.type)) s.cards ??= [{title:'Editable title',body:'Editable body'}];
  if(s.type === 'closing') s.cta ??= 'Editable CTA';
  if(s.type === 'section') s.metrics ??= [{value:'01',label:'Editable label'}];
}
function downloadJson(){
  const blob = new Blob([JSON.stringify(deck,null,2)],{type:'application/json'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'content.json'; a.click(); URL.revokeObjectURL(a.href);
}
function resetDeck(){
  try{ localStorage.removeItem(`flowpitch:${originalDeck.meta.deckId}:draft`); }catch(e){}
  deck = clone(originalDeck); selectedIndex = 0; autosave(); $('deckTitle').textContent = deck.meta?.title || 'FlowPitch'; renderAll();
}

function loadScript(src){
  return new Promise((resolve,reject)=>{
    if([...document.scripts].some(s=>s.src===src)) return resolve();
    const s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = reject; document.head.appendChild(s);
  });
}
function setupPdfExport(){
  $('exportPdfBtn').addEventListener('click', async ()=>{
    const btn = $('exportPdfBtn'); const old = btn.textContent; btn.disabled = true; btn.textContent = 'Exporting…'; document.body.classList.add('exportingPdf');
    try{
      await loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
      await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({orientation:'landscape', unit:'px', format:[1920,1080], compress:true});
      for(let i=0;i<deck.slides.length;i++){
        const stage = document.createElement('div'); stage.id = 'pdfStage'; stage.innerHTML = renderSlide(deck.slides[i], i, 'present'); document.body.appendChild(stage);
        stage.querySelector('.slide')?.classList.add('is-active');
        const canvas = await html2canvas(stage, {backgroundColor:'#050611', scale:Math.max(window.devicePixelRatio||1,2), useCORS:true});
        const img = canvas.toDataURL('image/png');
        if(i>0) pdf.addPage([1920,1080], 'landscape');
        pdf.addImage(img, 'PNG', 0, 0, 1920, 1080);
        stage.remove();
      }
      pdf.save('FlowPitch.pdf');
    }catch(e){
      alert('PDF export could not load its CDN libraries. Please allow cdnjs.cloudflare.com or self-host html2canvas and jsPDF.');
    }finally{
      document.body.classList.remove('exportingPdf'); btn.disabled = false; btn.textContent = old;
    }
  });
}
