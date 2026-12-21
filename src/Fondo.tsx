import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import { estado, vidrios, sinMovimiento } from './estado'
import { LETRAS_D, LETRAS_W, LETRAS_H } from './letras'
import { vertice, fragmento, MAX_VIDRIOS } from './sombreador'

const FOV = 30
const tanMedio = Math.tan(THREE.MathUtils.degToRad(FOV / 2))

/* ---------- Logo MONONO en 3D ---------- */
function useLetras() {
  return useMemo(() => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LETRAS_W} ${LETRAS_H}"><path fill="#fff" fill-rule="evenodd" d="${LETRAS_D}"/></svg>`
    const datos = new SVGLoader().parse(svg)
    const formas = datos.paths.flatMap(p => SVGLoader.createShapes(p))
    return formas.map((forma, i) => {
      const geo = new THREE.ExtrudeGeometry(forma, {
        depth: 26, bevelEnabled: true, bevelThickness: 4, bevelSize: 2.2, bevelSegments: 4, curveSegments: 10,
      })
      geo.computeBoundingBox()
      const bb = geo.boundingBox!
      const cx = (bb.min.x + bb.max.x) / 2 - LETRAS_W / 2
      const cy = (bb.min.y + bb.max.y) / 2 - LETRAS_H / 2
      // centra cada pieza en su propio origen, para que gire sobre sí misma al separarse
      geo.translate(-(cx + LETRAS_W / 2), -(cy + LETRAS_H / 2), -13)
      const azar = (s: number) => { const x = Math.sin(i * 91.7 + s * 13.3) * 43758.5; return x - Math.floor(x) }
      const dir = new THREE.Vector3(cx, cy, 0).normalize()
      return {
        geo,
        base: new THREE.Vector3(cx, cy, 0),
        dir: new THREE.Vector3(dir.x * 1.2 + (azar(1) - 0.5) * 0.6, dir.y + (azar(2) - 0.5) * 0.6, 0.6 + azar(3)),
        giro: new THREE.Vector3((azar(4) - 0.5) * 2.4, (azar(5) - 0.5) * 2.4, (azar(6) - 0.5) * 1.6),
      }
    })
  }, [])
}

function Logo() {
  const letras = useLetras()
  const grupo = useRef<THREE.Group>(null)
  const piezas = useRef<(THREE.Mesh | null)[]>([])
  const resorte = useRef({ x: 0, v: 0, visto: 0 })
  const { size } = useThree()
  const quieto = useMemo(sinMovimiento, [])

  const material = useMemo(() => new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'), roughness: 0.32, metalness: 0.05,
    emissive: new THREE.Color('#5a1652'), emissiveIntensity: 0.25,
  }), [])

  useFrame((s, dt) => {
    const g = grupo.current
    const ranura = estado.ranuraLogo
    if (!g) return
    if (!ranura) { g.visible = false; return }
    const r = ranura.getBoundingClientRect()
    g.visible = r.bottom > -200 && r.top < size.height + 200
    if (!g.visible) return
    dt = Math.min(dt, 1 / 20)

    // Coloca el logo justo detrás del hueco del DOM (1 unidad = 1 px CSS en z = 0)
    g.position.set(r.left + r.width / 2 - size.width / 2, size.height / 2 - (r.top + r.height / 2), 0)
    const esc = r.height / LETRAS_H
    g.scale.set(esc, -esc, esc) // el SVG tiene la Y hacia abajo

    // Inclinación hacia el cursor o según el giroscopio
    const t = s.clock.elapsedTime
    const flotaX = quieto ? 0 : Math.sin(t * 0.7) * 0.05
    const flotaY = quieto ? 0 : Math.cos(t * 0.5) * 0.08
    const objX = estado.inclY * 0.32 + flotaX
    const objY = estado.inclX * 0.55 + flotaY
    const f = 1 - Math.pow(0.0015, dt)
    g.rotation.x += (objX - g.rotation.x) * f
    g.rotation.y += (objY - g.rotation.y) * f

    // Resorte para separar y volver a juntar las letras
    const rs = resorte.current
    if (estado.separar !== rs.visto) {
      rs.visto = estado.separar
      rs.v += quieto ? 0 : 11
    }
    const a = -70 * rs.x - 7 * rs.v
    rs.v += a * dt
    rs.x += rs.v * dt
    const e = rs.x
    letras.forEach((l, i) => {
      const m = piezas.current[i]
      if (!m) return
      m.position.set(l.base.x + l.dir.x * e * 150, l.base.y + l.dir.y * e * 150, l.dir.z * e * 160)
      m.rotation.set(l.giro.x * e, l.giro.y * e, l.giro.z * e)
    })
  })

  return (
    <group ref={grupo}>
      {letras.map((l, i) => (
        <mesh key={i} ref={el => { piezas.current[i] = el }} geometry={l.geo} material={material} />
      ))}
    </group>
  )
}

/* ---------- Letras gigantes y tenues detrás de todo: le dan al vidrio algo que doblar ---------- */
function LetrasFondo() {
  const malla = useRef<THREE.Mesh>(null)
  const { size } = useThree()
  const quieto = useMemo(sinMovimiento, [])
  const geo = useMemo(() => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LETRAS_W} ${LETRAS_H}"><path fill="#fff" fill-rule="evenodd" d="${LETRAS_D}"/></svg>`
    const formas = new SVGLoader().parse(svg).paths.flatMap(p => SVGLoader.createShapes(p))
    const g = new THREE.ShapeGeometry(formas, 12)
    g.translate(-LETRAS_W / 2, -LETRAS_H / 2, 0)
    return g
  }, [])
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.14, depthWrite: false }), [])
  useFrame(s => {
    const m = malla.current
    if (!m) return
    const z = -300
    const camZ = size.height / 2 / tanMedio
    const k = (camZ - z) / camZ // compensa la perspectiva
    const t = quieto ? 0 : s.clock.elapsedTime
    const esc = (size.height * 1.5 / LETRAS_H) * k
    m.scale.set(esc, -esc, 1)
    m.position.set((size.width * 0.33 + Math.sin(t * 0.05) * size.width * 0.04) * k, (size.height * 0.05 + Math.cos(t * 0.04) * size.height * 0.05) * k, z)
    m.rotation.z = THREE.MathUtils.degToRad(8 - Math.sin(t * 0.03) * 3)
  })
  return <mesh ref={malla} geometry={geo} material={mat} renderOrder={-1} />
}

/* ---------- Cámara: 1 unidad = 1 px CSS en el plano z = 0 ---------- */
function Camara() {
  const { camera, size } = useThree()
  useEffect(() => {
    const c = camera as THREE.PerspectiveCamera
    c.fov = FOV
    c.position.set(0, 0, size.height / 2 / tanMedio)
    c.near = 10
    c.far = c.position.z * 3
    c.updateProjectionMatrix()
  }, [camera, size])
  return null
}

/* ---------- Composición final con el vidrio ---------- */
// El radio de cada panel se lee del CSS una vez y se vuelve a leer al cambiar el tamaño de la ventana
const radios = new WeakMap<HTMLElement, number>()
let generacionRadios = 0
addEventListener('resize', () => { generacionRadios++ })
const radioGen = new WeakMap<HTMLElement, number>()

function radioDe(el: HTMLElement, w: number, h: number) {
  if (radioGen.get(el) !== generacionRadios || !radios.has(el)) {
    radios.set(el, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0)
    radioGen.set(el, generacionRadios)
  }
  return Math.min(radios.get(el)!, w / 2, h / 2)
}

function Composicion() {
  const { gl, scene, camera, size } = useThree()
  const quieto = useMemo(sinMovimiento, [])
  const objetivo = useMemo(() => new THREE.WebGLRenderTarget(1, 1, { samples: 4 }), [])
  const lupa = useRef({ x: -999, y: -999, vis: 0 })

  const { escenaFinal, camaraFinal, material } = useMemo(() => {
    const material = new THREE.ShaderMaterial({
      vertexShader: vertice,
      fragmentShader: fragmento,
      uniforms: {
        uEscena: { value: null },
        uVista: { value: new THREE.Vector2(1, 1) },
        uTiempo: { value: 0 },
        uRects: { value: Array.from({ length: MAX_VIDRIOS }, () => new THREE.Vector4()) },
        uRadios: { value: new Array(MAX_VIDRIOS).fill(0) },
        uTipos: { value: new Array(MAX_VIDRIOS).fill(0) },
        uDesen: { value: new Array(MAX_VIDRIOS).fill(0) },
        uN: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    })
    const escenaFinal = new THREE.Scene()
    escenaFinal.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material))
    return { escenaFinal, camaraFinal: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), material }
  }, [])

  useEffect(() => {
    const pr = gl.getPixelRatio()
    objetivo.setSize(Math.round(size.width * pr), Math.round(size.height * pr))
  }, [gl, size, objetivo])

  useEffect(() => () => { objetivo.dispose(); material.dispose() }, [objetivo, material])

  useFrame((s, dt) => {
    const u = material.uniforms
    u.uVista.value.set(size.width, size.height)
    if (!quieto) u.uTiempo.value = s.clock.elapsedTime

    // Lupa: sigue al cursor con un poco de retraso
    const L = lupa.current
    let sobrePanel = false
    vidrios.forEach(v => {
      if (v.tipo !== 'panel' || !v.el) return
      const r = v.el.getBoundingClientRect()
      if (estado.px > r.left - 30 && estado.px < r.right + 30 && estado.py > r.top - 30 && estado.py < r.bottom + 30) sobrePanel = true
    })
    const finoYDentro = estado.punteroDentro && !sobrePanel && matchMedia('(pointer: fine)').matches && !quieto && !estado.arrastrando
    const f = 1 - Math.pow(0.0005, Math.min(dt, 0.05))
    if (L.x < -900) { L.x = estado.px; L.y = estado.py }
    L.x += (estado.px - L.x) * f
    L.y += (estado.py - L.y) * f
    L.vis += ((finoYDentro ? 1 : 0) - L.vis) * f

    let n = 0
    const poner = (x: number, y: number, w: number, h: number, r: number, tipo: number, desen = 0) => {
      if (n >= MAX_VIDRIOS) return
      if (y + h < -40 || y > size.height + 40) return
      u.uRects.value[n].set(x, y, w, h)
      u.uRadios.value[n] = r
      u.uTipos.value[n] = tipo
      u.uDesen.value[n] = desen
      n++
    }
    // Primero la lupa y la perilla, para que queden por encima de los paneles
    if (L.vis > 0.02) {
      const d = 112 * L.vis
      poner(L.x - d / 2, L.y - d / 2, d, d, d / 2, 1)
    }
    vidrios.forEach(v => {
      if (v.tipo === 'perilla' && v.el) {
        const r = v.el.getBoundingClientRect()
        poner(r.left, r.top, r.width, r.height, r.width / 2, 2)
      }
    })
    const paneles = [...vidrios].filter(v => v.tipo === 'panel').sort((a, b) => Number(!!b.arriba) - Number(!!a.arriba))
    paneles.forEach(v => {
      if (v.el) {
        const r = v.el.getBoundingClientRect()
        poner(r.left, r.top, r.width, r.height, radioDe(v.el, r.width, r.height), 0, v.desenfoque ?? 10)
      }
    })
    u.uN.value = n

    gl.setRenderTarget(objetivo)
    gl.setClearColor(0x000000, 0)
    gl.clear()
    gl.render(scene, camera)
    gl.setRenderTarget(null)
    u.uEscena.value = objetivo.texture
    gl.render(escenaFinal, camaraFinal)
  }, 1)

  return null
}

export default function Fondo({ alListo }: { alListo: () => void }) {
  return (
    <div className="lienzo" aria-hidden="true">
      <Canvas
        flat
        linear
        dpr={[1, 1.75]}
        gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }}
        camera={{ fov: FOV, position: [0, 0, 1000] }}
        onCreated={() => alListo()}
        style={{ pointerEvents: 'none' }}
      >
        <Camara />
        <ambientLight intensity={0.9} />
        <directionalLight position={[-400, 600, 800]} intensity={2.2} />
        <directionalLight position={[600, -200, 300]} intensity={1.2} color="#f2a6e6" />
        <LetrasFondo />
        <Logo />
        <Composicion />
      </Canvas>
    </div>
  )
}
