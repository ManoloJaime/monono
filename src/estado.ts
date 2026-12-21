// Estado compartido entre el DOM (React) y la escena WebGL, sin re-renders:
// la escena lo lee en cada cuadro.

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
