// Simulación de gotas sobre el vidrio (modo rainy).
//
// Cada gota es una partícula: cae sobre el vidrio, se queda quieta, crece cuando otra la toca
// (se fusionan) y, cuando pesa suficiente, resbala a tirones. Al bajar se traga las gotitas que
// encuentra, deja gotitas detrás y limpia el vaho a su paso.
//
// Todo se dibuja en un canvas de "relieve": rojo y verde = hacia dónde se inclina la superficie
// del agua (normal), azul = qué tan gruesa es, alfa = dónde hay agua. El sombreador usa ese
// canvas para deformar la calle que se ve detrás, como haría una lente.
// Las medidas van en px CSS; el canvas va a menor resolución.

const ESCALA_ESCRITORIO = 0.5
const ESCALA_CELULAR = 0.4

interface Gota {
  x: number; y: number; r: number
  vy: number        // velocidad al resbalar (px/s); 0 = quieta
  impulso: number   // ganas de moverse: se acumula y a veces la suelta
  estira: number    // qué tan alargada se ve al correr
  siguienteResto: number // cuándo deja la siguiente gotita en su camino
  muerta: boolean
}

export const agua = {
  canvas: null as HTMLCanvasElement | null,
  escala: ESCALA_ESCRITORIO,
  gotas: [] as Gota[],
  gotitas: null as HTMLCanvasElement | null, // la capa de gotitas diminutas
  sprite: null as HTMLCanvasElement | null,
  W: 0, H: 0,
  ultimaEvaporacion: 0,
  /** Rastro que limpia el vaho: se reporta a quien lo quiera (px CSS) */
  alLimpiar: null as null | ((x0: number, y0: number, x1: number, y1: number, ancho: number) => void),
}

/* ---------- Sprite de una gota en relieve ---------- */
function crearSprite(t = 64) {
  const c = document.createElement('canvas')
  c.width = c.height = t
  const g = c.getContext('2d')!
  const img = g.createImageData(t, t)
  for (let j = 0; j < t; j++) {
    for (let i = 0; i < t; i++) {
      // la gota ocupa el radio 0.8 del sprite; el resto es su borde suave, para que se fundan
      const x = ((i + 0.5) / t) * 2 - 1, y = ((j + 0.5) / t) * 2 - 1
      const d = Math.hypot(x, y) / 0.8
      const k = (j * t + i) * 4
      const alfa = d < 0.62 ? 1 : d > 1.25 ? 0 : 1 - (d - 0.62) / 0.63
      const dn = Math.min(d, 1)
      const nx = d > 0 ? (x / 0.8) / Math.max(d, 1e-4) * dn : 0
      const ny = d > 0 ? (y / 0.8) / Math.max(d, 1e-4) * dn : 0
      img.data[k] = Math.round((nx * 0.5 + 0.5) * 255)
      img.data[k + 1] = Math.round((ny * 0.5 + 0.5) * 255)
      img.data[k + 2] = Math.round(Math.sqrt(Math.max(0, 1 - dn * dn)) * 255)
      img.data[k + 3] = Math.round(Math.max(0, Math.min(1, alfa)) * 255)
    }
  }
  g.putImageData(img, 0, 0)
  return c
}

const azar = (a: number, b: number) => a + Math.random() * (b - a)
// tamaños: la mayoría chicas, pocas grandes
const radioAlAzar = (min: number, max: number) => min + Math.pow(Math.random(), 3) * (max - min)

function esCelular() { return Math.min(innerWidth, innerHeight) < 640 }

function dibujarGotita(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const s = agua.escala
  const d = r * 2 / 0.8 * s
  g.drawImage(agua.sprite!, x * s - d / 2, y * s - d / 2, d, d)
}

/** Prepara (o ajusta al tamaño de la ventana) los canvas de la simulación */
export function prepararAgua(W: number, H: number) {
  if (!agua.sprite) agua.sprite = crearSprite()
  const escala = esCelular() ? ESCALA_CELULAR : ESCALA_ESCRITORIO
  if (agua.W === W && agua.H === H && agua.canvas) return agua.canvas
  agua.W = W; agua.H = H; agua.escala = escala
  const w = Math.max(2, Math.round(W * escala)), h = Math.max(2, Math.round(H * escala))
  if (!agua.canvas) agua.canvas = document.createElement('canvas')
  if (!agua.gotitas) agua.gotitas = document.createElement('canvas')
  agua.canvas.width = w; agua.canvas.height = h
  agua.gotitas.width = w; agua.gotitas.height = h
  // el vidrio empieza con gotitas por todos lados
  const g = agua.gotitas.getContext('2d')!
  const cuantas = Math.round(W * H / (esCelular() ? 900 : 650))
  for (let i = 0; i < cuantas; i++) dibujarGotita(g, azar(0, W), azar(0, H), radioAlAzar(1.3, 3.4))
  // y algunas gotas medianas quietas
  agua.gotas = []
  const medianas = Math.round(W * H / (esCelular() ? 9000 : 6500))
  for (let i = 0; i < medianas; i++) agregarGota(azar(0, W), azar(0, H), radioAlAzar(2.5, 11))
  return agua.canvas
}

function agregarGota(x: number, y: number, r: number, vy = 0) {
  const max = esCelular() ? 160 : 320
  if (agua.gotas.length >= max) return null
  const gota: Gota = { x, y, r, vy, impulso: vy > 0 ? 1 : 0, estira: 0, siguienteResto: 0, muerta: false }
  agua.gotas.push(gota)
  return gota
}

/** Una gota que escurre desde un trazo (logo o dibujo del visitante) */
export function escurrir(x: number, y: number, grosor: number) {
  const g = agregarGota(x, y, Math.max(4, grosor * 0.55), 30)
  if (g) g.impulso = 3
}

/** El dedo seca el agua por donde pasa */
export function secar(x0: number, y0: number, x1: number, y1: number, ancho: number) {
  if (!agua.gotitas) return
  const s = agua.escala
  const g = agua.gotitas.getContext('2d')!
  g.save()
  g.globalCompositeOperation = 'destination-out'
  g.lineCap = 'round'
  g.lineWidth = ancho * 1.2 * s
  g.beginPath(); g.moveTo(x0 * s, y0 * s); g.lineTo(x1 * s, y1 * s); g.stroke()
  g.restore()
  // las gotas grandes que toca el dedo también se van
  const minX = Math.min(x0, x1) - ancho, maxX = Math.max(x0, x1) + ancho
  const minY = Math.min(y0, y1) - ancho, maxY = Math.max(y0, y1) + ancho
  for (const gota of agua.gotas) {
    if (gota.x < minX || gota.x > maxX || gota.y < minY || gota.y > maxY) continue
    const dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy || 1
    const k = Math.max(0, Math.min(1, ((gota.x - x0) * dx + (gota.y - y0) * dy) / L))
    if (Math.hypot(gota.x - (x0 + dx * k), gota.y - (y0 + dy * k)) < ancho * 0.6 + gota.r) gota.muerta = true
  }
}

/* ---------- Un paso de la simulación ---------- */
export function avanzarAgua(dt: number, quieto: boolean) {
  const { W, H } = agua
  if (!agua.canvas || !agua.gotitas || !W) return
  dt = Math.min(dt, 1 / 20)
  const celular = esCelular()
  const gg = agua.gotitas.getContext('2d')!

  if (!quieto) {
    // sigue lloviendo del otro lado: gotitas nuevas y de vez en cuando una gota mediana
    const nuevas = Math.round(W * H / 1e6 * 60 * dt * (celular ? 0.6 : 1)) + (Math.random() < 0.5 ? 1 : 0)
    for (let i = 0; i < nuevas; i++) dibujarGotita(gg, azar(0, W), azar(0, H), radioAlAzar(1.3, 3.2))
    if (Math.random() < dt * W * H / 1e6 * 4) agregarGota(azar(0, W), azar(-20, H * 0.9), radioAlAzar(2.5, 13))

    // las gotitas se evaporan poco a poco, para que el vidrio no se llene
    const ahora = performance.now()
    if (ahora - agua.ultimaEvaporacion > 1500) {
      agua.ultimaEvaporacion = ahora
      gg.save(); gg.globalCompositeOperation = 'destination-out'
      gg.fillStyle = 'rgba(0,0,0,0.05)'; gg.fillRect(0, 0, agua.gotitas.width, agua.gotitas.height)
      gg.restore()
    }

    // rejilla para encontrar vecinas rápido
    const celda = 40
    const rejilla = new Map<number, Gota[]>()
    const clave = (cx: number, cy: number) => cx * 4096 + cy
    for (const g of agua.gotas) {
      if (g.muerta) continue
      const k = clave(Math.floor(g.x / celda), Math.floor(g.y / celda))
      const l = rejilla.get(k); if (l) l.push(g); else rejilla.set(k, [g])
    }

    const limiteResbalar = celular ? 7 : 8
    for (const g of agua.gotas) {
      if (g.muerta) continue
      // las gotas pesadas acumulan ganas de resbalar; a veces se sueltan
      if (g.vy === 0) {
        if (g.r > limiteResbalar && Math.random() < dt * (g.r - limiteResbalar) * 0.25) g.impulso = azar(1, 2.5)
        if (g.impulso > 0) g.vy = 5
      }
      if (g.vy > 0) {
        // resbala a tirones: acelera, frena, a veces se detiene
        const empuje = (g.r / 12) * 260 * g.impulso
        g.vy += (empuje - g.vy * 2.2) * dt
        g.impulso -= dt * azar(0.05, 0.6)
        if (Math.random() < dt * 0.8) g.impulso += azar(0.3, 1.2)
        if (g.impulso <= 0) { g.impulso = 0; g.vy *= 0.85; if (g.vy < 4) g.vy = 0 }
        const y0 = g.y, x0 = g.x
        g.y += g.vy * dt
        g.x += Math.sin(g.y * 0.04 + g.r) * dt * 6 + azar(-1, 1) * dt * 4
        g.estira += (Math.min(g.vy / 90, 1.2) - g.estira) * Math.min(dt * 6, 1)
        // va perdiendo agua: deja gotitas en su camino
        if (g.y > g.siguienteResto) {
          const rr = g.r * azar(0.18, 0.32)
          dibujarGotita(gg, g.x + azar(-1, 1) * g.r * 0.3, g.y - g.r * 1.1, rr)
          g.r = Math.max(2, Math.sqrt(Math.max(0, g.r * g.r - rr * rr * 0.6)))
          g.siguienteResto = g.y + azar(10, 40)
        }
        // se traga las gotitas por donde pasa
        gg.save()
        gg.globalCompositeOperation = 'destination-out'
        gg.beginPath(); gg.arc(g.x * agua.escala, g.y * agua.escala, g.r * 0.95 * agua.escala, 0, Math.PI * 2); gg.fill()
        gg.restore()
        // y limpia el vaho
        agua.alLimpiar?.(x0, y0, g.x, g.y, g.r * 1.15)
        if (g.y - g.r > H + 10) g.muerta = true
      } else {
        g.estira *= 1 - Math.min(dt * 4, 1)
      }

      // se fusiona con las gotas que toca: la más grande se queda con el agua
      const cx = Math.floor(g.x / celda), cy = Math.floor(g.y / celda)
      for (let ix = -1; ix <= 1; ix++) for (let iy = -1; iy <= 1; iy++) {
        const l = rejilla.get(clave(cx + ix, cy + iy)); if (!l) continue
        for (const o of l) {
          if (o === g || o.muerta || g.muerta) continue
          const dist = Math.hypot(o.x - g.x, o.y - g.y)
          if (dist > (g.r + o.r) * 0.85) continue
          const [grande, chica] = g.r >= o.r || g.vy > 0 ? [g, o] : [o, g]
          grande.r = Math.min(26, Math.sqrt(grande.r * grande.r + chica.r * chica.r * 0.85))
          grande.impulso += chica.vy > 0 ? 0.6 : 0.15
          chica.muerta = true
        }
      }
    }
    agua.gotas = agua.gotas.filter(g => !g.muerta)
  }

  // dibuja todo en el canvas de relieve
  const c = agua.canvas.getContext('2d')!
  c.clearRect(0, 0, agua.canvas.width, agua.canvas.height)
  c.drawImage(agua.gotitas, 0, 0)
  const s = agua.escala
  for (const g of agua.gotas) {
    const d = g.r * 2 / 0.8 * s
    const alto = d * (1 + g.estira * 0.5)
    const ancho = d * (1 - g.estira * 0.12)
    c.drawImage(agua.sprite!, g.x * s - ancho / 2, g.y * s - alto * 0.6, ancho, alto)
  }
}
