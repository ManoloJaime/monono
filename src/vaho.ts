// Modo rainy: el vaho de la ventana.
//  · dibujoLogo(): el logo MONONO "escrito con el dedo", con escurridos, en un canvas.
//  · trazo: lo que el visitante limpia del vaho; se vuelve a empañar poco a poco.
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

/* ---------- Lo que limpia el visitante ----------
   Cada píxel guarda CUÁNDO se limpió (rojo y verde = reloj en 1/16 de segundo) y si
   se limpió (azul). Así el sombreador calcula la edad de cada trazo y lo vuelve a
   empañar poco a poco, en manchas, sin saltos ni restos grises.
   Se pinta a mano en un arreglo de bytes (no en un canvas) porque el suavizado del
   canvas mezclaría las horas guardadas en los bordes de cada trazo. */
const ESCALA = 0.5 // a media resolución: el borde lo deshace el ruido del sombreador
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
export function limpiar(x0: number, y0: number, x1: number, y1: number, grosor = 34) {
  const t = reloj16()
  const r = grosor * ESCALA / 2
  const ax = x0 * ESCALA, ay = y0 * ESCALA, bx = x1 * ESCALA, by = y1 * ESCALA
  const pasos = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (r * 0.4)))
  for (let k = 0; k <= pasos; k++) disco(ax + (bx - ax) * k / pasos, ay + (by - ay) * k / pasos, r, t)
  trazo.cambio = true
  trazo.sucio = true
  trazo.ultimoTrazo = performance.now()
}

/** Un círculo siempre limpio (lo usan los proyectos para verse a través del vaho) */
export function limpiarCirculo(x: number, y: number, r: number) {
  disco(x * ESCALA, y * ESCALA, r * ESCALA, reloj16())
  trazo.cambio = true
}

/** Cuando ya no queda ningún trazo visible, borra todo (para que el reloj al dar la vuelta no los reviva) */
export function empanar(ahora: number) {
  if (!trazo.sucio || ahora - trazo.ultimoTrazo < (DURACION_VAHO + 4) * 1000) return
  trazo.datos.fill(0)
  trazo.sucio = false
  trazo.cambio = true
}
