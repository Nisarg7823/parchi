// Cuts the consultation at pauses into clips under 30 s and sends each one while the doctor is still talking,
// so there is almost nothing left to wait for at the end.
const RATE = 16000, MIN = 9, MAX = 27;

export function wav(pcm: Float32Array): ArrayBuffer {
  const b = new ArrayBuffer(44 + pcm.length * 2), d = new DataView(b);
  const w = (o: number, s: string) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); d.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, RATE, true); d.setUint32(28, RATE * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); w(36, "data"); d.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) d.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  return b;
}
const rms = (a: Float32Array, i = 0, n = a.length) => { let s = 0; for (let k = i; k < i + n; k++) s += a[k] * a[k]; return Math.sqrt(s / n); };
/** Quietest point in the last part of a long clip, so words aren't cut in half. */
export function quietCut(p: Float32Array, from: number): number {
  const w = RATE * 0.2; let best = Infinity, at = p.length;
  for (let i = Math.max(0, from); i + w <= p.length; i += w / 2) { const r = rms(p, i, w); if (r < best) { best = r; at = i + w / 2; } }
  return Math.floor(at);
}
export const hasSpeech = (p: Float32Array) => { const w = RATE * 0.1; let loud = 0; for (let i = 0; i + w <= p.length; i += w) if (rms(p, i, w) > 0.006) loud++; return loud >= 3; };

export function splitAll(p: Float32Array): Float32Array[] {
  const out: Float32Array[] = [];
  while (p.length > MAX * RATE) { const c = quietCut(p.subarray(0, MAX * RATE), (MAX - 8) * RATE); out.push(p.slice(0, c)); p = p.subarray(c); }
  if (p.length > RATE * 0.3) out.push(p.slice());
  return out.filter(hasSpeech);
}
export async function decodeFile(f: File): Promise<Float32Array[]> {
  const ctx = new AudioContext();
  try {
    const a = await ctx.decodeAudioData(await f.arrayBuffer());
    const o = new OfflineAudioContext(1, Math.ceil(a.duration * RATE), RATE), s = o.createBufferSource();
    s.buffer = a; s.connect(o.destination); s.start();
    return splitAll((await o.startRendering()).getChannelData(0));
  } finally { ctx.close(); }
}

const WORKLET = `registerProcessor("tap", class extends AudioWorkletProcessor { process(i){ if(i[0][0]) this.port.postMessage(i[0][0].slice()); return true; } })`;

export class Recorder {
  private ctx?: AudioContext; private stream?: MediaStream; private lock?: { release(): Promise<void> };
  private buf: Float32Array[] = []; private n = 0; private quiet = 0; private peak = 0; private told = 0; paused = false;
  constructor(private onClip: (pcm: Float32Array) => void, private onLevel: (l: number) => void, private onLost: () => void) {}
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    this.stream.getAudioTracks()[0].onended = () => this.onLost();
    const ctx = (this.ctx = new AudioContext());
    if (ctx.state === "suspended") await ctx.resume();
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url);
    const src = ctx.createMediaStreamSource(this.stream), node = new AudioWorkletNode(ctx, "tap");
    const ratio = ctx.sampleRate / RATE; let carry = 0, acc = 0, cnt = 0;
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      if (this.paused) return;
      const out: number[] = [];
      for (const x of e.data) { acc += x; cnt++; carry += 1; if (carry >= ratio) { out.push(acc / cnt); acc = 0; cnt = 0; carry -= ratio; } }
      this.push(Float32Array.from(out));
    };
    src.connect(node);
    const mute = ctx.createGain(); mute.gain.value = 0; node.connect(mute).connect(ctx.destination);
    try { this.lock = await (navigator as unknown as { wakeLock: { request(s: string): Promise<{ release(): Promise<void> }> } }).wakeLock.request("screen"); } catch {}
  }
  private push(p: Float32Array) {
    if (!p.length) return;
    const l = rms(p); this.peak = Math.max(this.peak, l);
    if (performance.now() - this.told > 80) { this.onLevel(this.peak); this.peak = 0; this.told = performance.now(); }
    this.buf.push(p); this.n += p.length; this.quiet = l < 0.008 ? this.quiet + p.length : 0;
    if (this.n > MIN * RATE && this.quiet > RATE * 0.45) this.flush();
    else if (this.n > MAX * RATE) { const all = this.join(); const c = quietCut(all, all.length - 6 * RATE); this.emit(all.slice(0, c)); this.buf = [all.slice(c)]; this.n = all.length - c; }
  }
  private join() { const a = new Float32Array(this.n); let o = 0; for (const b of this.buf) { a.set(b, o); o += b.length; } return a; }
  private emit(p: Float32Array) { if (p.length > RATE * 0.3 && hasSpeech(p)) this.onClip(p); }
  private flush() { const a = this.join(); this.buf = []; this.n = 0; this.quiet = 0; this.emit(a); }
  /** Hand over what has been said so far without stopping. */
  save() { this.flush(); }
  stop() { this.stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); this.ctx?.close(); this.lock?.release().catch(() => {}); this.flush(); }
}
