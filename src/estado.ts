// Estado compartido entre el DOM (React) y la escena WebGL, sin re-renders:
// la escena lo lee en cada cuadro.

export type TipoVidrio = 'panel' | 'lupa' | 'perilla'

export interface Vidrio {
  tipo: TipoVidrio
  /** Elemento del DOM cuyo rectángulo y radio se copian cada cuadro */
  el?: HTMLElement
  /** Esmerilado del panel en px (0 = vidrio transparente) */
  desenfoque?: number
  /** Se dibuja encima de los demás (la tarjeta que se arrastra) */
  arriba?: boolean
  /** Para vidrios sin elemento (la lupa): rectángulo en px CSS */
  rect?: () => { x: number; y: number; w: number; h: number; r: number; visible: boolean }
}

export const vidrios = new Set<Vidrio>()

export function registrarVidrio(v: Vidrio) {
  vidrios.add(v)
  return () => { vidrios.delete(v) }
}

export const estado = {
  /** Puntero en px CSS de la ventana */
  px: -9999,
  py: -9999,
  punteroDentro: false,
  /** Inclinación objetivo del logo (-1..1), del cursor o del giroscopio */
  inclX: 0,
  inclY: 0,
  giroscopio: false,
  /** Hueco del DOM donde va el logo 3D */
  ranuraLogo: null as HTMLElement | null,
  /** Se incrementa para pedir que las letras se separen */
  separar: 0,
  arrastrando: false,
}

export const sinMovimiento = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

export function hayWebGL2(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!c.getContext('webgl2')
  } catch {
    return false
  }
}
