import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { estado, sinMovimiento, radioCuenco, type Modo } from './estado'
import { LETRAS_D, LETRAS_W, LETRAS_H } from './letras'
import { FIDEOS, RADIO_FIDEO } from './fideos'
import { vertice, fragmento, MAX_BARCOS } from './sombreador'

const FOV = 30
const tanMedio = Math.tan(THREE.MathUtils.degToRad(FOV / 2))

/* ---------- Logo MONONO en 3D, sólido (modo etéreo) ---------- */
function useLetrasPlanas() {
  return useMemo(() => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LETRAS_W} ${LETRAS_H}"><path fill="#fff" fill-rule="evenodd" d="${LETRAS_D}"/></svg>`
    const formas = new SVGLoader().parse(svg).paths.flatMap(p => SVGLoader.createShapes(p))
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
      geo.setAttribute('fase', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(i * 1.7), 1))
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

/* ---------- Logo MONONO en 3D, hecho de fideos (modo noodle) ----------
   Cada trazo del logo es un tubo redondo que sigue la línea central de la letra,
   con las puntas redondeadas. */
function useLetrasFideo() {
  return useMemo(() => {
    return FIDEOS.map((linea, i) => {
      const pts = linea.map(([x, y]) => new THREE.Vector3(x - LETRAS_W / 2, y - LETRAS_H / 2, 0))
      const centro = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(pts.length)
      pts.forEach(p => p.sub(centro))
      const curva = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
      const largo = curva.getLength()
      const tubo = new THREE.TubeGeometry(curva, Math.max(24, Math.round(largo / 2.5)), RADIO_FIDEO, 20, false)
      const punta = (p: THREE.Vector3) => {
        const s = new THREE.SphereGeometry(RADIO_FIDEO, 20, 14)
        s.translate(p.x, p.y, p.z)
        return s
      }
      const geo = mergeGeometries([tubo, punta(pts[0]), punta(pts[pts.length - 1])])!
      geo.setAttribute('fase', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(i * 1.7), 1))
      const azar = (s: number) => { const x = Math.sin(i * 91.7 + s * 13.3) * 43758.5; return x - Math.floor(x) }
      const dir = centro.clone().setZ(0).normalize()
      return {
        geo,
        base: centro,
        dir: new THREE.Vector3(dir.x * 1.2 + (azar(1) - 0.5) * 0.6, dir.y + (azar(2) - 0.5) * 0.6, 0.6 + azar(3)),
        giro: new THREE.Vector3((azar(4) - 0.5) * 2.4, (azar(5) - 0.5) * 2.4, (azar(6) - 0.5) * 1.6),
      }
    })
  }, [])
}

// Ondulado de fideo en el vértice; con amplitud 0 la letra queda quieta
function conOndas(m: THREE.MeshPhysicalMaterial, ondas: { uT: { value: number }; uAmp: { value: number } }) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uT = ondas.uT
    sh.uniforms.uAmp = ondas.uAmp
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uT;
        uniform float uAmp;
        attribute float fase;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float w1 = sin(transformed.y * 0.055 + uT * 2.3 + fase);
        float w2 = sin(transformed.x * 0.05 + uT * 1.9 + fase * 1.3);
        float w3 = sin((transformed.x + transformed.y) * 0.035 + uT * 1.6 + fase * 0.7);
        transformed.x += w1 * uAmp;
        transformed.y += w2 * uAmp * 0.6;
        transformed.z += w3 * uAmp * 1.8;`)
  }
  return m
}

function Logo({ modo }: { modo: Modo }) {
  const planas = useLetrasPlanas()
  const fideos = useLetrasFideo()
  const letras = modo === 'noodle' ? fideos : planas
  const grupo = useRef<THREE.Group>(null)
  const piezas = useRef<(THREE.Mesh | null)[]>([])
  const resorte = useRef({ x: 0, v: 0, visto: 0 })
  const { size } = useThree()
  const quieto = useMemo(sinMovimiento, [])

  const ondas = useMemo(() => ({ uT: { value: 0 }, uAmp: { value: 0 } }), [])
  // Etéreo: perla iridiscente
  const perla = useMemo(() => conOndas(new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#fbf4ff'), roughness: 0.22, metalness: 0.0,
    iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [180, 520],
    sheen: 0.6, sheenColor: new THREE.Color('#e9c8f0'), sheenRoughness: 0.4,
    clearcoat: 0.6, clearcoatRoughness: 0.2,
    emissive: new THREE.Color('#b78ad0'), emissiveIntensity: 0.18,
  }), ondas), [ondas])
  // Noodle: fideo de trigo, mojado de caldo
  const trigo = useMemo(() => conOndas(new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ffe7a8'), roughness: 0.3, metalness: 0.0,
    clearcoat: 1, clearcoatRoughness: 0.12,
    sheen: 0.4, sheenColor: new THREE.Color('#fff1c9'),
    emissive: new THREE.Color('#a8701c'), emissiveIntensity: 0.2,
  }), ondas), [ondas])
  const material = modo === 'noodle' ? trigo : perla
  const meneo = useRef(0)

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
    const flota = quieto ? 0 : Math.sin(s.clock.elapsedTime * 0.8) * r.height * 0.025
    g.position.set(r.left + r.width / 2 - size.width / 2, size.height / 2 - (r.top + r.height / 2) + flota, 0)
    const esc = r.height / LETRAS_H
    g.scale.set(esc, -esc, esc) // el SVG tiene la Y hacia abajo

    // Inclinación hacia el cursor o según el giroscopio
    const t = s.clock.elapsedTime
    const flotaX = quieto ? 0 : Math.sin(t * 0.7) * 0.05
    const flotaY = quieto ? 0 : Math.cos(t * 0.5) * 0.08
    const k = estado.modo === 'noodle' ? 0.45 : 1
    const objX = (estado.inclY * 0.32 + flotaX) * k
    const objY = (estado.inclX * 0.55 + flotaY) * k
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

    // Bamboleo de fideo: suave siempre, más fuerte con el cursor encima y al separarse
    const encima = estado.px > r.left && estado.px < r.right && estado.py > r.top && estado.py < r.bottom
    const objetivoMeneo = quieto || estado.modo !== 'noodle' ? 0 : 1.4 + (encima ? 2.6 : 0) + Math.min(Math.abs(e) * 16, 9)
    meneo.current += (objetivoMeneo - meneo.current) * (1 - Math.pow(0.02, dt))
    ondas.uAmp.value = meneo.current
    ondas.uT.value = t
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
        <mesh key={modo + i} ref={el => { piezas.current[i] = el }} geometry={l.geo} material={material} />
      ))}
    </group>
  )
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

/* ---------- Composición final: cielo, halo, motas y el logo ---------- */
function Composicion() {
  const { gl, scene, camera, size } = useThree()
  const quieto = useMemo(sinMovimiento, [])
  const objetivo = useMemo(() => new THREE.WebGLRenderTarget(1, 1, { samples: 4 }), [])

  const { escenaFinal, camaraFinal, material } = useMemo(() => {
    const material = new THREE.ShaderMaterial({
      vertexShader: vertice,
      fragmentShader: fragmento,
      uniforms: {
        uEscena: { value: null },
        uVista: { value: new THREE.Vector2(1, 1) },
        uTiempo: { value: 12 },
        uCentro: { value: new THREE.Vector2(0, 0) },
        uHalo: { value: 300 },
        uCuenco: { value: 300 },
        uModo: { value: 0 },
        uBarcos: { value: Array.from({ length: MAX_BARCOS }, () => new THREE.Vector2()) },
        uNBarcos: { value: 0 },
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
    const meta = estado.modo === 'noodle' ? 1 : 0
    u.uModo.value = quieto ? meta : u.uModo.value + (meta - u.uModo.value) * Math.min(dt * 3, 1)
    if (Math.abs(u.uModo.value - meta) < 0.002) u.uModo.value = meta
    u.uCuenco.value = radioCuenco(size.width, size.height)
    const b = estado.barcos.slice(0, MAX_BARCOS)
    b.forEach((p, i) => u.uBarcos.value[i].set(p.x, p.y))
    u.uNBarcos.value = estado.modo === 'noodle' ? b.length : 0
    u.uVista.value.set(size.width, size.height)
    if (!quieto) u.uTiempo.value = 12 + s.clock.elapsedTime
    const r = estado.ranuraLogo?.getBoundingClientRect()
    if (r) {
      u.uCentro.value.set(r.left + r.width / 2, r.top + r.height / 2)
      u.uHalo.value = r.height * 0.95
    }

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

/* ---------- Luces: frías y lilas en etéreo, cálidas en la sopa ---------- */
function Luces() {
  const cielo = useRef<THREE.HemisphereLight>(null)
  const lado = useRef<THREE.DirectionalLight>(null)
  const colores = useMemo(() => ({
    etereo: { cielo: new THREE.Color('#fff6ff'), suelo: new THREE.Color('#6b2a6a'), lado: new THREE.Color('#c9a8ff') },
    noodle: { cielo: new THREE.Color('#fff3e0'), suelo: new THREE.Color('#8a4a14'), lado: new THREE.Color('#ffd29a') },
  }), [])
  useFrame((_, dt) => {
    const c = colores[estado.modo]
    const f = Math.min(dt * 3, 1)
    if (cielo.current) { cielo.current.color.lerp(c.cielo, f); cielo.current.groundColor.lerp(c.suelo, f) }
    if (lado.current) lado.current.color.lerp(c.lado, f)
  })
  return (<>
    <hemisphereLight ref={cielo} args={['#fff6ff', '#6b2a6a', 1.4]} />
    <directionalLight position={[-400, 600, 800]} intensity={1.6} color="#fff4fb" />
    <directionalLight ref={lado} position={[600, -300, 400]} intensity={1.1} color="#c9a8ff" />
    <pointLight position={[0, 0, 600]} intensity={0.6} distance={0} decay={0} color="#ffe9fb" />
  </>)
}

export default function Fondo({ alListo, modo }: { alListo: () => void; modo: Modo }) {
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
        <Luces />
        <Logo modo={modo} />
        <Composicion />
      </Canvas>
    </div>
  )
}
