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

/* ---------- Lo que limpia el visitante ----------
   Cada píxel guarda CUÁNDO se limpió (rojo y verde = reloj en 1/16 de segundo) y si
   se limpió (azul). Así el sombreador calcula la edad de cada trazo y lo vuelve a
   empañar poco a poco, en manchas, sin saltos ni restos grises.
   Se pinta a mano en un arreglo de bytes (no en un canvas) porque el suavizado del
   canvas mezclaría las horas guardadas en los bordes de cada trazo. */
const ESCALA = 0.5
/** Segundos que tarda un trazo en volver a empañarse por completo */
export const DURACION_VAHO = 20

export const trazo = {
  datos: new Uint8Array(4),
  ancho: 1,
  alto: 1,
  version: 0, // cambia cuando cambia el tamaño (hay que crear otra textura)
  cambio: false,
  ultimoTrazo: 0,
  sucio: false,
  /** Puntos recientes de los trazos del visitante (px CSS y segundos), para el goteo */
  puntos: [] as { x: number; y: number; t: number }[],
}

/** Reloj de 16 bits en dieciseisavos de segundo (da la vuelta cada ~68 minutos) */
export const reloj16 = () => Math.floor(performance.now() / 1000 * 16) % 65536

export function prepararTrazo(W: number, H: number) {
  const w = Math.max(2, Math.round(W * ESCALA)), h = Math.max(2, Math.round(H * ESCALA))
  if (w !== trazo.ancho || h !== trazo.alto) {
    trazo.datos = new Uint8Array(w * h * 4)
    trazo.ancho = w; trazo.alto = h
    trazo.version++
    trazo.cambio = true
  }
  return trazo
}

// Estampa un disco con la hora actual (la fila 0 del arreglo es la de abajo de la pantalla)
function disco(cx: number, cy: number, r: number, t: number) {
  const { datos, ancho: w, alto: h } = trazo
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

/** Limpia el vaho con una línea de (x0,y0) a (x1,y1), en px CSS */
export function limpiar(x0: number, y0: number, x1: number, y1: number, grosor: number) {
  const t = reloj16()
  const r = Math.max(1, grosor * ESCALA / 2)
  const ax = x0 * ESCALA, ay = y0 * ESCALA, bx = x1 * ESCALA, by = y1 * ESCALA
  const pasos = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (r * 0.5)))
  for (let k = 0; k <= pasos; k++) disco(ax + (bx - ax) * k / pasos, ay + (by - ay) * k / pasos, r, t)
  trazo.cambio = true
  trazo.sucio = true
  const ahora = performance.now()
  trazo.ultimoTrazo = ahora
  const ult = trazo.puntos[trazo.puntos.length - 1]
  if (!ult || Math.hypot(ult.x - x1, ult.y - y1) > 18) {
    trazo.puntos.push({ x: x1, y: y1, t: ahora / 1000 })
    if (trazo.puntos.length > 240) trazo.puntos.shift()
  }
}

/** Cuando ya no queda ningún trazo visible, borra todo (para que el reloj al dar la vuelta no los reviva) */
export function empanar(ahora: number) {
  if (!trazo.sucio || ahora - trazo.ultimoTrazo < (DURACION_VAHO + 4) * 1000) return
  trazo.datos.fill(0)
  trazo.puntos.length = 0
  trazo.sucio = false
  trazo.cambio = true
}

/* ---------- Goteo: de vez en cuando una gota escurre desde un trazo ---------- */
export const MAX_GOTEO = 12
export interface Gota { x: number; y: number; t0: number; largo: number }
export const goteo = { gotas: [] as Gota[], siguiente: 0 }

/** Agrega gotas nuevas al azar. puntosLogo: puntos del logo en px CSS */
export function actualizarGoteo(ahora: number, puntosLogo: [number, number][], hayLogo: boolean) {
  // quita las que ya se empañaron del todo
  goteo.gotas = goteo.gotas.filter(g => ahora - g.t0 < DURACION_VAHO + g.largo / 40 + 1)
  if (ahora < goteo.siguiente) return
  goteo.siguiente = ahora + 0.9 + Math.random() * 2.6
  const recientes = trazo.puntos.filter(p => ahora - p.t < DURACION_VAHO * 0.4)
  const usarVisitante = recientes.length > 0 && (!hayLogo || Math.random() < 0.55)
  let x: number, y: number
  if (usarVisitante) {
    const p = recientes[Math.floor(Math.random() * recientes.length)]
    x = p.x; y = p.y
  } else if (hayLogo && puntosLogo.length) {
    ;[x, y] = puntosLogo[Math.floor(Math.random() * puntosLogo.length)]
  } else return
  goteo.gotas.push({ x, y, t0: ahora, largo: 50 + Math.random() * 170 })
  if (goteo.gotas.length > MAX_GOTEO) goteo.gotas.shift()
}
