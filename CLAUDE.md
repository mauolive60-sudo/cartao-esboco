# Cartão de Esboço — CLAUDE.md

PWA offline-first, mobile-first, de "Cartão de Esboço": cartão digital de esboço para discursos e partes de reunião, com cronômetro discreto por seção no Modo Tribuna.

## Arquitetura

- **SPA em HTML5/CSS3/JS puro (ES Modules), zero dependências externas (nem CDNs).**
- `index.html` — 3 telas alternadas pela classe `.active` em `<section data-screen="...">`: `library`, `editor`, `tribuna`.
- `manifest.json` + `icons/icon.svg` — instalável como PWA (standalone, tema escuro).
- `sw.js` — Service Worker **cache-first**: pré-cache de todos os assets na instalação; no fetch, serve do cache e atualiza em background; fallback para `index.html` se tudo falhar (offline total depois do primeiro acesso). Versão do cache: `cartao-esboco-cache-v2` (incrementar ao mudar assets).
- `css/style.css` — mobile-first; breakpoints `>=600px` (tablet retrato) e `>=900px` (tablet paisagem/desktop). Variáveis CSS de ritmo: `--t-green`, `--t-yellow`, `--t-red`.
- `js/storage.js` — camada de dados: localStorage (`cartao-esboco:sketches`), CRUD, duplicar, seed do exemplo na primeira abertura (`cartao-esboco:seed-v1`), exportar/importar `.json` (substitui tudo, com confirmação). Dispara `sketches-changed` no document após cada mutação.
- `js/timer.js` — `SpeechTimer` (base `Date.now()`, tick a 100ms): cronômetro por seção + global contínuo; `paceOf()` define ritmo: normal ≤80% da seção, aviso >80% (amarelo), overtime (vermelho). Sem sons e sem piscar por design.
- `js/app.js` — orquestração: roteamento de telas, eventos delegados, editor dinâmico, Modo Tribuna (Wake Lock, fonte, gaveta de seções).

## Modelo de dados

Esboço: `{ id, title, sections: [{ id, name, min, sec, notes }], createdAt, updatedAt }`.
Seção: `{ id, name, min (minutos), sec (segundos 0-59), notes }`.
Tempo total = soma `min*60+sec` de todas as seções (segundos), exibido `mm:ss`.

## Convenções e regras

1. **Comentários em português**; nomes de ids/classes/funções em inglês (convenção do projeto), textos da UI em português.
2. **ES Modules**: `app.js` importa de `storage.js`/`timer.js`; nada global exposto no `window` além do necessário.
3. **Offline-first**: todo asset servido pelo SW cache-first; nunca dependa de rede para funcionar (dados em localStorage).
4. **Modo Tribuna escuro obrigatório** (`#121212`/`#0d0d0d`, contraste alto, fonte ajustável A-/A+ salva em `cartao-esboco:font-scale`, escala 0.75–2).
5. **Wake Lock** (`navigator.wakeLock.request('screen')`) ao iniciar o cronômetro; liberado ao pausar/sair; fallback silencioso em `try/catch` (nunca quebra o app se não houver suporte).
6. **Ritmo sem sons e sem piscar**: borda sutil verde (normal) → amarela (últimos 20% da seção) → vermelha discreta (passou do tempo), na barra superior e no conteúdo.
7. **Marcação simples nas notas**: `**negrito**`, `*itálico*`, `==destaque==` (textos bíblicos/frases-chave); HTML escapado antes de renderizar (`esc()`).
8. **Próxima seção** zera o cronômetro do bloco novo e **mantém o cronômetro global rodando**; Reiniciar zera tudo (global incluso).
9. Editor: título, seções ordenáveis (▲/▼), remover, soma total em tempo real; salvar = `upsert` no localStorage.
10. Exportar/Importar substitui toda a biblioteca após confirmação; arquivo padrão `cartao-esboco-esbocos.json`.
11. Esboço de exemplo pré-carregado apenas na primeira abertura (`seedExample()`), flag `cartao-esboco:seed-v1`.

## Como testar localmente

```bash
cd C:/Users/mauol/cartao-esboco
python3 -m http.server 8000
# abra http://localhost:8000 (localhost permite Service Worker mesmo sem HTTPS)
```

PWA offline-first: abra as DevTools (F12) → Application → Service Workers → "Offline" → recarregue: tudo deve continuar funcionando (biblioteca + tribuna já cacheados no primeiro acesso).
