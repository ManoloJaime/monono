// Modo rainy: el vaho de la ventana.
//  · dibujoLogo(): el logo MONONO "escrito con el dedo". En el canvas, el rojo dice dónde hay
//    trazo y el verde (dividido entre el rojo) en qué momento del dibujo se traza cada punto,
//    para poder volver a escribirlo poco a poco después del aliento.
//  · trazo: lo que el visitante limpia del vaho; se vuelve a empañar poco a poco.
//  · goteo: gotas que escurren de vez en cuando desde los trazos.
import { FIDEOS, RADIO_FIDEO } from './fideos'
import { LETRAS_W, LETRAS_H } from './letras'

/** Márgenes del dibujo del logo, en unidades del SVG */
export const MARGEN = { lado: 20, arriba: 20, abajo: 20 }
/** Grosor del trazo del logo, en unidades del SVG */
export const GROSOR_LOGO = RADIO_FIDEO * 2 * 0.92

/** Puntos de los trazos del logo (unidades del SVG), para que escurran gotas desde ahí */
export const PUNTOS_LOGO: [number, number][] = FIDEOS.flatMap(l => l.filter((_, i) => i % 3 === 0))

export function dibujoLogo(): HTMLCanvasElement {
  const s = 600 / LETRAS_W
  const W = Math.round((LETRAS_W + MARGEN.lado * 2) * s)
  const H = Math.round((LETRAS_H + MARGEN.arriba + MARGEN.abajo) * s)
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const g = c.getContext('2d')!
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H)
  const X = (x: number) => (x + MARGEN.lado) * s
  const Y = (y: number) => (y + MARGEN.arriba) * s
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.lineWidth = GROSOR_LOGO * s

  // largo total, para saber en qué parte del dibujo va cada tramo
  const largoDe = (l: [number, number][]) => l.reduce((a, p, i) => i ? a + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0, 0)
  const total = FIDEOS.reduce((a, l) => a + largoDe(l), 0)
  let recorrido = 0
  for (const linea of FIDEOS) {
    for (let i = 1; i < linea.length; i++) {
      const [x0, y0] = linea[i - 1], [x1, y1] = linea[i]
      const avance = Math.min(1, recorrido / total)
      g.strokeStyle = `rgb(255, ${Math.round(avance * 255)}, 0)`
      g.beginPath(); g.moveTo(X(x0), Y(y0)); g.lineTo(X(x1), Y(y1)); g.stroke()
      recorrido += Math.hypot(x1 - x0, y1 - y0)
    }
  }
  return c
}

/* ---------- Lo que se limpia del vaho ----------
   Cada píxel guarda CUÁNDO se limpió (rojo y verde = reloj en 1/16 de segundo) y si
   se limpió (azul). Así el sombreador calcula la edad de cada trazo y lo vuelve a
   empañar poco a poco, en manchas, sin saltos ni restos grises.
   Se pinta a mano en un arreglo de bytes (no en un canvas) porque el suavizado del
   canvas mezclaría las horas guardadas en los bordes.
   Hay dos: lo que dibuja el visitante (más fino) y los caminos de las gotas (más burdo). */

/** Segundos que tarda un trazo del visitante en volver a empañarse por completo */
export const DURACION_VAHO = 20
/** Segundos que tarda el camino de una gota en volver a empañarse */
export const DURACION_RASTRO = 11

export class Huella {
  datos = new Uint8Array(4)
  ancho = 1
  alto = 1
  version = 0 // cambia cuando cambia el tamaño (hay que crear otra textura)
  cambio = false
  ultimo = 0
  sucio = false
  constructor(public escala: number, public duracion: number) {}

  preparar(W: number, H: number) {
    const w = Math.max(2, Math.round(W * this.escala)), h = Math.max(2, Math.round(H * this.escala))
    if (w !== this.ancho || h !== this.alto) {
      this.datos = new Uint8Array(w * h * 4)
      this.ancho = w; this.alto = h
      this.version++
      this.cambio = true
    }
  }

  // Estampa un disco con la hora actual (la fila 0 del arreglo es la de abajo de la pantalla)
  private disco(cx: number, cy: number, r: number, t: number) {
    const { datos, ancho: w, alto: h } = this
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w - 1, Math.ceil(cx + r))
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(h - 1, Math.ceil(cy + r))
    const r2 = r * r, hi = t >> 8, lo = t & 255
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy, fila = (h - 1 - y) * w
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx
        if (dx * dx + dy * dy > r2) continue
        const i = (fila + x) * 4
        datos[i] = hi; datos[i + 1] = lo; datos[i + 2] = 255; datos[i + 3] = 255
      }
    }
  }

  /** Limpia una línea de (x0,y0) a (x1,y1), en px CSS */
  linea(x0: number, y0: number, x1: number, y1: number, grosor: number) {
    const t = reloj16()
    const s = this.escala
    const r = Math.max(0.8, grosor * s / 2)
    const ax = x0 * s, ay = y0 * s, bx = x1 * s, by = y1 * s
    const pasos = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / Math.max(r * 0.5, 0.5)))
    for (let k = 0; k <= pasos; k++) this.disco(ax + (bx - ax) * k / pasos, ay + (by - ay) * k / pasos, r, t)
    this.cambio = true
    this.sucio = true
    this.ultimo = performance.now()
  }

  /** Cuando ya no queda nada visible, borra todo (para que el reloj al dar la vuelta no lo reviva) */
  limpiarViejo(ahora: number) {
    if (!this.sucio || ahora - this.ultimo < (this.duracion + 4) * 1000) return
    this.datos.fill(0)
    this.sucio = false
    this.cambio = true
  }
}

export const trazo = new Huella(0.5, DURACION_VAHO)
export const rastro = new Huella(0.25, DURACION_RASTRO)
/** Puntos recientes de los trazos del visitante (px CSS y segundos), para el goteo */
export const puntosVisitante: { x: number; y: number; t: number }[] = []

/** Reloj de 16 bits en dieciseisavos de segundo (da la vuelta cada ~68 minutos) */
export const reloj16 = () => Math.floor(performance.now() / 1000 * 16) % 65536

/** El visitante limpia el vaho con el dedo o el mouse */
export function limpiar(x0: number, y0: number, x1: number, y1: number, grosor: number) {
  trazo.linea(x0, y0, x1, y1, grosor)
  const ult = puntosVisitante[puntosVisitante.length - 1]
  if (!ult || Math.hypot(ult.x - x1, ult.y - y1) > 18) {
    puntosVisitante.push({ x: x1, y: y1, t: performance.now() / 1000 })
    if (puntosVisitante.length > 240) puntosVisitante.shift()
  }
}

/* ---------- Goteo: de vez en cuando una gota escurre desde un trazo ---------- */
export const goteo = { siguiente: 0 }

/** Elige al azar de dónde escurre la siguiente gota. puntosLogo: puntos del logo en px CSS */
export function elegirGoteo(ahora: number, puntosLogo: [number, number][], hayLogo: boolean): [number, number] | null {
  if (ahora < goteo.siguiente) return null
  goteo.siguiente = ahora + 0.9 + Math.random() * 2.6
  const recientes = puntosVisitante.filter(p => ahora - p.t < DURACION_VAHO * 0.4)
  if (recientes.length > 0 && (!hayLogo || Math.random() < 0.55)) {
    const p = recientes[Math.floor(Math.random() * recientes.length)]
    return [p.x, p.y]
  }
  if (hayLogo && puntosLogo.length) return puntosLogo[Math.floor(Math.random() * puntosLogo.length)]
  return null
}
