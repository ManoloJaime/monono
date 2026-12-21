import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { estado, hayWebGL2, sinMovimiento, radioCuenco, type Modo } from './estado'
import { limpiar, GROSOR_LOGO } from './vaho'
import { secar } from './lluvia'
import { LETRAS_D, LETRAS_W, LETRAS_H } from './letras'
import { sonidos, sonidoActivo, cambiarSonido, alCambiarSonido, lluviaDeFondo } from './sonido'

// La escena 3D se carga aparte, para que el contenido aparezca primero
const Fondo = lazy(() => import('./Fondo'))
const RainyDos = lazy(() => import('./RainyDos'))

/* ---------- Puntero y giroscopio ---------- */
function usePuntero() {
  useEffect(() => {
    const mover = (e: PointerEvent) => {
      estado.px = e.clientX
      estado.py = e.clientY
      if (!estado.giroscopio) {
        estado.inclX = (e.clientX / innerWidth) * 2 - 1
        estado.inclY = (e.clientY / innerHeight) * 2 - 1
      }
    }
    const girar = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return
      estado.giroscopio = true
      estado.inclX = Math.max(-1, Math.min(1, e.gamma / 30))
      estado.inclY = Math.max(-1, Math.min(1, (e.beta - 45) / 30))
    }
    addEventListener('pointermove', mover, { passive: true })
    addEventListener('deviceorientation', girar)
    return () => {
      removeEventListener('pointermove', mover)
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

/* ---------- Órbita: los proyectos flotan alrededor del logo ----------
   Giran en un anillo inclinado: cuando pasan por detrás del logo se achican,
   se desvanecen y se desenfocan; cuando pasan por delante crecen y brillan. */
function Orbita({ ranura, activo, setActivo }: {
  ranura: React.RefObject<HTMLButtonElement | null>
  activo: number | null
  setActivo: (i: number | null) => void
}) {
  const orbes = useRef<(HTMLAnchorElement | null)[]>([])
  const activoRef = useRef(activo)
  activoRef.current = activo

  useEffect(() => {
    const quieto = sinMovimiento()
    let angulo = 0.35
    let vel = 0.12
    let raf = 0
    let antes = performance.now()
    const cuadro = (ahora: number) => {
      const dt = Math.min((ahora - antes) / 1000, 0.05)
      antes = ahora
      // Se detiene con suavidad mientras miras un proyecto
      const objetivoVel = quieto || activoRef.current !== null ? 0 : 0.12
      vel += (objetivoVel - vel) * Math.min(dt * 2.5, 1)
      angulo += vel * dt

      const r = ranura.current?.getBoundingClientRect()
      if (r) {
        const cx = r.left + r.width / 2
        const cy = r.top + r.height / 2
        const W = innerWidth, H = innerHeight
        const t = ahora / 1000
        const barcos: { x: number; y: number }[] = []
        orbes.current.forEach((el, i) => {
          if (!el) return
          const a = angulo + (i * Math.PI * 2) / PROYECTOS.length
          const esActivo = activoRef.current === i
          if (estado.modo === 'noodle') {
            // Navegan en el caldo: dan vueltas con la corriente y se mecen
            const R = radioCuenco(W, H)
            const rr = Math.min(R * 0.66, W / 2 - 52) * (1 + (quieto ? 0 : Math.sin(t * 0.35 + i * 2.4) * 0.06))
            const x = cx + Math.cos(a * 0.8) * rr
            const y = cy + Math.sin(a * 0.8) * rr
            const mece = quieto ? 0 : Math.sin(t * 1.1 + i * 1.7) * 7
            const sube = quieto ? 1 : 1 + Math.sin(t * 1.4 + i) * 0.03
            el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${mece.toFixed(2)}deg) scale(${((esActivo ? 1.12 : 1) * sube).toFixed(3)})`
            el.style.opacity = '1'
            el.style.filter = 'none'
            el.style.zIndex = String(esActivo ? 30 : 20)
            barcos.push({ x, y: y - el.offsetHeight * 0.12 })
          } else if (estado.modo === 'rainy' || estado.modo === 'rainy2') {
            // Pegados al vidrio a los lados del logo, cada uno en un círculo sin vaho
            const lado = i % 2 === 0 ? 1 : -1
            const estrecho = W < 640
            const x = estrecho ? cx + lado * W * 0.24 : cx + lado * Math.min(Math.max(r.width * 1.25, 300), W / 2 - 90)
            const y = (estrecho ? cy + r.height * 0.95 : cy + (i % 2 === 0 ? 0.1 : -0.1) * r.height) + (quieto ? 0 : Math.sin(t * 0.6 + i * 2) * 3)
            el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${esActivo ? 1.08 : 1})`
            el.style.opacity = '1'
            el.style.filter = 'none'
            el.style.zIndex = String(esActivo ? 30 : 20)
            barcos.push({ x, y: y - el.offsetHeight * 0.12 })
          } else if (estado.modo === 'neon') {
            // Letreritos colgados de un cable a los lados del letrero, meciéndose con el viento
            const lado = i % 2 === 0 ? 1 : -1
            const estrecho = W < 640
            const x = estrecho ? cx + lado * W * 0.24 : cx + lado * Math.min(Math.max(r.width * 1.25, 300), W / 2 - 90)
            const y = estrecho ? cy + r.height * 0.78 : cy + (i % 2 === 0 ? 0.12 : -0.08) * r.height
            const mece = quieto ? 0 : Math.sin(t * 0.8 + i * 1.9) * 1.6 + Math.sin(t * 2.3 + i) * 0.4
            el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${mece.toFixed(2)}deg) scale(${esActivo ? 1.1 : 1})`
            el.style.opacity = '1'
            el.style.filter = 'none'
            el.style.zIndex = String(esActivo ? 30 : 20)
          } else {
            // Giran en un anillo inclinado alrededor del logo
            const rx = Math.min(W / 2 - 64, Math.max(r.width * 1.5, 380))
            const ry = r.height * (W < 640 ? 1.0 : 0.78) // en celular la órbita es más alta que ancha
            const z = Math.sin(a) // 1 = al frente (abajo), -1 = detrás (arriba)
            const flota = quieto ? 0 : Math.sin(t * 0.9 + i * 2.1) * 8
            const x = cx + Math.cos(a) * rx
            const y = cy + z * ry + flota
            const frente = (z + 1) / 2
            const esc = esActivo ? 1.15 : 0.7 + 0.38 * frente
            el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${esc.toFixed(3)})`
            el.style.opacity = String(esActivo ? 1 : 0.55 + 0.45 * frente)
            el.style.filter = esActivo || frente > 0.6 ? 'none' : `blur(${((0.6 - frente) * 4).toFixed(2)}px)`
            el.style.zIndex = String(esActivo ? 30 : Math.round(10 + frente * 10))
          }
        })
        estado.barcos = barcos
      }
      raf = requestAnimationFrame(cuadro)
    }
    raf = requestAnimationFrame(cuadro)
    return () => cancelAnimationFrame(raf)
  }, [ranura])

  const tipoPuntero = useRef('mouse')
  const yaEstabaActivo = useRef(false)

  return (
    <nav className="orbita" aria-label="Proyectos">
      {PROYECTOS.map((p, i) => (
        <a
          key={p.clase}
          ref={el => { orbes.current[i] = el }}
          className={'orbe ' + p.clase + (activo === i ? ' activo' : '')}
          href={p.url}
          draggable={false}
          aria-describedby="leyenda"
          onPointerEnter={e => { if (e.pointerType === 'mouse') { setActivo(i); if (estado.modo === 'neon') sonidos.zumbido(); else sonidos.toque() } }}
          onPointerLeave={e => { if (e.pointerType === 'mouse') setActivo(null) }}
          onFocus={() => setActivo(i)}
          onPointerDown={e => { tipoPuntero.current = e.pointerType; yaEstabaActivo.current = activoRef.current === i }}
          onClick={e => {
            // En pantallas táctiles el primer toque muestra la descripción; el segundo abre el proyecto
            if (tipoPuntero.current !== 'mouse' && !yaEstabaActivo.current) { e.preventDefault(); setActivo(i); sonidos.toque() }
          }}
        >
          <span className="vista">{p.vista}</span>
          <span className="nombre">{p.nombre}</span>
        </a>
      ))}
    </nav>
  )
}

/* ---------- Leyenda: la descripción del proyecto que estás viendo ---------- */
function Leyenda({ activo, setActivo }: { activo: number | null; setActivo: (i: number | null) => void }) {
  const [mostrado, setMostrado] = useState<number | null>(activo)
  useEffect(() => {
    if (activo !== null) { setMostrado(activo); return }
    const t = setTimeout(() => setMostrado(null), 900)
    return () => clearTimeout(t)
  }, [activo])
  const p = mostrado !== null ? PROYECTOS[mostrado] : null
  return (
    <div id="leyenda" className={'leyenda' + (activo !== null ? ' visible' : '')} aria-live="polite"
      onPointerEnter={e => { if (e.pointerType === 'mouse' && mostrado !== null) setActivo(mostrado) }}
      onPointerLeave={e => { if (e.pointerType === 'mouse') setActivo(null) }}>
      {p && (<>
        <h2>{p.nombre}</h2>
        <p>{p.texto}</p>
        <a className="ir" href={p.url} tabIndex={activo !== null ? 0 : -1}>{p.accion}</a>
      </>)}
    </div>
  )
}

/* ---------- Selector de modo ---------- */
const CLAVE_MODO = 'monono-modo'
function modoGuardado(): Modo {
  try {
    const m = localStorage.getItem(CLAVE_MODO)
    return m === 'noodle' || m === 'neon' || m === 'rainy' || m === 'rainy2' ? m : 'etereo'
  } catch { return 'etereo' }
}

function SelectorModo({ modo, cambiar }: { modo: Modo; cambiar: (m: Modo) => void }) {
  const opciones: { valor: Modo; texto: string }[] = [
    { valor: 'etereo', texto: 'Etéreo' },
    { valor: 'noodle', texto: 'Noodle' },
    { valor: 'neon', texto: 'Neón' },
    { valor: 'rainy', texto: 'Rainy' },
    { valor: 'rainy2', texto: 'Rainy 2' },
  ]
  return (
    <div className="selector-modo" role="radiogroup" aria-label="Modo de presentación">
      {opciones.map(o => (
        <button key={o.valor} type="button" role="radio" aria-checked={modo === o.valor}
          className={modo === o.valor ? 'elegido' : ''} onClick={() => cambiar(o.valor)}>
          {o.texto}
        </button>
      ))}
    </div>
  )
}

/* ---------- Botón de sonido ---------- */
function BotonSonido() {
  const [on, setOn] = useState(sonidoActivo())
  useEffect(() => alCambiarSonido(setOn), [])
  return (
    <button className="boton-sonido" type="button" aria-pressed={on} onClick={() => cambiarSonido(!on)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
        {on ? <><path d="M16.5 8.5a5 5 0 0 1 0 7" /><path d="M19 6a8.5 8.5 0 0 1 0 12" /></> : <path d="M17 9l5 6M22 9l-5 6" />}
      </svg>
      <span>{on ? 'Sonido' : 'Sin sonido'}</span>
    </button>
  )
}

/* ---------- Neón: comparar el resplandor propio con el bloom de three.js ---------- */
function BotonBloom() {
  const [on, setOn] = useState(() => {
    let guardado = false
    try { guardado = localStorage.getItem('monono-bloom') === '1' } catch { /* sin almacenamiento */ }
    estado.bloom = guardado
    return guardado
  })
  const cambiar = (v: boolean) => {
    setOn(v); estado.bloom = v
    try { localStorage.setItem('monono-bloom', v ? '1' : '0') } catch { /* sin almacenamiento */ }
    sonidos.zumbido()
  }
  return (
    <div className="boton-bloom" role="radiogroup" aria-label="Tipo de resplandor del neón">
      <button type="button" role="radio" aria-checked={!on} className={!on ? 'elegido' : ''} onClick={() => cambiar(false)}>Resplandor propio</button>
      <button type="button" role="radio" aria-checked={on} className={on ? 'elegido' : ''} onClick={() => cambiar(true)}>Bloom</button>
    </div>
  )
}

export default function App() {
  const [conWebGL] = useState(hayWebGL2)
  const [escenaLista, setEscenaLista] = useState(false)
  const [activo, setActivo] = useState<number | null>(null)
  const [modo, setModo] = useState<Modo>(modoGuardado)
  const ranura = useRef<HTMLButtonElement>(null)
  usePuntero()

  useEffect(() => {
    estado.ranuraLogo = ranura.current
    return () => { estado.ranuraLogo = null }
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('con-webgl', conWebGL && escenaLista)
  }, [conWebGL, escenaLista])

  useEffect(() => {
    estado.modo = modo
    document.documentElement.classList.toggle('modo-noodle', modo === 'noodle')
    document.documentElement.classList.toggle('modo-neon', modo === 'neon')
    document.documentElement.classList.toggle('modo-rainy', modo === 'rainy')
    document.documentElement.classList.toggle('modo-rainy2', modo === 'rainy2')
    try { localStorage.setItem(CLAVE_MODO, modo) } catch { /* sin almacenamiento */ }
    lluviaDeFondo(modo === 'rainy' || modo === 'rainy2')
  }, [modo])

  const cambiarModo = (m: Modo) => {
    if (m === modo) return
    setModo(m)
    estado.separar++ // las letras se separan y vuelven ya con la nueva forma
    if (m === 'neon') sonidos.zumbido(); else sonidos.separar()
  }

  // Tocar o enfocar fuera de los proyectos cierra la descripción
  useEffect(() => {
    const fuera = (e: Event) => {
      const t = e.target as HTMLElement | null
      if (!t?.closest?.('.orbe, .leyenda')) setActivo(null)
    }
    addEventListener('pointerdown', fuera)
    addEventListener('focusin', fuera)
    return () => { removeEventListener('pointerdown', fuera); removeEventListener('focusin', fuera) }
  }, [])

  // Rainy: dibujar en el vaho arrastrando el dedo o el mouse, con el mismo grosor que el logo
  const [dibujo, setDibujo] = useState(false)
  const [alientoDos, setAlientoDos] = useState(0)
  // Rainy 2 se monta la primera vez que se entra y ya no se desmonta (ver RainyDos)
  const [rainyDosVisto, setRainyDosVisto] = useState(modo === 'rainy2')
  useEffect(() => { if (modo === 'rainy2') setRainyDosVisto(true) }, [modo])
  useEffect(() => {
    if (modo !== 'rainy') return
    estado.trazadoInicio = performance.now() / 1000 + 0.4 // al entrar, el logo se escribe
    let antes: { x: number; y: number } | null = null
    const grosor = () => {
      const r = ranura.current?.getBoundingClientRect()
      return r ? GROSOR_LOGO * r.height / LETRAS_H : 14
    }
    const bajar = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest?.('.orbe, button, a, .leyenda')) return
      antes = { x: e.clientX, y: e.clientY }
      limpiar(e.clientX, e.clientY, e.clientX + 0.1, e.clientY, grosor())
      setDibujo(true)
    }
    const mover = (e: PointerEvent) => {
      if (!antes) return
      const g = grosor()
      // los puntos intermedios que el navegador juntó en este evento: el trazo sale más suave
      const pts = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e]
      for (const q of pts.length ? pts : [e]) {
        limpiar(antes.x, antes.y, q.clientX, q.clientY, g)
        secar(antes.x, antes.y, q.clientX, q.clientY, g)
        antes = { x: q.clientX, y: q.clientY }
      }
    }
    const subir = () => { antes = null }
    addEventListener('pointerdown', bajar)
    addEventListener('pointermove', mover, { passive: true })
    addEventListener('pointerup', subir)
    addEventListener('pointercancel', subir)
    return () => {
      removeEventListener('pointerdown', bajar)
      removeEventListener('pointermove', mover)
      removeEventListener('pointerup', subir)
      removeEventListener('pointercancel', subir)
    }
  }, [modo])

  const separar = (e?: React.MouseEvent) => {
    pedirGiroscopio()
    if (estado.modo === 'rainy2') {
      setAlientoDos(n => n + 1)
      sonidos.aliento()
      return
    }
    if (estado.modo === 'rainy') {
      // aliento sobre el vidrio: borra el logo y luego se vuelve a escribir
      const r = ranura.current?.getBoundingClientRect()
      const x = e && e.clientX ? e.clientX : r ? r.left + r.width / 2 : innerWidth / 2
      const y = e && e.clientY ? e.clientY : r ? r.top + r.height / 2 : innerHeight / 2
      estado.aliento = { t0: performance.now() / 1000, x, y }
      sonidos.aliento()
      return
    }
    if (estado.modo === 'neon') {
      // el letrero falla: se apaga, chisporrotea y vuelve a encender
      estado.parpadeo = performance.now() / 1000
      sonidos.zumbido()
      return
    }
    estado.separar++
    sonidos.separar()
  }

  const verLogo = conWebGL && escenaLista
  return (
    <>
      {!verLogo && <div className="fondo-css" aria-hidden="true" />}
      {conWebGL && (
        <Suspense fallback={null}>
          <Fondo alListo={() => setEscenaLista(true)} modo={modo} />
        </Suspense>
      )}
      {rainyDosVisto && (
        <Suspense fallback={null}>
          <RainyDos ranura={ranura} aliento={alientoDos} activo={modo === 'rainy2'} alDibujar={() => setDibujo(true)} />
        </Suspense>
      )}
      <SelectorModo modo={modo} cambiar={cambiarModo} />
      <BotonSonido />
      {modo === 'neon' && conWebGL && <BotonBloom />}
      <main className="cielo">
        <h1 className="oculto">Monono</h1>
        <button className="ranura" ref={ranura} type="button" onClick={separar}
          aria-label={modo === 'rainy' || modo === 'rainy2' ? 'Logo de Monono. Toca para echarle aliento' : modo === 'neon' ? 'Logo de Monono. Toca para que parpadee' : 'Logo de Monono. Toca para separar las letras'}>
          {!verLogo && (
            <svg viewBox={`0 0 ${LETRAS_W} ${LETRAS_H}`} aria-hidden="true"><path fill="#fff" fillRule="evenodd" d={LETRAS_D} /></svg>
          )}
        </button>
        <Orbita ranura={ranura} activo={activo} setActivo={setActivo} />
        <Leyenda activo={activo} setActivo={setActivo} />
        {(modo === 'rainy' || modo === 'rainy2') && <p className={'pista-vaho' + (dibujo || activo !== null ? ' oculta' : '')}>Dibuja en el vidrio</p>}
      </main>
      <footer>
        <a href="https://github.com/ManoloJaime">Código en GitHub</a>
      </footer>
    </>
  )
}
