/*
 * storage.js — Camada de persistência do Cartão de Esboço.
 * Tudo salvo no localStorage (offline-first, sem servidor).
 * ES Module: exporta as funções usadas pelo app.js.
 */
const SKETCHES_KEY = 'cartao-esboco:sketches';
const SEED_KEY = 'cartao-esboco:seed-v1';
const EXPORT_FILENAME = 'cartao-esboco-esbocos.json';

/* ---------- Utilitários ---------- */

// Gera um id curto único baseado em timestamp + aleatório.
function makeId() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

// Dispara evento para a UI reagir a mudanças (biblioteca re-renderiza).
function notify() {
  document.dispatchEvent(new CustomEvent('sketches-changed'));
}

/* ---------- Modelo ---------- */

// Retorna o tempo total do esboço em segundos (soma de todas as seções).
function totalSeconds(sketch) {
  return sketch.sections.reduce((acc, s) => acc + (s.min || 0) * 60 + (s.sec || 0), 0);
}

// Formata segundos como mm:ss (usado na biblioteca e no editor).
function formatSeconds(total) {
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

/* ---------- CRUD ---------- */

function all() {
  try {
    const raw = localStorage.getItem(SKETCHES_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function save(list) {
  localStorage.setItem(SKETCHES_KEY, JSON.stringify(list));
  notify();
}

function get(id) {
  return all().find((s) => s.id === id) || null;
}

// Cria ou atualiza um esboço (upsert pelo id).
function upsert(sketch) {
  const list = all();
  const now = new Date().toISOString();
  if (!sketch.createdAt) sketch.createdAt = now;
  sketch.updatedAt = now;
  const idx = list.findIndex((s) => s.id === sketch.id);
  if (idx === -1) {
    list.push(sketch);
  } else {
    list[idx] = sketch;
  }
  save(list);
  return sketch;
}

function remove(id) {
  const list = all().filter((s) => s.id !== id);
  save(list);
}

// Duplica um esboço (novo id, título com " (cópia)", mesma data de criação nova).
function duplicate(id) {
  const src = get(id);
  if (!src) return null;
  const copy = {
    ...src,
    id: makeId(),
    title: src.title + ' (cópia)',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    sections: src.sections.map((s) => ({ ...s, id: makeId() }))
  };
  const list = all();
  list.push(copy);
  save(list);
  return copy;
}

/* ---------- Esboço de exemplo na primeira abertura ---------- */

function seedExample() {
  if (localStorage.getItem(SEED_KEY)) return;
  const example = {
    id: makeId(),
    title: 'Exemplo: Discurso de 10 min',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    sections: [
      { id: makeId(), name: 'Introdução', min: 2, sec: 0, notes: 'Saudação e contexto.\n**Texto-chave:** João 15.5' },
      { id: makeId(), name: 'Ponto Principal 1', min: 3, sec: 0, notes: 'Argumento central.\n*Ilustração breve*' },
      { id: makeId(), name: 'Ponto Principal 2', min: 3, sec: 0, notes: 'Segundo argumento.\n==Frase de impacto== aqui.' },
      { id: makeId(), name: 'Conclusão', min: 2, sec: 0, notes: 'Resumo e apelo final.' }
    ]
  };
  const list = all();
  list.push(example);
  save(list);
  localStorage.setItem(SEED_KEY, '1');
}

/* ---------- Exportar / Importar ---------- */

// Monta o JSON de todos os esboços e força o download como arquivo .json.
function exportAllToFile() {
  const data = { exportedAt: new Date().toISOString(), sketches: all() };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = EXPORT_FILENAME;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// Lê um arquivo .json de importação e substitui todos os esboços (merge por id é evitado
// para manter a biblioteca previsível: importar = substituir, após confirmação do usuário).
function importFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        let list = Array.isArray(data) ? data : (Array.isArray(data.sketches) ? data.sketches : []);
        // Validação básica: garante estrutura mínima.
        list = list.filter((s) => s && typeof s.title === 'string' && Array.isArray(s.sections));
        list.forEach((s) => {
          s.id = s.id || makeId();
          s.createdAt = s.createdAt || new Date().toISOString();
          s.updatedAt = new Date().toISOString();
          s.sections = s.sections.map((sec) => ({ ...sec, id: sec.id || makeId() }));
        });
        save(list);
        resolve(list.length);
      } catch (e) {
        reject(new Error('Arquivo inválido: não é JSON de esboços.'));
      }
    };
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
    reader.readAsText(file);
  });
}

export {
  makeId,
  totalSeconds,
  formatSeconds,
  all,
  save,
  get,
  upsert,
  remove,
  duplicate,
  seedExample,
  exportAllToFile,
  importFromFile
};
