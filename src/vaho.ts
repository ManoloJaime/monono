// Modo rainy: el vaho de la ventana.
//  · dibujoLogo(): el logo MONONO "escrito con el dedo", con escurridos, en un canvas.
//  · trazo: canvas del tamaño de la ventana donde el visitante limpia el vaho;
//    se vuelve a empañar poco a poco.
import { FIDEOS, RADIO_FIDEO } from './fideos'
import { LETRAS_W, LETRAS_H } from './letras'

/** Márgenes del dibujo del logo, en unidades del SVG (los escurridos salen por abajo) */
export const MARGEN = { lado: 26, arriba: 26, abajo: 170 }

export function dibujoLogo(): HTMLCanvasElement {
  const s = 600 / LETRAS_W
  const W = Math.round((LETRAS_W + MARGEN.lado * 2) * s)
  const H = Math.round((LETRAS_H + MARGEN.arriba + MARGEN.abajo) * s)
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const g = c.getContext('2d')!
  const X = (x: number) => (x + MARGEN.lado) * s
  const Y = (y: number) => (y + MARGEN.arriba) * s
  const grosor = RADIO_FIDEO * 2 * 0.92 * s

  // números al azar siempre iguales, para que el dibujo no cambie entre visitas
  let semilla = 7
  const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647 }

  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.strokeStyle = '#fff'
  g.fillStyle = '#fff'
  if ('filter' in g) g.filter = 'blur(1.5px)'

  // los trazos: dos pasadas un poco desfasadas, como la yema del dedo
  for (const pasada of [0, 1]) {
    g.globalAlpha = pasada ? 0.45 : 1
    g.lineWidth = grosor * (pasada ? 1.08 : 1)
    for (const linea of FIDEOS) {
      g.beginPath()
      linea.forEach(([x, y], i) => {
        const jx = pasada ? (azar() - 0.5) * 1.6 : 0
        const jy = pasada ? (azar() - 0.5) * 1.6 : 0
        if (i === 0) g.moveTo(X(x + jx), Y(y + jy))
        else g.lineTo(X(x + jx), Y(y + jy))
      })
      g.stroke()
    }
  }

  // escurridos: el agua junta escurre hacia abajo desde algunos puntos del trazo
  g.globalAlpha = 1
  const puntos = FIDEOS.flat()
  for (let n = 0; n < 11; n++) {
    const [x, y] = puntos[Math.floor(azar() * puntos.length)]
    const largo = (30 + azar() * 120) * s
    const ancho = (2.2 + azar() * 2.6) * s
    const x0 = X(x + (azar() - 0.5) * 6)
    const y0 = Y(y) + grosor * 0.3
    for (let k = 0; k <= 1; k += 0.02) {
      const yy = y0 + largo * k
      const r = ancho * (1 - k * 0.45)
      g.beginPath(); g.arc(x0 + Math.sin(k * 6 + n) * 1.5 * s, yy, r, 0, Math.PI * 2); g.fill()
    }
    g.beginPath(); g.arc(x0, y0 + largo, ancho * 1.5, 0, Math.PI * 2); g.fill()
  }
  return c
}

/* ---------- Lo que limpia el visitante ---------- */
const ESCALA = 0.5 // el canvas va a la mitad de resolución: es borroso de todos modos
export const trazo = {
  canvas: null as HTMLCanvasElement | null,
  cambio: false,
  ultimoEmpane: 0,
}

export function prepararTrazo(W: number, H: number) {
  if (!trazo.canvas) trazo.canvas = document.createElement('canvas')
  const c = trazo.canvas
  const w = Math.max(2, Math.round(W * ESCALA)), h = Math.max(2, Math.round(H * ESCALA))
  if (c.width !== w || c.height !== h) {
    c.width = w; c.height = h
    const g = c.getContext('2d')!
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h)
    trazo.cambio = true
  }
  return c
}

/** Limpia el vaho con una línea de (x0,y0) a (x1,y1), en px CSS */
export function limpiar(x0: number, y0: number, x1: number, y1: number, grosor = 34) {
  const c = trazo.canvas; if (!c) return
  const g = c.getContext('2d')!
  g.save()
  if ('filter' in g) g.filter = 'blur(3px)'
  g.strokeStyle = '#fff'
  g.lineCap = 'round'
  g.lineWidth = grosor * ESCALA
  g.beginPath(); g.moveTo(x0 * ESCALA, y0 * ESCALA); g.lineTo(x1 * ESCALA, y1 * ESCALA); g.stroke()
  g.restore()
  trazo.cambio = true
}

/** Un círculo limpio (lo usan los proyectos para verse a través del vaho) */
export function limpiarCirculo(x: number, y: number, r: number) {
  const c = trazo.canvas; if (!c) return
  const g = c.getContext('2d')!
  const gr = g.createRadialGradient(x * ESCALA, y * ESCALA, 0, x * ESCALA, y * ESCALA, r * ESCALA)
  gr.addColorStop(0, 'rgba(255,255,255,.35)')
  gr.addColorStop(0.7, 'rgba(255,255,255,.2)')
  gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr
  g.beginPath(); g.arc(x * ESCALA, y * ESCALA, r * ESCALA, 0, Math.PI * 2); g.fill()
  trazo.cambio = true
}

/** El vidrio se vuelve a empañar poco a poco */
export function empanar(ahora: number) {
  const c = trazo.canvas; if (!c) return
  if (ahora - trazo.ultimoEmpane < 400) return
  trazo.ultimoEmpane = ahora
  const g = c.getContext('2d')!
  g.fillStyle = 'rgba(0,0,0,0.03)'
  g.fillRect(0, 0, c.width, c.height)
  trazo.cambio = true
}
