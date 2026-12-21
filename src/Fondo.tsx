import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { estado, sinMovimiento, radioCuenco, type Modo } from './estado'
import { LETRAS_D, LETRAS_W, LETRAS_H } from './letras'
import { FIDEOS, RADIO_FIDEO } from './fideos'
import { vertice, fragmento, MAX_BARCOS } from './sombreador'
import { dibujoLogo, MARGEN, trazo, rastro, Huella, reloj16, DURACION_VAHO, DURACION_RASTRO, GROSOR_LOGO, PUNTOS_LOGO, elegirGoteo } from './vaho'
import { agua, prepararAgua, avanzarAgua, escurrir } from './lluvia'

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
function useLetrasFideo(grosor = 1) {
  return useMemo(() => {
    const radio = RADIO_FIDEO * grosor
    return FIDEOS.map((linea, i) => {
      const pts = linea.map(([x, y]) => new THREE.Vector3(x - LETRAS_W / 2, y - LETRAS_H / 2, 0))
      const centro = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(pts.length)
      pts.forEach(p => p.sub(centro))
      const curva = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
      const largo = curva.getLength()
      const tubo = new THREE.TubeGeometry(curva, Math.max(24, Math.round(largo / 2.5)), radio, 20, false)
      const punta = (p: THREE.Vector3) => {
        const s = new THREE.SphereGeometry(radio, 20, 14)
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
  }, [grosor])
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
  const tubosNeon = useLetrasFideo(0.42)
  const letras = modo === 'noodle' ? fideos : modo === 'neon' ? tubosNeon : planas
  const letrero = useRef<THREE.Group>(null)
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
  // Neón: un material por tubo, para que cada uno parpadee por su cuenta
  const neones = useMemo(() => FIDEOS.map(() => new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffe3f8'), roughness: 0.3, metalness: 0,
    emissive: new THREE.Color('#ff2fc8'), emissiveIntensity: 2.4,
  })), [])
  // Letrero viejo: placa de metal y dos varillas que lo cuelgan del edificio
  const placa = useMemo(() => {
    const w = LETRAS_W + 76, hh = LETRAS_H + 76, r = 24
    const s = new THREE.Shape()
    s.moveTo(-w / 2 + r, -hh / 2)
    s.lineTo(w / 2 - r, -hh / 2); s.quadraticCurveTo(w / 2, -hh / 2, w / 2, -hh / 2 + r)
    s.lineTo(w / 2, hh / 2 - r); s.quadraticCurveTo(w / 2, hh / 2, w / 2 - r, hh / 2)
    s.lineTo(-w / 2 + r, hh / 2); s.quadraticCurveTo(-w / 2, hh / 2, -w / 2, hh / 2 - r)
    s.lineTo(-w / 2, -hh / 2 + r); s.quadraticCurveTo(-w / 2, -hh / 2, -w / 2 + r, -hh / 2)
    const geo = new THREE.ExtrudeGeometry(s, { depth: 12, bevelEnabled: true, bevelThickness: 2, bevelSize: 2, bevelSegments: 2 })
    geo.translate(0, 0, -40)
    return { geo, w, hh }
  }, [])
  const metal = useMemo(() => new THREE.MeshStandardMaterial({ color: '#171c27', metalness: 0.7, roughness: 0.5 }), [])
  const varilla = useMemo(() => new THREE.CylinderGeometry(2.2, 2.2, 1600, 8), [])
  const meneo = useRef(0)

  useFrame((s, dt) => {
    const g = grupo.current
    const ranura = estado.ranuraLogo
    if (!g) return
    if (!ranura) { g.visible = false; return }
    const r = ranura.getBoundingClientRect()
    g.visible = estado.modo !== 'rainy' && estado.modo !== 'rainy2' && r.bottom > -200 && r.top < size.height + 200
    if (!g.visible) return
    dt = Math.min(dt, 1 / 20)

    // Coloca el logo justo detrás del hueco del DOM (1 unidad = 1 px CSS en z = 0)
    const esNeon = estado.modo === 'neon'
    const flota = quieto || esNeon ? 0 : Math.sin(s.clock.elapsedTime * 0.8) * r.height * 0.025
    g.position.set(r.left + r.width / 2 - size.width / 2, size.height / 2 - (r.top + r.height / 2) + flota, 0)
    const esc = r.height / LETRAS_H
    g.scale.set(esc, -esc, esc) // el SVG tiene la Y hacia abajo

    // Inclinación hacia el cursor o según el giroscopio
    const t = s.clock.elapsedTime
    const flotaX = quieto ? 0 : Math.sin(t * 0.7) * 0.05
    const flotaY = quieto ? 0 : Math.cos(t * 0.5) * 0.08
    const k = estado.modo === 'noodle' ? 0.45 : esNeon ? 0.3 : 1
    const objX = (estado.inclY * 0.32 + flotaX) * k
    const objY = (estado.inclX * 0.55 + flotaY) * k
    const f = 1 - Math.pow(0.0015, dt)
    g.rotation.x += (objX - g.rotation.x) * f
    g.rotation.y += (objY - g.rotation.y) * f
    // el letrero se mece un poco con el viento
    g.rotation.z = esNeon && !quieto ? Math.sin(t * 0.55) * 0.012 + Math.sin(t * 1.7) * 0.004 : 0
    if (letrero.current) letrero.current.visible = esNeon
    if (esNeon) {
      // parpadeo: un tubo "fallando" a menudo, los demás muy de vez en cuando
      let suma = 0
      neones.forEach((m, i) => {
        let on = 1
        if (!quieto) {
          const fallando = i === 3
          const ciclo = (t * (fallando ? 1.3 : 0.23) + i * 0.37) % 1
          const ventana = fallando ? 0.25 : 0.03
          if (ciclo < ventana) on = Math.random() < 0.5 ? 0.15 : 1
        }
        // al tocar el letrero: se apaga, chisporrotea y vuelve a encender
        const desde = performance.now() / 1000 - estado.parpadeo - (i === 3 ? 0.07 : 0)
        const nivel = parpadeoNeon(desde, quieto)
        if (nivel >= 0) on = nivel
        m.emissiveIntensity = 2.4 * on
        // apagado, el tubo es vidrio grisáceo; prendido, casi blanco rosado
        m.color.lerpColors(TUBO_APAGADO, TUBO_PRENDIDO, Math.min(on * 1.4, 1))
        suma += on
      })
      estado.encendido = suma / neones.length
    }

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
        <mesh key={modo + i} ref={el => { piezas.current[i] = el }} geometry={l.geo}
          material={modo === 'neon' ? neones[i % neones.length] : material} />
      ))}
      <group ref={letrero} visible={false}>
        <mesh geometry={placa.geo} material={metal} />
        {[-1, 1].map(lado => (
          <mesh key={lado} geometry={varilla} material={metal}
            position={[lado * (placa.w / 2 - 34), -placa.hh / 2 - 800, -34]} />
        ))}
      </group>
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
  // con mipmaps, para el resplandor del neón
  const objetivo = useMemo(() => new THREE.WebGLRenderTarget(1, 1, {
    samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  }), [])

  // Bloom de three.js (solo para comparar en neón): toma el letrero solo,
  // sin el fondo, y deja el puro resplandor en renderTargetsHorizontal[0].
  // Se apaga su mezcla final para que no ensucie el render del letrero.
  const bloom = useMemo(() => {
    const b = new UnrealBloomPass(new THREE.Vector2(256, 256), 1.6, 0.5, 0.5)
    b.blendMaterial.colorWrite = false
    return b
  }, [])
  useEffect(() => () => bloom.dispose(), [bloom])

  const texDedos = useMemo(() => new THREE.CanvasTexture(dibujoLogo()), [])
  // La foto de la calle se carga la primera vez que se entra a rainy
  const imagenes = useRef<{ foto: THREE.Texture } | null>(null)
  const vacia = useMemo(() => { const t = new THREE.DataTexture(new Uint8Array([40, 44, 52, 255]), 1, 1); t.needsUpdate = true; return t }, [])
  // Huellas en el vaho (la hora de cada trazo va en los colores): sin suavizado ni mipmaps,
  // o se mezclan las horas. Se crea otra textura cuando cambia el tamaño de la ventana.
  const texHuella = (hu: Huella) => {
    hu.preparar(innerWidth, innerHeight)
    const t = new THREE.DataTexture(hu.datos, hu.ancho, hu.alto, THREE.RGBAFormat)
    // los caminos de las gotas van a baja resolución: con suavizado se ven mejor (solo sus orillas mezclan horas)
    const suave = hu === rastro
    t.minFilter = suave ? THREE.LinearFilter : THREE.NearestFilter
    t.magFilter = suave ? THREE.LinearFilter : THREE.NearestFilter
    t.generateMipmaps = false
    t.needsUpdate = true
    return { tex: t, version: hu.version }
  }
  const huellas = useRef<{ trazo: { tex: THREE.DataTexture; version: number }; rastro: { tex: THREE.DataTexture; version: number } } | null>(null)
  if (!huellas.current) huellas.current = { trazo: texHuella(trazo), rastro: texHuella(rastro) }
  // El agua de la simulación, en un canvas que se sube cada cuadro mientras se ve rainy
  const texAgua = useRef<{ tex: THREE.CanvasTexture; w: number; h: number } | null>(null)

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
        uPesos: { value: new THREE.Vector4(1, 0, 0, 0) },
        uBrillo: { value: null },
        uBloom: { value: 0 },
        uEncendido: { value: 1 },
        uDedos: { value: null },
        uDedosRect: { value: new THREE.Vector4(0, 0, 1, 1) },
        uTrazo: { value: null },
        uReloj: { value: 0 },
        uDuracionVaho: { value: DURACION_VAHO },
        uTrazado: { value: 1 },
        uAliento: { value: new THREE.Vector4(0, 0, 1, 0) },
        uFoto: { value: null },
        uFotoAspecto: { value: 734 / 913 },
        uAgua: { value: null },
        uRastro: { value: null },
        uDuracionRastro: { value: DURACION_RASTRO },
        uGrosor: { value: 14 },
        uOrbes: { value: Array.from({ length: MAX_BARCOS }, () => new THREE.Vector3()) },
        uNOrbes: { value: 0 },
        uBarcos: { value: Array.from({ length: MAX_BARCOS }, () => new THREE.Vector2()) },
        uNBarcos: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    })
    material.uniforms.uDedos.value = texDedos
    material.uniforms.uFoto.value = vacia
    material.uniforms.uTrazo.value = huellas.current!.trazo.tex
    material.uniforms.uRastro.value = huellas.current!.rastro.tex
    material.uniforms.uAgua.value = vacia
    const escenaFinal = new THREE.Scene()
    escenaFinal.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material))
    return { escenaFinal, camaraFinal: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), material }
  }, [texDedos, vacia])

  useEffect(() => {
    const pr = gl.getPixelRatio()
    objetivo.setSize(Math.round(size.width * pr), Math.round(size.height * pr))
    bloom.setSize(Math.round(size.width * pr), Math.round(size.height * pr))
  }, [gl, size, objetivo])

  useEffect(() => () => { objetivo.dispose(); material.dispose() }, [objetivo, material])

  useFrame((s, dt) => {
    const u = material.uniforms
    const m = estado.modo
    const meta = new THREE.Vector4(m === 'etereo' ? 1 : 0, m === 'noodle' ? 1 : 0, m === 'neon' ? 1 : 0, m === 'rainy' ? 1 : 0)
    const pesos = u.uPesos.value as THREE.Vector4
    if (quieto) pesos.copy(meta)
    else pesos.lerp(meta, Math.min(dt * 3, 1))
    if (pesos.clone().sub(meta).length() < 0.003) pesos.copy(meta)

    // Rainy: el logo escrito en el vaho, el aliento, lo que limpia el visitante y el goteo
    if (pesos.w > 0.001) {
      if (!imagenes.current) {
        const carga = new THREE.TextureLoader()
        const foto = carga.load('/img/lluvia-ciudad.webp', t => { u.uFotoAspecto.value = t.image.width / t.image.height; u.uFoto.value = t })
        imagenes.current = { foto }
      }
      const ahora = performance.now() / 1000
      const rl = estado.ranuraLogo?.getBoundingClientRect()
      let puntosLogo: [number, number][] = []
      if (rl) {
        const k = rl.height / LETRAS_H
        u.uDedosRect.value.set(rl.left - MARGEN.lado * k, rl.top - MARGEN.arriba * k,
          rl.width + MARGEN.lado * 2 * k, rl.height + (MARGEN.arriba + MARGEN.abajo) * k)
        u.uGrosor.value = GROSOR_LOGO * k
        puntosLogo = PUNTOS_LOGO.map(([x, y]) => [rl.left + x * k, rl.top + y * k] as [number, number])

        // Aliento: la nube crece, borra el logo, se disipa y el logo se vuelve a escribir
        const A = estado.aliento
        const tb = ahora - A.t0
        if (tb >= 0 && tb < 3.2) {
          const radio = rl.height * 0.95 * (0.35 + 0.65 * THREE.MathUtils.smoothstep(tb, 0, 0.6))
          const fuerza = THREE.MathUtils.smoothstep(tb, 0, 0.3) * (1 - THREE.MathUtils.smoothstep(tb, 1.2, 3.0))
          u.uAliento.value.set(A.x, A.y, radio, fuerza)
          if (tb > 0.4 && estado.trazadoInicio < A.t0) estado.trazadoInicio = A.t0 + 1.1
        } else u.uAliento.value.w = 0
      }
      // El logo se escribe trazo a trazo
      const tt = Math.min(1, Math.max(0, (ahora - estado.trazadoInicio) / 2.8))
      u.uTrazado.value = estado.trazadoInicio < 0 ? 1 : Math.min(1, tt * tt * (3 - 2 * tt) * 1.02)

      // La simulación de gotas: avanza, y de vez en cuando escurre una gota desde un trazo
      const lienzoAgua = prepararAgua(size.width, size.height)
      agua.alLimpiar = (x0, y0, x1, y1, ancho) => rastro.linea(x0, y0, x1, y1, ancho)
      if (!quieto) {
        const punto = elegirGoteo(ahora, puntosLogo, u.uTrazado.value >= 1 && u.uAliento.value.w < 0.05)
        if (punto) escurrir(punto[0], punto[1], u.uGrosor.value)
      }
      avanzarAgua(dt, quieto)
      if (!texAgua.current || texAgua.current.w !== lienzoAgua.width || texAgua.current.h !== lienzoAgua.height) {
        texAgua.current?.tex.dispose()
        const t = new THREE.CanvasTexture(lienzoAgua)
        t.generateMipmaps = false
        t.minFilter = THREE.LinearFilter
        texAgua.current = { tex: t, w: lienzoAgua.width, h: lienzoAgua.height }
        u.uAgua.value = t
      }
      texAgua.current.tex.needsUpdate = true

      // Círculos limpios detrás de los proyectos (se calculan en el sombreador: no hay que subir texturas)
      const orbes = m === 'rainy' ? estado.barcos.slice(0, MAX_BARCOS) : []
      orbes.forEach((b, i) => u.uOrbes.value[i].set(b.x, b.y, size.width < 640 ? 44 : 58))
      u.uNOrbes.value = orbes.length

      // Huellas en el vaho: solo se suben cuando cambian
      u.uReloj.value = reloj16()
      const hs = huellas.current!
      for (const [hu, ref, nombre] of [[trazo, hs.trazo, 'uTrazo'], [rastro, hs.rastro, 'uRastro']] as const) {
        hu.preparar(size.width, size.height)
        hu.limpiarViejo(performance.now())
        if (ref.version !== hu.version) {
          ref.tex.dispose()
          const nueva = texHuella(hu)
          ref.tex = nueva.tex; ref.version = nueva.version
          u[nombre].value = ref.tex
        }
        if (hu.cambio) { ref.tex.needsUpdate = true; hu.cambio = false }
      }
    }
    u.uCuenco.value = radioCuenco(size.width, size.height)
    const b = estado.barcos.slice(0, MAX_BARCOS)
    b.forEach((p, i) => u.uBarcos.value[i].set(p.x, p.y))
    u.uNBarcos.value = estado.modo === 'noodle' ? b.length : 0 // las ondas solo existen en la sopa
    u.uNBarcos.value = Math.min(u.uNBarcos.value, b.length)
    u.uVista.value.set(size.width, size.height)
    if (!quieto) u.uTiempo.value = 12 + s.clock.elapsedTime
    const r = estado.ranuraLogo?.getBoundingClientRect()
    if (r) {
      u.uCentro.value.set(r.left + r.width / 2, r.top + r.height / 2)
      u.uHalo.value = r.height * 0.95
    }

    u.uEncendido.value = estado.encendido
    gl.setRenderTarget(objetivo)
    gl.setClearColor(0x000000, 0)
    gl.clear()
    gl.render(scene, camera)
    // Bloom: sigue al interruptor con una transición suave
    const metaBloom = estado.bloom ? 1 : 0
    u.uBloom.value = quieto ? metaBloom : u.uBloom.value + (metaBloom - u.uBloom.value) * Math.min(dt * 4, 1)
    if (Math.abs(u.uBloom.value - metaBloom) < 0.003) u.uBloom.value = metaBloom
    if (u.uPesos.value.z > 0.001 && u.uBloom.value > 0.001) {
      bloom.render(gl, objetivo, objetivo, dt, false)
      u.uBrillo.value = bloom.renderTargetsHorizontal[0].texture
    }
    gl.setRenderTarget(null)
    u.uEscena.value = objetivo.texture
    gl.render(escenaFinal, camaraFinal)
  }, 1)

  return null
}

const TUBO_APAGADO = new THREE.Color('#4a3e4a')
const TUBO_PRENDIDO = new THREE.Color('#ffe3f8')

/* Secuencia del parpadeo al tocar el neón: [hasta qué segundo, brillo].
   Como un letrero viejo con mal contacto que tarda en volver a prender. */
const PARPADEO: [number, number][] = [
  [0.07, 0.05], [0.12, 1], [0.30, 0.04], [0.34, 0.7], [0.38, 0.05], [0.62, 0.03],
  [0.66, 1], [0.70, 0.1], [0.74, 0.9], [0.86, 0.06], [0.92, 0.55], [1.02, 1],
  [1.06, 0.3], [1.25, 1],
]
/** Brillo del neón en el segundo t del parpadeo, o -1 si ya terminó */
function parpadeoNeon(t: number, quieto: boolean) {
  if (t < 0 || t > PARPADEO[PARPADEO.length - 1][0]) return -1
  if (quieto) return t < 0.4 ? 0.35 : -1 // sin movimiento: solo baja la luz un momento
  for (const [fin, nivel] of PARPADEO) if (t < fin) return nivel
  return -1
}

/* ---------- Luces: frías y lilas en etéreo, cálidas en la sopa ---------- */
function Luces() {
  const cielo = useRef<THREE.HemisphereLight>(null)
  const lado = useRef<THREE.DirectionalLight>(null)
  const colores = useMemo(() => ({
    etereo: { cielo: new THREE.Color('#fff6ff'), suelo: new THREE.Color('#6b2a6a'), lado: new THREE.Color('#c9a8ff') },
    noodle: { cielo: new THREE.Color('#fff3e0'), suelo: new THREE.Color('#8a4a14'), lado: new THREE.Color('#ffd29a') },
    neon: { cielo: new THREE.Color('#5d7396'), suelo: new THREE.Color('#0a0d15'), lado: new THREE.Color('#58c8ff') },
    rainy: { cielo: new THREE.Color('#c9d2e0'), suelo: new THREE.Color('#2a2e38'), lado: new THREE.Color('#ffffff') },
    rainy2: { cielo: new THREE.Color('#c9d2e0'), suelo: new THREE.Color('#2a2e38'), lado: new THREE.Color('#ffffff') },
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
        dpr={[1, 1.5]}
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
