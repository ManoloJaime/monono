// El logo MONONO "escrito con el dedo" (para el modo Rainy).
//  · dibujoLogo(): en el canvas, el rojo dice dónde hay trazo y el verde (dividido entre el
//    rojo) en qué momento del dibujo se traza cada punto.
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
