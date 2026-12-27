// Tourne dans le fil audio du navigateur, donc même quand la fenêtre est cachée. Découpe ta voix en phrases.
const TRAME = 320, AVANT = 25, FIN = 70, MIN = 14, MAX = 1350; // trames de 20 ms : 0,5 s gardée avant, 1,4 s de silence = fin, 27 s maximum
class Micro extends AudioWorkletProcessor {
  constructor() {
    super();
    this.trame = new Float32Array(TRAME); this.n = 0; this.avant = []; this.phrase = null; this.silence = 0; this.voix = 0; this.suite = 0; this.fond = -60; this.sourd = false; this.i = 0; this.haut = -100;
    this.port.onmessage = (e) => { if ('sourd' in e.data) { this.sourd = e.data.sourd; if (this.sourd) this.finir(); } if (e.data.finir) { this.finir(); this.port.postMessage({ fini: true }); } };
  }
  finir() {
    const p = this.phrase; this.phrase = null; this.suite = 0; this.avant = [];
    if (!p || this.voix < MIN) return;
    const pcm = new Int16Array(p.length * TRAME); p.forEach((t, k) => { for (let i = 0; i < TRAME; i++) pcm[k * TRAME + i] = Math.max(-1, Math.min(1, t[i])) * 32767; });
    this.port.postMessage({ pcm: pcm.buffer }, [pcm.buffer]);
  }
  entendre(t) {
    let e = 0; for (const x of t) e += x * x; const db = 10 * Math.log10(e / TRAME + 1e-10);
    this.haut = Math.max(this.haut, db); if (++this.i % 5 === 0) { this.port.postMessage({ niveau: this.haut, parle: Boolean(this.phrase) }); this.haut = -100; }
    if (this.sourd) return;
    const parle = db > Math.max(this.fond + 10, -55);
    if (!this.phrase) {
      this.fond += (db - this.fond) * (db < this.fond ? 0.2 : 0.01); // le bruit de la pièce, appris en continu
      this.avant.push(t); if (this.avant.length > AVANT) this.avant.shift();
      this.suite = parle ? this.suite + 1 : 0; if (this.suite >= 4) { this.phrase = this.avant; this.avant = []; this.voix = this.suite; this.silence = 0; }
      return;
    }
    this.phrase.push(t); if (parle) { this.voix++; this.silence = 0; } else this.silence++;
    if (this.silence >= FIN) this.finir();
    else if (this.phrase.length >= MAX) { this.fond = Math.max(this.fond, db - 6); this.finir(); }
  }
  process([entree]) {
    const c = entree[0]; if (c) for (const x of c) { this.trame[this.n++] = x; if (this.n === TRAME) { this.entendre(this.trame); this.trame = new Float32Array(TRAME); this.n = 0; } }
    return true;
  }
}
registerProcessor('micro', Micro);
