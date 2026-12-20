/*
 * timer.js — Motor de cronômetros do Cartão de Esboço (Modo Tribuna).
 * ES Module. Usa Date.now() como base (preciso mesmo com aba em background);
 * setInterval só dispara as atualizações de tela a cada 100ms.
 * Sem sons e sem piscar: o ritmo é indicado apenas por cores sutis.
 */
const TICK_MS = 100;

// Estados de ritmo de uma seção com duração D segundos e tempo decorrido e segundos.
//  - normal:  e <= D * 0.80  -> verde/neutro
//  - warning: D*0.80 < e <= D -> amarelo (últimos 20%)
//  - overtime: e > D          -> vermelho discreto
function paceOf(elapsedSec, durationSec) {
  if (durationSec <= 0) return { status: 'normal', label: '—' };
  if (elapsedSec > durationSec) return { status: 'overtime', label: 'passou do tempo' };
  if (elapsedSec > durationSec * 0.8) return { status: 'warning', label: 'últimos 20%' };
  return { status: 'normal', label: 'normal' };
}

function fmtHMS(totalSec) {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = Math.floor(totalSec % 60);
  return (
    String(h).padStart(2, '0') + ':' +
    String(m).padStart(2, '0') + ':' +
    String(s).padStart(2, '0')
  );
}

function fmtMM(totalSec) {
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

class SpeechTimer {
  /*
   * opcoes = {
   *   sections: [{ id, name, min, sec }], // plano do discurso
   *   onTick: ({sectionElapsed, globalElapsed, section, pace, idx}) => void
   * }
   */
  constructor(opts) {
    this.opts = opts || {};
    this.sections = this.opts.sections || [];
    this.resetState();
  }

  resetState() {
    this.running = false;          // cronômetro global rodando?
    this.globalStart = null;      // timestamp do início/retomada global
    this.globalPauseTotal = 0;    // segundos acumulados antes da pausa atual
    this.sectionStart = null;
    this.sectionPauseTotal = 0;
    this.idx = 0;                 // índice da seção atual
    this.tickTimer = null;
  }

  /* ---------- acesso ---------- */

  currentSection() {
    return this.sections[this.idx] || null;
  }

  // Segundos decorridos na seção atual (considerando pausas).
  sectionElapsedSec() {
    if (!this.running) return this.sectionPauseTotal;
    return this.sectionPauseTotal + (Date.now() - this.sectionStart) / 1000;
  }

  globalElapsedSec() {
    if (!this.running) return this.globalPauseTotal;
    return this.globalPauseTotal + (Date.now() - this.globalStart) / 1000;
  }

  // Segundos restantes do plano total (global), nunca negativo na exibição.
  totalRestSec() {
    const total = this.sections.reduce((acc, s) => acc + s.min * 60 + s.sec, 0);
    return Math.max(0, total - this.globalElapsedSec());
  }

  /* ---------- controle ---------- */

  start() {
    if (this.running) return;
    this.running = true;
    const now = Date.now();
    this.globalStart = now;
    this.sectionStart = now;
    this.tickTimer = setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  pause() {
    if (!this.running) return;
    clearInterval(this.tickTimer);
    this.tickTimer = null;
    this.running = false;
    // congela os acumuladores
    this.globalPauseTotal += (Date.now() - this.globalStart) / 1000;
    this.sectionPauseTotal += (Date.now() - this.sectionStart) / 1000;
    this.tick();
  }

  toggle() {
    if (this.running) this.pause();
    else this.start();
  }

  // Avança para a próxima seção: zera o cronômetro da seção nova,
  // mas o cronômetro global continua rodando sem resetar.
  nextSection() {
    if (this.idx >= this.sections.length - 1) return false;
    this.jumpTo(this.idx + 1);
    return true;
  }

  prevSection() {
    if (this.idx <= 0) return false;
    this.jumpTo(this.idx - 1);
    return true;
  }

  // Troca de seção preservando o tempo global e o estado de execução.
  jumpTo(newIdx) {
    // congela o contador da seção atual antes de trocar
    if (this.running) {
      this.sectionPauseTotal += (Date.now() - this.sectionStart) / 1000;
    }
    this.idx = newIdx;
    this.sectionStart = Date.now();
    this.sectionPauseTotal = 0;
    this.tick();
  }

  // Reinicia tudo: seções, cronômetros (global incluso) e estado.
  restartAll() {
    const wasRunning = this.running;
    this.pause();
    this.resetState();
    if (wasRunning) this.start();
    else this.tick();
  }

  // Zera apenas o cronômetro da seção atual (mantém o global).
  resetSectionTimer() {
    this.sectionStart = Date.now();
    this.sectionPauseTotal = 0;
    this.tick();
  }

  tick() {
    if (typeof this.opts.onTick === 'function') {
      this.opts.onTick({
        idx: this.idx,
        section: this.currentSection(),
        sectionElapsed: this.sectionElapsedSec(),
        globalElapsed: this.globalElapsedSec(),
        running: this.running,
        pace: paceOf(this.sectionElapsedSec(), this.currentSection() ? this.currentSection().min * 60 + this.currentSection().sec : 0),
        totalRest: this.totalRestSec()
      });
    }
  }

  stop() {
    this.pause();
    this.resetState();
  }
}

export { SpeechTimer, paceOf, fmtHMS, fmtMM };
