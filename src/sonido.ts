// Sonidos sintetizados con Web Audio: sin archivos que descargar.
// El navegador solo deja sonar después de un toque o clic del visitante.

const CLAVE = 'monono-sonido'
let ctx: AudioContext | null = null
let maestro: GainNode | null = null
let activo = true
const oyentes = new Set<(v: boolean) => void>()

try { activo = localStorage.getItem(CLAVE) !== 'no' } catch { /* sin almacenamiento */ }

export const sonidoActivo = () => activo
export function alCambiarSonido(f: (v: boolean) => void) {
  oyentes.add(f)
  return () => { oyentes.delete(f) }
}
export function cambiarSonido(v: boolean) {
  activo = v
  try { localStorage.setItem(CLAVE, v ? 'si' : 'no') } catch { /* nada */ }
  oyentes.forEach(f => f(v))
  if (v) despertar()
}

function despertar() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    ctx = new AC()
    maestro = ctx.createGain()
    maestro.gain.value = 0.5
    maestro.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') ctx.resume()
}

// El primer gesto del visitante habilita el audio
if (typeof window !== 'undefined') {
  const uno = () => { if (activo) despertar() }
  window.addEventListener('pointerdown', uno, { passive: true })
  window.addEventListener('keydown', uno)
}

function listo() {
  return activo && ctx && maestro && ctx.state === 'running' ? ctx : null
}

function tono(frec: number, dur: number, vol: number, tipo: OscillatorType = 'sine', hasta?: number, retraso = 0) {
  const c = listo(); if (!c || !maestro) return
  const t = c.currentTime + retraso
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = tipo
  o.frequency.setValueAtTime(frec, t)
  if (hasta) o.frequency.exponentialRampToValueAtTime(hasta, t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(maestro)
  o.start(t); o.stop(t + dur + 0.02)
}

function ruido(dur: number, vol: number, desde: number, hasta: number) {
  const c = listo(); if (!c || !maestro) return
  const t = c.currentTime
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const s = c.createBufferSource(); s.buffer = buf
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2
  f.frequency.setValueAtTime(desde, t)
  f.frequency.exponentialRampToValueAtTime(hasta, t + dur)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  s.connect(f).connect(g).connect(maestro)
  s.start(t); s.stop(t + dur)
}

let ultimoToque = 0
export const sonidos = {
  /** Gota suave al pasar sobre algo */
  toque() {
    const ahora = performance.now()
    if (ahora - ultimoToque < 90) return
    ultimoToque = ahora
    tono(880, 0.09, 0.08, 'sine', 1320)
  },
  /** Al tomar una tarjeta */
  tomar() { tono(420, 0.12, 0.1, 'triangle', 620) },
  /** Al soltarla: un "fiu" */
  soltar() { ruido(0.28, 0.12, 2400, 500) },
  /** Letras que se separan */
  separar() {
    tono(260, 0.18, 0.16, 'triangle', 120)
    ;[0, 0.05, 0.1, 0.15].forEach((r, i) => tono(700 + i * 180, 0.12, 0.06, 'sine', 1100 + i * 160, r))
  },
  /** Zumbido eléctrico de neón */
  zumbido() {
    tono(120, 0.35, 0.05, 'sawtooth')
    tono(240, 0.3, 0.025, 'square')
    ruido(0.12, 0.05, 5000, 3000)
  },
  /** Deslizador completado: acorde */
  listo() {
    ;[523.25, 659.25, 783.99].forEach((f, i) => tono(f, 0.5, 0.08, 'sine', undefined, i * 0.06))
  },
}
