import { lazy, Suspense, useEffect, useRef, useState, type RefObject } from 'react'
import { motion, useMotionValue, animate } from 'motion/react'
import { estado, registrarVidrio, hayWebGL2, sinMovimiento, type TipoVidrio, type Vidrio } from './estado'
import { LETRAS_D, LETRAS_W, LETRAS_H } from './letras'
import { sonidos, sonidoActivo, cambiarSonido, alCambiarSonido } from './sonido'

// La escena 3D se carga aparte, para que el contenido aparezca primero
const Fondo = lazy(() => import('./Fondo'))

function useVidrio(ref: RefObject<HTMLElement | null>, tipo: TipoVidrio, desenfoque?: number) {
  const vidrio = useRef<Vidrio | null>(null)
  useEffect(() => {
    if (!ref.current) return
    const v: Vidrio = { tipo, el: ref.current, desenfoque }
    vidrio.current = v
    return registrarVidrio(v)
  }, [ref, tipo, desenfoque])
  return vidrio
}

/* ---------- Puntero y giroscopio ---------- */
function usePuntero() {
  useEffect(() => {
    const mover = (e: PointerEvent) => {
      estado.px = e.clientX
      estado.py = e.clientY
      estado.punteroDentro = e.pointerType === 'mouse'
      if (!estado.giroscopio) {
        estado.inclX = (e.clientX / innerWidth) * 2 - 1
        estado.inclY = (e.clientY / innerHeight) * 2 - 1
      }
    }
    const salir = () => { estado.punteroDentro = false }
    const girar = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return
      estado.giroscopio = true
      estado.inclX = Math.max(-1, Math.min(1, e.gamma / 30))
      estado.inclY = Math.max(-1, Math.min(1, (e.beta - 45) / 30))
    }
    addEventListener('pointermove', mover, { passive: true })
    document.documentElement.addEventListener('pointerleave', salir)
    addEventListener('blur', salir)
    addEventListener('deviceorientation', girar)
    return () => {
      removeEventListener('pointermove', mover)
      document.documentElement.removeEventListener('pointerleave', salir)
      removeEventListener('blur', salir)
      removeEventListener('deviceorientation', girar)
    }
  }, [])
}

// En iPhone el giroscopio necesita permiso, y solo se puede pedir tras un toque
let permisoPedido = false
function pedirGiroscopio() {
  if (permisoPedido) return
  permisoPedido = true
  const DOE = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
  if (DOE && typeof DOE.requestPermission === 'function') DOE.requestPermission().catch(() => {})
}

/* ---------- Deslizador ---------- */
function Deslizar() {
  const pista = useRef<HTMLDivElement>(null)
  const perilla = useRef<HTMLButtonElement>(null)
  const x = useMotionValue(0)
  const movio = useRef(false)
  const [listo, setListo] = useState(false)
  useVidrio(perilla, 'perilla')

  const maximo = () => (pista.current && perilla.current ? pista.current.clientWidth - perilla.current.offsetWidth - 16 : 0)
  const quieto = sinMovimiento()

  const completar = async () => {
    setListo(true)
    sonidos.listo()
    await animate(x, maximo(), quieto ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 30 })
    const destino = document.getElementById('proyectos')
    destino?.scrollIntoView({ behavior: quieto ? 'auto' : 'smooth' })
    destino?.focus({ preventScroll: true })
    setTimeout(() => { setListo(false); animate(x, 0, { type: 'spring', stiffness: 260, damping: 22 }) }, 800)
  }

  return (
    <div className={'deslizar' + (listo ? ' listo' : '')} ref={pista}>
      <span className="pista">Desliza para ver los proyectos</span>
      <motion.button
        ref={perilla}
        className="perilla vidrio"
        type="button"
        aria-label="Ver los proyectos"
        style={{ x }}
        drag="x"
        dragConstraints={pista}
        dragElastic={0.04}
        dragMomentum={false}
        onPointerDown={() => { movio.current = false }}
        onDragStart={() => { movio.current = true; estado.arrastrando = true; sonidos.tomar() }}
        onDragEnd={() => {
          estado.arrastrando = false
          if (x.get() > maximo() * 0.7) completar()
          else { sonidos.soltar(); animate(x, 0, { type: 'spring', stiffness: 420, damping: 24 }) }
        }}
        onClick={() => { if (!movio.current) completar() }}
        whileTap={{ scale: 0.94 }}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
      </motion.button>
    </div>
  )
}

/* ---------- Portada ---------- */
function Portada({ conWebGL }: { conWebGL: boolean }) {
  const panel = useRef<HTMLDivElement>(null)
  const ranura = useRef<HTMLButtonElement>(null)
  useVidrio(panel, 'panel', 0) // vidrio transparente: el logo se ve nítido detrás
  useEffect(() => {
    estado.ranuraLogo = ranura.current
    return () => { estado.ranuraLogo = null }
  }, [])

  const separar = () => {
    pedirGiroscopio()
    estado.separar++
    sonidos.separar()
  }

  return (
    <header className="portada">
      <div className="tarjeta-logo vidrio" ref={panel}>
        <h1 className="oculto">Monono</h1>
        <button className="ranura" ref={ranura} type="button" onClick={separar}
          aria-label="Logo de Monono. Toca para separar las letras" onPointerEnter={() => sonidos.toque()}>
          {!conWebGL && (
            <svg viewBox={`0 0 ${LETRAS_W} ${LETRAS_H}`} aria-hidden="true"><path fill="#fff" fillRule="evenodd" d={LETRAS_D} /></svg>
          )}
        </button>
        <Deslizar />
      </div>
    </header>
  )
}

/* ---------- Proyectos ---------- */
interface Proyecto { clase: string; nombre: string; url: string; texto: string; accion: string; vista: React.ReactNode }

const PROYECTOS: Proyecto[] = [
  {
    clase: 'bajon',
    nombre: 'Bajón del Barrio',
    url: 'https://bajon.monono.art',
    texto: 'Hamburguesería con sabor a rap: un vinilo que puedes rayar, un chef que baila con la música y pedidos directos por WhatsApp.',
    accion: 'Visitar la página',
    vista: (<>
      <img className="disco" src="/img/disco.webp" alt="" draggable={false} />
      <img className="logo-bajon" src="/img/bajon.svg" alt="" draggable={false} />
    </>),
  },
  {
    clase: 'keycity',
    nombre: 'Key City',
    url: 'https://manolojaime.github.io/keycity/',
    texto: 'Una ciudad para practicar inglés: libros por unidad, exámenes que dan monedas, una tienda de ropa para tu personaje y una plaza para platicar.',
    accion: 'Entrar a Key City',
    vista: (<>
      <img className="ciudad" src="/img/keycity.svg" alt="" draggable={false} />
      <span className="taxi" aria-hidden="true" />
    </>),
  },
]

function Tarjeta({ p }: { p: Proyecto }) {
  const ref = useRef<HTMLLIElement>(null)
  const arrastro = useRef(false)
  const vidrio = useVidrio(ref, 'panel')
  const marcar = (si: boolean) => {
    if (vidrio.current) vidrio.current.arriba = si
    ref.current?.classList.toggle('arrastrando', si)
  }
  const quieto = sinMovimiento()
  return (
    <motion.li
      ref={ref}
      className={'proyecto vidrio ' + p.clase}
      drag={!quieto}
      dragSnapToOrigin
      dragElastic={0.55}
      dragTransition={{ bounceStiffness: 260, bounceDamping: 13 }}
      whileDrag={{ scale: 1.03, cursor: 'grabbing' }}
      onPointerDown={() => { arrastro.current = false }}
      onDragStart={() => { arrastro.current = true; estado.arrastrando = true; marcar(true); sonidos.tomar() }}
      onDragEnd={() => { estado.arrastrando = false; sonidos.soltar() }}
      onAnimationComplete={() => { if (!estado.arrastrando) marcar(false) }}
      onDragTransitionEnd={() => marcar(false)}
      onPointerEnter={() => sonidos.toque()}
    >
      <a href={p.url} draggable={false} onClick={e => { if (arrastro.current) e.preventDefault() }}>
        <div className="vista">{p.vista}</div>
        <div>
          <h3>{p.nombre}</h3>
          <p>{p.texto}</p>
          <span className="ir">{p.accion}</span>
        </div>
      </a>
    </motion.li>
  )
}

/* ---------- Botón de sonido ---------- */
function BotonSonido() {
  const [on, setOn] = useState(sonidoActivo())
  const ref = useRef<HTMLButtonElement>(null)
  useVidrio(ref, 'panel')
  useEffect(() => alCambiarSonido(setOn), [])
  return (
    <button ref={ref} className="boton-sonido vidrio" type="button" aria-pressed={on} onClick={() => cambiarSonido(!on)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
        {on ? <><path d="M16.5 8.5a5 5 0 0 1 0 7" /><path d="M19 6a8.5 8.5 0 0 1 0 12" /></> : <path d="M17 9l5 6M22 9l-5 6" />}
      </svg>
      <span>{on ? 'Sonido' : 'Sin sonido'}</span>
    </button>
  )
}

export default function App() {
  const [conWebGL] = useState(hayWebGL2)
  const [escenaLista, setEscenaLista] = useState(false)
  usePuntero()

  useEffect(() => {
    document.documentElement.classList.toggle('con-webgl', conWebGL && escenaLista)
    document.documentElement.classList.toggle('sin-webgl', !conWebGL)
  }, [conWebGL, escenaLista])

  return (
    <>
      {!conWebGL || !escenaLista ? <div className="fondo-css" aria-hidden="true" /> : null}
      {conWebGL && (
        <Suspense fallback={null}>
          <Fondo alListo={() => setEscenaLista(true)} />
        </Suspense>
      )}
      <BotonSonido />
      <Portada conWebGL={conWebGL && escenaLista} />
      <main id="proyectos" tabIndex={-1}>
        <h2>Proyectos</h2>
        <p className="intro">Estos son los proyectos que ya están en línea. Puedes arrastrarlos.</p>
        <ul className="proyectos">
          {PROYECTOS.map(p => <Tarjeta key={p.clase} p={p} />)}
        </ul>
      </main>
      <footer>
        <p>El código de estos proyectos está en <a href="https://github.com/ManoloJaime">GitHub</a>.</p>
      </footer>
    </>
  )
}
