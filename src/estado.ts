// Estado compartido entre el DOM (React) y la escena WebGL, sin re-renders:
// la escena lo lee en cada cuadro.

export type Modo = 'etereo' | 'noodle' | 'neon' | 'rainy' | 'crosswalk'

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
  /** Modo de presentación */
  modo: 'etereo' as Modo,
  /** Posición (px CSS) de cada proyecto que navega en la sopa, para dibujar sus ondas */
  barcos: [] as { x: number; y: number }[],
  /** Neón: usar bloom (UnrealBloomPass de three.js) en vez del resplandor propio */
  bloom: false,
  /** Neón: cuándo (segundos, performance.now) se tocó el letrero para que parpadee */
  parpadeo: -10,
  /** Neón: cuándo empezó a encenderse el letrero al entrar al modo (-1 = en cuanto se dibuje) */
  arranque: -1,
  /** Etéreo: cuándo brilló el logo (al tocarlo o al entrar al modo; -1 = en cuanto se dibuje) */
  destello: -1,
  /** Crosswalk: dónde quedan en pantalla los coches de cada proyecto */
  edificios: null as null | { x: number; y: number; visible: boolean }[],
  /** Neón: qué tan encendido está el letrero ahora (0 a 1), para la luz que echa en la pared */
  encendido: 1,
  /** Noodle: la corriente de la sopa (la pone sopa/buenaSopa.ts mientras se ve noodle) */
  sopa: null as null | {
    /** velocidad del caldo en px/s en un punto de la ventana */
    vel(x: number, y: number): [number, number]
    /** qué tan rápido gira el caldo ahí (rad/s) */
    giro(x: number, y: number): number
    cx: number; cy: number; radio: number
  },
}

/** Radio del plato de sopa en px CSS: en celular el plato se sale un poco por los lados */
export function radioCuenco(W: number, H: number) {
  return Math.min(W < 640 ? W * 0.62 : W * 0.45, H * 0.42)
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
