// Pasada final con dos fondos, según el modo:
//  · Etéreo: cielo crepuscular con bruma, halo detrás del logo y motas de luz.
//  · Noodle: un plato de sopa visto desde arriba, con caldo, gotas de aceite, cebollín,
//    ondas alrededor de los proyectos que navegan y vapor.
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
uniform float uModo;     // 0 etéreo … 1 noodle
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
const vec3 MESA      = vec3(0.150, 0.055, 0.125);
const vec3 CERAMICA  = vec3(0.965, 0.935, 0.905);
const vec3 CALDO     = vec3(0.900, 0.580, 0.230);
const vec3 CALDO_OSC = vec3(0.560, 0.270, 0.080);
const vec3 ACEITE    = vec3(1.000, 0.820, 0.420);
const vec3 CEBOLLIN  = vec3(0.470, 0.720, 0.250);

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
  // gotas de aceite (anillos dorados) y cebollín
  for (int capa = 0; capa < 2; capa++) {
    float fc = float(capa);
    float celda = R * (0.11 + 0.06 * fc);
    vec2 g = q / celda + fc * 7.3;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float h = azar(id + fc * 3.1);
    vec2 o = (vec2(azar(id + 1.7), azar(id + 4.2)) - 0.5) * 0.5;
    float r = (0.12 + 0.22 * azar(id + 8.8)) * (1.0 - fc * 0.3);
    float dd = length(f - o);
    if (h < (fc < 0.5 ? 0.16 : 0.1)) {
      float dentro = smoothstep(r, r - 0.04, dd);
      float borde = smoothstep(0.05, 0.0, abs(dd - r + 0.02));
      c = mix(c, mix(c, ACEITE, 0.25), dentro);
      c += ACEITE * borde * 0.22;
    } else if (h > 0.96 && fc < 0.5) {
      float anillo = smoothstep(0.045, 0.0, abs(dd - 0.17));
      float centro = smoothstep(0.13, 0.08, dd);
      c = mix(c, CEBOLLIN * 0.75, centro * 0.6);
      c = mix(c, CEBOLLIN, anillo);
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

  // mesa de madera ciruela
  float veta = bruma(vec2(p.x * 0.003, p.y * 0.05)) * 0.6 + bruma(vec2(p.x * 0.01, p.y * 0.12)) * 0.4;
  vec3 c = MESA * (0.8 + 0.45 * veta);
  // sombra del plato sobre la mesa
  float ds = length(p - uCentro - vec2(R * 0.05, R * 0.08));
  c *= 1.0 - 0.55 * smoothstep(R * 1.35, R * 1.05, ds);

  float borde = R * 1.12;
  if (d < borde) {
    // borde de cerámica: un toro visto desde arriba
    float t = clamp((d - R) / (borde - R), 0.0, 1.0);
    float alto = sin(t * PI);
    float pend = cos(t * PI); // + hacia adentro, - hacia afuera
    vec3 cer = CERAMICA * (0.82 + 0.18 * alto) + vec3(0.12) * pend * dot(n, luz);
    // franja morada con puntos, como un tazón de ramen
    float franja = smoothstep(0.52, 0.56, t) * smoothstep(0.86, 0.82, t);
    float ang = atan(n.y, n.x);
    float punto = smoothstep(0.32, 0.22, length(vec2(fract(ang / (2.0 * PI) * 40.0) - 0.5, (t - 0.69) / 0.09)));
    cer = mix(cer, MORADO * (0.85 + 0.25 * alto), franja);
    cer = mix(cer, LILA, punto * franja);
    // brillo del esmalte
    cer += vec3(1.0) * pow(max(dot(n, luz) * alto, 0.0), 6.0) * 0.5;
    c = mix(cer, c, smoothstep(borde - 1.5, borde + 0.5, d));
  }
  if (d < R) {
    // pared interior y caldo
    vec3 pared = CERAMICA * (0.7 + 0.25 * smoothstep(R * 0.93, R, d)) * (0.85 + 0.15 * dot(-n, luz));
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

void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uVista;
  vec3 c;
  if (uModo < 0.001) c = etereo(p);
  else if (uModo > 0.999) c = sopa(p);
  else c = mix(etereo(p), sopa(p), uModo);

  // sombra del logo sobre el caldo (solo en noodle): la escena desplazada hacia abajo a la derecha
  if (uModo > 0.001) {
    float sombra = 0.0;
    vec2 off = vec2(-9.0, 15.0) / uVista;
    vec2 px = 1.0 / uVista;
    sombra += texture2D(uEscena, vUv + off).a;
    sombra += texture2D(uEscena, vUv + off + vec2( 4.0,  0.0) * px).a;
    sombra += texture2D(uEscena, vUv + off + vec2(-4.0,  0.0) * px).a;
    sombra += texture2D(uEscena, vUv + off + vec2( 0.0,  4.0) * px).a;
    sombra += texture2D(uEscena, vUv + off + vec2( 0.0, -4.0) * px).a;
    sombra /= 5.0;
    c *= 1.0 - sombra * 0.45 * uModo;
  }

  vec4 e = texture2D(uEscena, vUv);
  vec3 esc = e.a > 0.001 ? pow(max(e.rgb / e.a, 0.0), vec3(1.0 / 2.2)) : vec3(0.0);
  c = mix(c, esc, e.a);

  vec2 v = vUv - 0.5;
  c *= 1.0 - dot(v, v) * 0.55;
  gl_FragColor = vec4(c, 1.0);
}
`
