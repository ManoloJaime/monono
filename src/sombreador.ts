// Pasada final con dos fondos, según el modo:
//  · Etéreo: cielo crepuscular con bruma, halo detrás del logo y motas de luz.
//  · Noodle: sopa de tomate en un tazón blanco sobre un mantel de cuadros, visto desde arriba,
//    con ondas alrededor de los proyectos que navegan y vapor. Las letras de pasta van aparte (SopaLetras.tsx).
//  · Neón: pared de ladrillo mojada de noche, lluvia, gotas en el vidrio y el resplandor
//    rosa del letrero.
// (El modo Rainy no usa este sombreador: su lluvia la dibuja raindrop-fx en Rainy.tsx.)
// Encima se mezcla la escena 3D (el logo). Coordenadas en px CSS, origen arriba a la izquierda.

export const MAX_BARCOS = 4

export const vertice = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

export const fragmento = /* glsl */ `
precision highp float;
uniform sampler2D uEscena;
uniform vec2 uVista;     // ventana en px CSS
uniform float uTiempo;
uniform vec2 uCentro;    // centro del logo en px CSS
uniform float uHalo;     // radio del halo (etéreo)
uniform float uCuenco;   // radio del plato (noodle)
uniform vec3 uPesos;     // cuánto se ve cada modo: etéreo, noodle, neón (en rainy, los tres en 0)
uniform sampler2D uBrillo; // neón con bloom: el puro resplandor (UnrealBloomPass)
uniform float uBloom;      // 0 = resplandor propio, 1 = bloom de three.js
uniform float uDestello;   // etéreo: brillo del logo al tocarlo o al entrar (0 a 1)
uniform float uEncendido;  // neón: qué tan prendido está el letrero (la luz rosa en la pared lo sigue)
uniform vec2 uBarcos[${MAX_BARCOS}];
uniform int uNBarcos;
varying vec2 vUv;

const float PI = 3.14159265;
const vec3 NOCHE   = vec3(0.110, 0.039, 0.133);
const vec3 CIRUELA = vec3(0.243, 0.071, 0.263);
const vec3 MORADO  = vec3(0.467, 0.149, 0.435);
const vec3 LILA    = vec3(0.835, 0.690, 0.890);
const vec3 PERLA   = vec3(0.980, 0.945, 1.000);

float azar(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ruido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(azar(i), azar(i + vec2(1, 0)), u.x), mix(azar(i + vec2(0, 1)), azar(i + vec2(1, 1)), u.x), u.y);
}
float bruma(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * ruido(p); p *= 2.03; a *= 0.5; }
  return v;
}
mat2 girar(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

/* ================= Etéreo ================= */
vec3 cielo(vec2 p) {
  float m = min(uVista.x, uVista.y);
  float t = uTiempo;
  vec3 c = mix(NOCHE, CIRUELA, smoothstep(0.0, 1.0, p.y / uVista.y));
  vec2 q = p / m * 1.6;
  float b = bruma(q + vec2(t * 0.025, -t * 0.015));
  float b2 = bruma(q * 0.6 - vec2(t * 0.012, t * 0.02) + 7.0);
  c = mix(c, MORADO, smoothstep(0.35, 0.85, b) * 0.55);
  c = mix(c, LILA, smoothstep(0.55, 0.95, b2) * 0.22);
  float d = length(p - uCentro) / uHalo;
  float respira = 0.9 + 0.1 * sin(t * 0.6);
  c += LILA * exp(-d * d * 1.4) * 0.55 * respira;
  c += PERLA * exp(-d * d * 6.0) * 0.18 * respira;
  return c;
}

float motas(vec2 p) {
  float m = min(uVista.x, uVista.y);
  float acc = 0.0;
  for (int capa = 0; capa < 3; capa++) {
    float fc = float(capa);
    float celda = m * (0.11 + 0.05 * fc);
    vec2 q = p + vec2(sin(uTiempo * 0.1 + fc) * 20.0, uTiempo * (10.0 + 6.0 * fc));
    vec2 id = floor(q / celda);
    vec2 f = fract(q / celda) - 0.5;
    float h = azar(id + fc * 13.0);
    if (h > 0.55) continue;
    vec2 o = vec2(azar(id + 3.1), azar(id + 5.7)) - 0.5;
    float r = (0.018 + 0.03 * azar(id + 9.2)) * (1.0 + fc * 0.4);
    float brillo = 0.5 + 0.5 * sin(uTiempo * (0.8 + h * 2.0) + h * 40.0);
    acc += smoothstep(r, 0.0, length(f - o * 0.6)) * (0.25 + 0.75 * brillo) * (0.55 - fc * 0.12);
  }
  return acc;
}

vec3 etereo(vec2 p) {
  return cielo(p) + PERLA * motas(p) * 0.7;
}

/* ================= Noodle ================= */
const vec3 MANTEL_R  = vec3(0.800, 0.160, 0.170);
const vec3 MANTEL_B  = vec3(0.975, 0.955, 0.935);
const vec3 CERAMICA  = vec3(0.965, 0.935, 0.905);
const vec3 CALDO     = vec3(0.970, 0.470, 0.200);
const vec3 CALDO_OSC = vec3(0.760, 0.250, 0.090);
const vec3 ACEITE    = vec3(1.000, 0.640, 0.300);
const vec3 CEBOLLIN  = vec3(0.330, 0.520, 0.180);

// Ondas que salen de cada proyecto y del logo
float ondas(vec2 p) {
  float t = uTiempo;
  float w = 0.0;
  for (int i = 0; i < ${MAX_BARCOS}; i++) {
    if (i >= uNBarcos) break;
    float d = length(p - uBarcos[i]);
    w += sin(d * 0.11 - t * 2.6 + float(i)) * exp(-d * 0.012) * smoothstep(28.0, 60.0, d);
  }
  float dl = length(p - uCentro);
  w += 0.6 * sin(dl * 0.07 - t * 1.6) * exp(-dl * 0.006) * smoothstep(uCuenco * 0.2, uCuenco * 0.35, dl);
  return w;
}

vec3 caldo(vec2 p, float d) {
  float R = uCuenco;
  float t = uTiempo;
  float w = ondas(p);
  // remolino lento: el caldo gira más cerca del centro
  vec2 q = girar(t * 0.05 * (1.15 - d / R)) * (p - uCentro);
  q += w * 2.5;
  vec3 c = mix(CALDO, CALDO_OSC, smoothstep(R * 0.25, R * 0.98, d));
  c *= 0.9 + 0.2 * bruma(q * 0.012 + 3.0);
  // textura de sopa de tomate: grumitos más claros y más oscuros, gotitas de aceite y pizcas de hierbas
  c *= 0.93 + 0.14 * ruido(q * 0.09);
  for (int capa = 0; capa < 2; capa++) {
    float fc = float(capa);
    float celda = R * (0.035 + 0.05 * fc);
    vec2 g = q / celda + fc * 7.3;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float h = azar(id + fc * 3.1);
    vec2 o = (vec2(azar(id + 1.7), azar(id + 4.2)) - 0.5) * 0.5;
    float dd = length(f - o);
    if (fc < 0.5) {
      // pimienta y hierbas: puntitos
      if (h < 0.18) c = mix(c, h < 0.07 ? CEBOLLIN : vec3(0.25, 0.08, 0.04), smoothstep(0.16, 0.08, dd) * 0.75);
      else if (h > 0.8) c += vec3(0.08, 0.04, 0.0) * smoothstep(0.3, 0.0, dd);
    } else if (h < 0.12) {
      // gotitas de aceite: círculos brillantes
      float r = 0.1 + 0.18 * azar(id + 8.8);
      float dentro = smoothstep(r, r - 0.05, dd);
      float borde = smoothstep(0.05, 0.0, abs(dd - r + 0.02));
      c = mix(c, mix(c, ACEITE, 0.3), dentro);
      c += vec3(1.0, 0.85, 0.6) * borde * 0.18;
    }
  }
  // ondas: luz y sombra en la superficie
  c *= 1.0 + w * 0.09;
  // reflejo de la lámpara
  vec2 lr = (p - (uCentro + vec2(-0.38, -0.42) * R)) / (R * vec2(0.34, 0.2));
  c += vec3(1.0, 0.95, 0.85) * exp(-dot(lr, lr) * 2.0) * (0.22 + 0.06 * w);
  // sombra del borde del plato sobre el caldo
  c *= mix(1.0, 0.55, smoothstep(R * 0.8, R * 0.97, d) * (0.5 + 0.5 * dot(normalize(p - uCentro), vec2(-0.6, -0.8))));
  return c;
}

vec3 sopa(vec2 p) {
  float R = uCuenco;
  float d = length(p - uCentro);
  vec2 n = (p - uCentro) / max(d, 1.0);
  vec2 luz = normalize(vec2(-0.6, -0.8));

  // mantel de cuadros rojos y blancos (vichy): franjas verticales y horizontales que se cruzan
  float celdaM = max(34.0, min(uVista.x, uVista.y) * 0.075);
  vec2 cm = fract(p / celdaM);
  float fx = smoothstep(0.47, 0.53, cm.x) * smoothstep(1.0, 0.97, cm.x) + smoothstep(0.03, 0.0, cm.x);
  float fy = smoothstep(0.47, 0.53, cm.y) * smoothstep(1.0, 0.97, cm.y) + smoothstep(0.03, 0.0, cm.y);
  fx = clamp(fx, 0.0, 1.0); fy = clamp(fy, 0.0, 1.0);
  vec3 c = MANTEL_B;
  c = mix(c, mix(MANTEL_B, MANTEL_R, 0.55), max(fx, fy));
  c = mix(c, MANTEL_R, fx * fy);
  // trama de la tela y arrugas suaves
  float trama = azar(floor(p * 0.9)) * 0.5 + 0.5 * sin(p.x * 1.9) * sin(p.y * 1.9);
  c *= 0.94 + 0.06 * trama;
  c *= 0.9 + 0.12 * bruma(p * 0.0025 + 5.0);
  // sombra del plato sobre la mesa
  float ds = length(p - uCentro - vec2(R * 0.05, R * 0.08));
  c *= 1.0 - 0.45 * smoothstep(R * 1.55, R * 1.2, ds);
  // platito blanco debajo del tazón
  float platoR = R * 1.38;
  if (d < platoR) {
    float tp = clamp((d - R * 1.1) / (platoR - R * 1.1), 0.0, 1.0);
    vec3 plato = CERAMICA * (0.95 + 0.06 * sin(tp * PI)) + vec3(0.05) * cos(tp * PI) * dot(n, luz);
    plato *= 1.0 - 0.18 * smoothstep(R * 1.2, R * 1.11, ds); // sombra del tazón sobre el plato
    plato += vec3(1.0) * pow(max(dot(n, luz) * sin(tp * PI), 0.0), 8.0) * 0.35;
    c = mix(plato, c, smoothstep(platoR - 1.5, platoR + 0.5, d));
  }

  float borde = R * 1.12;
  if (d < borde) {
    // borde de cerámica: un toro visto desde arriba
    float t = clamp((d - R) / (borde - R), 0.0, 1.0);
    float alto = sin(t * PI);
    float pend = cos(t * PI); // + hacia adentro, - hacia afuera
    vec3 cer = CERAMICA * (0.93 + 0.08 * alto) + vec3(0.07) * pend * dot(n, luz);
    // brillo del esmalte
    cer += vec3(1.0) * pow(max(dot(n, luz) * alto, 0.0), 6.0) * 0.5;
    c = mix(cer, c, smoothstep(borde - 1.5, borde + 0.5, d));
  }
  if (d < R) {
    // pared interior y caldo
    vec3 pared = CERAMICA * (0.8 + 0.2 * smoothstep(R * 0.93, R, d)) * (0.9 + 0.1 * dot(-n, luz));
    vec3 cal = caldo(p, d);
    c = mix(cal, pared, smoothstep(R * 0.955, R * 0.975, d));
  }
  // vapor que sube
  float m = min(uVista.x, uVista.y);
  vec2 vq = p / m;
  float vapor = bruma(vec2(vq.x * 2.2 + sin(vq.y * 3.0 + uTiempo * 0.3) * 0.25, vq.y * 1.4 + uTiempo * 0.18));
  float zona = smoothstep(R * 1.4, R * 0.2, length((p - uCentro) * vec2(1.0, 0.7)));
  c += vec3(1.0, 0.97, 0.95) * smoothstep(0.52, 0.85, vapor) * 0.22 * zona;
  return c;
}

/* ================= Neón ================= */
const vec3 NEON     = vec3(1.000, 0.250, 0.800);
const vec3 LADRILLO = vec3(0.105, 0.120, 0.165);

vec3 pared(vec2 p) {
  float t = uTiempo;
  // ladrillos
  vec2 tam = vec2(70.0, 28.0);
  vec2 q = p / tam;
  q.x += mod(floor(q.y), 2.0) * 0.5;
  vec2 id = floor(q);
  vec2 f = fract(q);
  float junta = smoothstep(0.0, 0.06, f.x) * smoothstep(1.0, 0.94, f.x) * smoothstep(0.0, 0.12, f.y) * smoothstep(1.0, 0.88, f.y);
  vec3 c = LADRILLO * (0.75 + 0.5 * azar(id)) * (0.85 + 0.3 * ruido(p * 0.08));
  c = mix(LADRILLO * 0.45, c, junta);
  // mojado: franjas verticales que brillan
  float moja = bruma(vec2(p.x * 0.02, p.y * 0.004 - t * 0.05));
  float brilloMojado = smoothstep(0.55, 0.8, moja);
  // luz rosa del letrero y luz fría de una lámpara arriba a la derecha
  float d = length((p - uCentro) / vec2(uHalo * 1.25, uHalo * 1.05));
  vec3 luz = NEON * exp(-d * d * 1.3) * 0.75 * (0.15 + 0.85 * uEncendido);
  vec2 lp = (p - vec2(uVista.x * 0.92, -40.0)) / (uVista.y * 0.75);
  luz += vec3(0.35, 0.55, 0.85) * exp(-dot(lp, lp) * 2.5) * 0.45;
  c += luz * (0.35 + 0.65 * junta) * (1.0 + brilloMojado * 1.4);
  // niebla fría hacia abajo
  c = mix(c, vec3(0.06, 0.09, 0.14), smoothstep(0.4, 1.0, p.y / uVista.y) * 0.5);
  return c;
}

// Lluvia: rayas finas e inclinadas en tres capas
float lluvia(vec2 p) {
  float acc = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 q = p;
    q.x += q.y * 0.18;
    float ancho = 9.0 + fi * 7.0;
    float largo = 60.0 + fi * 50.0;
    float vel = 900.0 + fi * 500.0;
    vec2 id = vec2(floor(q.x / ancho), 0.0);
    float h = azar(id + fi * 17.0);
    float y = q.y + uTiempo * vel * (0.8 + 0.4 * h) + h * 1000.0;
    float tramo = fract(y / (largo * 6.0));
    float raya = smoothstep(0.16, 0.0, tramo) * smoothstep(0.0, 0.01, tramo);
    float x = abs(fract(q.x / ancho) - 0.5 - (h - 0.5) * 0.6) * ancho;
    acc += raya * smoothstep(0.9, 0.0, x) * (0.18 + fi * 0.08) * step(0.35, h);
  }
  return acc;
}

// Gotas en el vidrio: devuelven cuánto desviar la vista y un brillo
vec3 gotas(vec2 p) {
  vec2 desvio = vec2(0.0);
  float brillo = 0.0;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float celda = 90.0 + fi * 60.0;
    vec2 q = p / celda + fi * 3.7;
    vec2 id = floor(q);
    float h = azar(id + 7.0 * fi);
    if (h > 0.32) continue;
    // la gota resbala despacio
    float baja = fract(uTiempo * (0.03 + 0.05 * azar(id + 2.0)) + h);
    vec2 c = vec2(0.3 + 0.4 * azar(id + 5.0), mix(0.15, 0.85, smoothstep(0.0, 1.0, baja)));
    vec2 f = fract(q) - c;
    f.y *= 1.0 + 0.6 * step(0.0, f.y);
    float r = 0.07 + 0.09 * azar(id + 9.0);
    float d = length(f);
    float dentro = smoothstep(r, r * 0.8, d);
    desvio += -f * celda * 1.6 * dentro;
    brillo += smoothstep(r * 0.5, 0.0, length(f + vec2(r * 0.35, r * 0.4))) * dentro * 0.6;
    brillo += smoothstep(0.012, 0.0, abs(d - r * 0.9)) * 0.12;
  }
  return vec3(desvio, brillo);
}

vec3 neon(vec2 p, out vec2 desvio) {
  vec3 g = gotas(p);
  desvio = g.xy;
  vec3 c = pared(p + g.xy);
  c += vec3(0.75, 0.85, 1.0) * lluvia(p);
  c += vec3(0.9, 0.95, 1.0) * g.z;
  return c;
}

// Resplandor del neón: suma de la escena alrededor de cada punto
vec3 resplandor(vec2 uv) {
  // la escena tiene mipmaps: leerla con sesgo da versiones cada vez más borrosas
  vec3 acc = vec3(0.0);
  vec4 e;
  e = texture2D(uEscena, uv, 1.5); acc += max(e.rgb - 0.10 * e.a, 0.0) * 0.5;
  e = texture2D(uEscena, uv, 3.0); acc += max(e.rgb - 0.08 * e.a, 0.0) * 0.9;
  e = texture2D(uEscena, uv, 4.5); acc += max(e.rgb - 0.06 * e.a, 0.0) * 1.3;
  e = texture2D(uEscena, uv, 6.0); acc += max(e.rgb - 0.05 * e.a, 0.0) * 0.7;
  return acc * 1.0;
}

// Como resplandor(), pero suavizado: en los niveles más borrosos toma varias muestras
// alrededor, para que no se noten los cuadros del mipmap (en neón los tapa la placa).
vec3 tomaSuave(vec2 uv, float nivel, float umbral) {
  vec2 paso = exp2(nivel) / uVista;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 1.0472 + nivel;
    vec4 e = texture2D(uEscena, uv + vec2(cos(a), sin(a)) * paso * 0.8, nivel);
    acc += max(e.rgb - umbral * e.a, 0.0);
  }
  vec4 e = texture2D(uEscena, uv, nivel);
  acc += max(e.rgb - umbral * e.a, 0.0) * 2.0;
  return acc / 8.0;
}
vec3 resplandorSuave(vec2 uv) {
  vec3 acc = vec3(0.0);
  vec4 e = texture2D(uEscena, uv, 1.5); acc += max(e.rgb - 0.10 * e.a, 0.0) * 0.5;
  acc += tomaSuave(uv, 3.0, 0.08) * 0.9;
  acc += tomaSuave(uv, 4.5, 0.06) * 1.3;
  acc += tomaSuave(uv, 6.0, 0.05) * 0.7;
  return acc;
}

void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uVista;
  vec3 c = vec3(0.0);
  vec2 desvio = vec2(0.0);
  if (uPesos.x > 0.001) c += etereo(p) * uPesos.x;
  if (uPesos.y > 0.001) c += sopa(p) * uPesos.y;
  if (uPesos.z > 0.001) { vec2 d; c += neon(p, d) * uPesos.z; desvio += d * uPesos.z; }

  // sombra del logo sobre el caldo (solo en noodle): la escena desplazada hacia abajo a la derecha
  if (uPesos.y > 0.001) {
    float sombra = 0.0;
    vec2 off = vec2(-9.0, 15.0) / uVista;
    vec2 px = 1.0 / uVista;
    sombra += texture2D(uEscena, vUv + off).a;
    sombra += texture2D(uEscena, vUv + off + vec2( 4.0,  0.0) * px).a;
    sombra += texture2D(uEscena, vUv + off + vec2(-4.0,  0.0) * px).a;
    sombra += texture2D(uEscena, vUv + off + vec2( 0.0,  4.0) * px).a;
    sombra += texture2D(uEscena, vUv + off + vec2( 0.0, -4.0) * px).a;
    sombra /= 5.0;
    c *= 1.0 - sombra * 0.45 * uPesos.y;
  }

  // en neón, las gotas del vidrio también desvían el letrero
  vec2 uvE = vUv + vec2(desvio.x, -desvio.y) / uVista;
  vec4 e = texture2D(uEscena, uvE);
  vec3 esc = e.a > 0.001 ? pow(max(e.rgb / e.a, 0.0), vec3(1.0 / 2.2)) : vec3(0.0);
  c = mix(c, esc, e.a);
  if (uPesos.z > 0.001) {
    vec3 propio = uBloom < 0.999 ? pow(resplandor(uvE), vec3(1.0 / 2.2)) * 1.4 : vec3(0.0);
    vec3 bloom = uBloom > 0.001 ? texture2D(uBrillo, uvE).rgb * 1.25 : vec3(0.0);
    c += mix(propio, bloom, uBloom) * uPesos.z;
  }
  // el mismo resplandor, en etéreo, como destello
  if (uDestello > 0.001) c += pow(resplandorSuave(uvE), vec3(1.0 / 2.2)) * 1.4 * uDestello * uPesos.x;

  vec2 v = vUv - 0.5;
  c *= 1.0 - dot(v, v) * 0.55;
  gl_FragColor = vec4(c, 1.0);
}
`
