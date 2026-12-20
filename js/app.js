/*
 * app.js — Orquestração da UI do Cartão de Esboço (ES Module).
 * Telas: Biblioteca -> Editor -> Modo Tribuna.
 * Sem frameworks: eventos delegados, template strings e localStorage.
 */
import { seedExample, all, get, upsert, remove, duplicate, exportAllToFile, importFromFile, makeId, totalSeconds, formatSeconds } from './storage.js';
import { SpeechTimer, fmtHMS, fmtMM } from './timer.js';

/* ==================== Estado global ==================== */
const state = {
  editing: null,        // esboço sendo editado (objeto em memória)
  tribunaSketch: null,  // esboço aberto no Modo Tribuna
  fontScale: 1,
  wakeSentinel: null    // Screen Wake Lock ativo
};

/* ==================== Helpers ==================== */
const $ = (sel, root) => (root || document).querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

// Renderiza notas com marcação simples: **negrito**, *itálico*, ==destaque== (textos bíblicos/frases-chave).
function renderNotes(text) {
  const safe = esc(text || '');
  return safe
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/==(.+?)==/g, '<mark>$1</mark>');
}

function showScreen(name) {
  document.querySelectorAll('.screen').forEach((el) => el.classList.remove('active'));
  $(`[data-screen="${name}"]`).classList.add('active');
  window.scrollTo(0, 0);
}

/* ==================== Biblioteca ==================== */
function renderLibrary() {
  const list = all();
  const ul = $('#sketch-list');
  ul.innerHTML = '';
  const empty = $('#empty-state');
  if (!list.length) { empty.hidden = false; return; }
  empty.hidden = true;
  list.forEach((s) => {
    const total = totalSeconds(s);
    const li = document.createElement('li');
    li.className = 'sketch-card';
    li.innerHTML = `
      <div>
        <h3 class="sketch-card-title">${esc(s.title)}</h3>
        <div class="sketch-card-meta">
          <span>Total: ${formatSeconds(total)}</span>
          <span>Seções: ${s.sections.length}</span>
          <span>Editado: ${new Date(s.updatedAt).toLocaleDateString('pt-BR')}</span>
        </div>
      </div>
      <div class="sketch-card-actions">
        <button type="button" class="btn btn-small" data-action="edit" data-id="${s.id}">Editar</button>
        <button type="button" class="btn btn-small" data-action="duplicate" data-id="${s.id}">Duplicar</button>
        <button type="button" class="btn btn-small" data-action="delete" data-id="${s.id}">Excluir</button>
        <button type="button" class="btn btn-small btn-primary" data-action="tribuna" data-id="${s.id}">Modo Tribuna</button>
      </div>`;
    ul.appendChild(li);
  });
}

/* ==================== Editor ==================== */
function openEditor(sketch) {
  state.editing = { id: sketch.id || makeId(), title: sketch.title || '', sections: (sketch.sections || []).map((s) => ({ ...s, id: s.id || makeId() })) };
  // snapshot para detectar edições não salvas ao voltar
  state.editingOriginal = JSON.stringify({ title: sketch.title || '', sections: sketch.sections || [] });
  $('#edit-title').value = state.editing.title;
  renderSections();
  updateEditorTotal();
  showScreen('editor');
}

function renderSections() {
  const container = $('#sections-container');
  container.innerHTML = '';
  state.editing.sections.forEach((sec, i) => {
    const div = document.createElement('div');
    div.className = 'section-card';
    div.dataset.id = sec.id;
    div.innerHTML = `
      <div class="section-row">
        <input type="text" class="section-name-input" data-field="name" value="${esc(sec.name)}" placeholder="Ex.: Introdução" maxlength="60">
        <input type="number" class="section-time-input" data-field="min" value="${sec.min || 0}" min="0" max="180" title="minutos">
        <span>min</span>
        <input type="number" class="section-time-input" data-field="sec" value="${sec.sec || 0}" min="0" max="59" title="segundos">
        <span>seg</span>
        <span class="section-move-btns">
          <button type="button" class="btn btn-small" data-action="move-up" data-id="${sec.id}" title="Subir">▲</button>
          <button type="button" class="btn btn-small" data-action="move-down" data-id="${sec.id}" title="Descer">▼</button>
          <button type="button" class="btn btn-small section-remove" data-action="remove-section" data-id="${sec.id}" title="Remover seção">✕</button>
        </span>
      </div>
      <textarea class="section-notes" data-field="notes" placeholder="Tópicos da seção... Use **negrito**, *itálico* e ==destaque== para textos bíblicos ou frases-chave.">${esc(sec.notes || '')}</textarea>`;
    container.appendChild(div);
  });
}

function updateEditorTotal() {
  const total = state.editing.sections.reduce((acc, s) => acc + (s.min || 0) * 60 + (s.sec || 0), 0);
  $('#edit-total').textContent = formatSeconds(total);
}

// Sincroniza campo alterado no esboço em memória.
function syncEditorField(sectionId, field, value) {
  const sec = state.editing.sections.find((s) => s.id === sectionId);
  if (!sec) return;
  if (field === 'min' || field === 'sec') {
    const n = parseInt(value, 10);
    sec[field] = Number.isFinite(n) && n >= 0 ? n : 0;
    if (field === 'sec' && sec.sec > 59) sec.sec = 59;
    if (field === 'min' && sec.min > 180) sec.min = 180;
  } else {
    sec[field] = value;
  }
  updateEditorTotal();
}

/* ==================== Modo Tribuna ==================== */
let speechTimer = null;

function tribunaBindSketch(sketch) {
  state.tribunaSketch = sketch;
  speechTimer = new SpeechTimer({
    sections: sketch.sections.map((s) => ({ id: s.id, name: s.name, min: s.min || 0, sec: s.sec || 0, notes: s.notes || '' })),
    onTick: renderTribunaTick
  });
  applyFontScale();
  speechTimer.tick(); // renderiza o primeiro bloco sem iniciar o cronômetro
  showScreen('tribuna');
}

function renderTribunaTick(t) {
  if (!t || !t.section) return;
  const sec = t.section;
  $('#strip-section-name').textContent = sec.name || 'Sem nome';
  $('#strip-section-timer').textContent = fmtHMS(t.sectionElapsed);
  $('#strip-total-rest').textContent = fmtMM(t.totalRest);
  const paceEl = $('#strip-pace-block');
  paceEl.className = 'strip-block strip-pace-border ' + t.pace.status;
  $('#strip-pace-text').textContent = t.pace.label;

  // Conteúdo do bloco atual
  const content = $('#block-content');
  content.className = 'block-content pace-' + t.pace.status;
  content.innerHTML = `
    <div class="block-name-head">${esc(sec.name || 'Sem nome')}</div>
    ${renderNotes(sec.notes)}`;

  // Prévia discreta do próximo bloco no rodapé
  const next = speechTimer.sections[t.idx + 1];
  const prevEl = $('#next-preview');
  if (next) {
    $('#next-name').textContent = next.name + ' — ' + fmtMM(next.min * 60 + next.sec);
    prevEl.hidden = false;
  } else {
    prevEl.hidden = true;
  }

  // Botão play/pause
  const playBtn = $('#btn-playpause');
  playBtn.classList.toggle('paused', !t.running);
  playBtn.textContent = t.running ? '❚❚' : '▶';
  playBtn.title = t.running ? 'Pausar' : 'Iniciar';
}

/* Gaveta de seções (olhar adiante) */
function renderDrawer() {
  const list = $('#drawer-list');
  list.innerHTML = '';
  speechTimer.sections.forEach((s, i) => {
    const li = document.createElement('li');
    li.className = 'drawer-item' + (i === speechTimer.idx ? ' active' : '');
    li.innerHTML = `
      <span>${esc(s.name || 'Sem nome')} — ${fmtMM(s.min * 60 + s.sec)}</span>
      <button type="button" class="btn btn-small" data-drawer-view="${i}">Ver</button>`;
    list.appendChild(li);
  });
}

/* Wake Lock: ativa ao iniciar o cronômetro, fallback silencioso */
async function requestWakeLock() {
  try {
    if (!state.wakeSentinel && navigator.wakeLock) {
      state.wakeSentinel = await navigator.wakeLock.request('screen');
      state.wakeSentinel.addEventListener('release', () => { state.wakeSentinel = null; });
    }
  } catch (e) { /* fallback silencioso: navegador sem suporte ou recusa */ }
}
function releaseWakeLock() {
  if (state.wakeSentinel) {
    try { state.wakeSentinel.release().catch(() => {}); } catch (e) {}
    state.wakeSentinel = null;
  }
}

/* Fonte do Tribuna */
function applyFontScale() {
  document.documentElement.style.setProperty('--tribuna-font', (22 * state.fontScale) + 'px');
  try { localStorage.setItem('cartao-esboco:font-scale', String(state.fontScale)); } catch (e) {}
}

/* ==================== Inicialização ==================== */
function init() {
  seedExample();

  // Registra o Service Worker (offline-first)
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  // escala de fonte salva
  try {
    const saved = parseFloat(localStorage.getItem('cartao-esboco:font-scale'));
    if (Number.isFinite(saved)) state.fontScale = Math.min(2, Math.max(0.75, saved));
  } catch (e) {}

  renderLibrary();
  document.addEventListener('sketches-changed', renderLibrary);
  bindEvents();
}

/* ==================== Eventos ==================== */
function bindEvents() {
  /* ---- Biblioteca ---- */
  $('#btn-new').addEventListener('click', () => openEditor({ id: null, title: '', sections: [] }));
  $('#btn-export').addEventListener('click', () => exportAllToFile());
  $('#btn-import').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    e.target.value = '';
    if (!confirm('Importar substituirá todos os esboços atuais. Continuar?')) return;
    try {
      const n = await importFromFile(file);
      alert(n + ' esboço(s) importado(s).');
    } catch (err) {
      alert(err.message);
    }
  });
  $('#sketch-list').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = btn.dataset.id;
    const action = btn.dataset.action;
    if (action === 'edit') openEditor(get(id));
    if (action === 'duplicate') duplicate(id);
    if (action === 'delete') { if (confirm('Excluir este esboço?')) remove(id); }
    if (action === 'tribuna') tribunaBindSketch(get(id));
  });

  /* ---- Editor ---- */
  $('.btn-back').addEventListener('click', () => {
    const now = JSON.stringify({ title: state.editing.title, sections: state.editing.sections });
    if (state.editingOriginal !== now && !confirm('Há alterações não salvas. Descartar?')) return;
    showScreen('library');
  });
  $('#btn-save').addEventListener('click', () => {
    state.editing.title = $('#edit-title').value.trim() || 'Sem título';
    upsert(state.editing);
    showScreen('library');
  });
  $('#btn-add-section').addEventListener('click', () => {
    state.editing.sections.push({ id: makeId(), name: '', min: 0, sec: 0, notes: '' });
    renderSections();
    updateEditorTotal();
  });
  $('#sections-container').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = btn.dataset.id;
    const i = state.editing.sections.findIndex((s) => s.id === id);
    if (i === -1) return;
    if (btn.dataset.action === 'remove-section') state.editing.sections.splice(i, 1);
    if (btn.dataset.action === 'move-up' && i > 0) {
      [state.editing.sections[i - 1], state.editing.sections[i]] = [state.editing.sections[i], state.editing.sections[i - 1]];
    }
    if (btn.dataset.action === 'move-down' && i < state.editing.sections.length - 1) {
      [state.editing.sections[i], state.editing.sections[i + 1]] = [state.editing.sections[i + 1], state.editing.sections[i]];
    }
    renderSections();
    updateEditorTotal();
  });
  $('#sections-container').addEventListener('input', (e) => {
    const el = e.target;
    if (!el.dataset.field) return;
    const card = el.closest('.section-card');
    if (!card) return;
    syncEditorField(card.dataset.id, el.dataset.field, el.value);
    // devolve o valor normalizado ao campo numérico (ex.: campo limpo volta a 0)
    if (el.dataset.field === 'min' || el.dataset.field === 'sec') {
      const sec = state.editing.sections.find((s) => s.id === card.dataset.id);
      if (sec) el.value = sec[el.dataset.field];
    }
  });

  /* ---- Tribuna ---- */
  const exitTribuna = () => {
    speechTimer.stop();
    releaseWakeLock();
    closeDrawer();
    if (sectionModal) sectionModal.hidden = true;
    showScreen('library');
  };
  $('#btn-exit-tribuna-bottom').addEventListener('click', exitTribuna);
  $('#font-dec').addEventListener('click', () => { state.fontScale = Math.max(0.75, state.fontScale - 0.125); applyFontScale(); });
  $('#font-inc').addEventListener('click', () => { state.fontScale = Math.min(2, state.fontScale + 0.125); applyFontScale(); });

  $('#btn-playpause').addEventListener('click', () => {
    speechTimer.toggle();
    if (speechTimer.running) requestWakeLock();
    else releaseWakeLock();
  });
  $('#btn-prev-section').addEventListener('click', () => speechTimer.prevSection());
  $('#btn-next-section').addEventListener('click', () => speechTimer.nextSection());
  $('#btn-restart').addEventListener('click', () => {
    if (!confirm('Reiniciar tudo (seções e cronômetros)?')) return;
    speechTimer.restartAll();
    if (speechTimer.running) requestWakeLock();
  });
  $('#btn-sections-drawer').addEventListener('click', () => {
    renderDrawer();
    $('#sections-drawer').hidden = false;
  });
  const closeDrawer = () => { $('#sections-drawer').hidden = true; };
  $('#drawer-close').addEventListener('click', closeDrawer);
  // clica fora (no fundo da gaveta) fecha
  $('#sections-drawer').addEventListener('click', (e) => {
    if (e.target === $('#sections-drawer')) closeDrawer();
  });
  // Esc fecha gaveta e modal
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeDrawer();
      if (sectionModal) sectionModal.hidden = true;
    }
  });
  $('#drawer-list').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-drawer-view]');
    if (!btn) return;
    const i = parseInt(btn.dataset.drawerView, 10);
    const sec = speechTimer.sections[i];
    if (!sec) return;
    // modal simples de leitura da seção (não altera o andamento)
    showSectionModal(sec);
  });
}

/* Modal de leitura de seção no Tribuna */
let sectionModal = null;
function showSectionModal(sec) {
  if (!sectionModal) {
    sectionModal = document.createElement('aside');
    sectionModal.className = 'sections-drawer';
    document.querySelector('#screen-tribuna').appendChild(sectionModal);
  }
  sectionModal.innerHTML = `
    <header class="drawer-header"><span>${esc(sec.name)}</span>
      <button type="button" class="btn btn-small" id="modal-close" title="Fechar">✕</button>
    </header>
    <div class="block-content">${renderNotes(sec.notes)}</div>`;
  sectionModal.hidden = false;
  sectionModal.querySelector('#modal-close').addEventListener('click', () => { sectionModal.hidden = true; });
  // clica no fundo do modal fecha
  sectionModal.addEventListener('click', (e) => {
    if (e.target === sectionModal) sectionModal.hidden = true;
  });
}

document.addEventListener('DOMContentLoaded', init);
