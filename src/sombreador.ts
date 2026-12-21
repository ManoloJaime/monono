// Pasada final: dibuja el fondo (manchas de color), encima la escena 3D, y donde hay vidrio
// dobla, desenfoca y aclara lo que está detrás. Todo en px CSS con origen arriba a la izquierda.

export const MAX_VIDRIOS = 8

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
uniform vec2 uVista;      // tamaño de la ventana en px CSS
uniform float uTiempo;
uniform vec4 uRects[${MAX_VIDRIOS}];   // x, y, ancho, alto (px CSS)
uniform float uRadios[${MAX_VIDRIOS}];
uniform float uTipos[${MAX_VIDRIOS}];  // 0 panel, 1 lupa, 2 perilla
uniform float uDesen[${MAX_VIDRIOS}];  // esmerilado de cada panel (px)
uniform int uN;
varying vec2 vUv;

const vec3 MORADO   = vec3(0.467, 0.149, 0.435);
const vec3 CLARO    = vec3(0.557, 0.180, 0.522);
const vec3 OSCURO   = vec3(0.290, 0.078, 0.271);
const vec3 ORQUIDEA = vec3(0.761, 0.294, 0.706);
const vec3 ROSA     = vec3(0.949, 0.651, 0.902);
const vec3 CIRUELA  = vec3(0.231, 0.055, 0.216);

float mancha(vec2 p, vec2 c, float r) {
  vec2 d = (p - c) / r;
  return exp(-dot(d, d) * 1.6);
}

vec3 fondo(vec2 p) {
  float m = min(uVista.x, uVista.y);
  vec2 q = p / m;
  vec2 v = uVista / m;
  float t = uTiempo;
  vec3 c = mix(CLARO, OSCURO, clamp(length((q - v * vec2(0.2, 0.1)) / max(v.x, v.y)) * 1.15, 0.0, 1.0));
  c = mix(c, ORQUIDEA, 0.85 * mancha(q, v * vec2(0.18 + 0.12 * sin(t * 0.21), 0.12 + 0.10 * cos(t * 0.17)), 0.55));
  c = mix(c, ROSA,     0.50 * mancha(q, v * vec2(0.88 + 0.08 * cos(t * 0.15), 0.48 + 0.14 * sin(t * 0.19)), 0.45));
  c = mix(c, CIRUELA,  0.75 * mancha(q, v * vec2(0.40 + 0.18 * sin(t * 0.11), 1.05 + 0.06 * cos(t * 0.23)), 0.55));
  c = mix(c, MORADO,   0.35 * mancha(q, v * vec2(0.62 + 0.15 * cos(t * 0.13), 0.20 + 0.08 * sin(t * 0.27)), 0.35));
  return c;
}

vec3 todo(vec2 p) {
  vec2 uv = vec2(p.x / uVista.x, 1.0 - p.y / uVista.y);
  vec4 e = texture2D(uEscena, clamp(uv, 0.001, 0.999));
  // la escena viene premultiplicada y en espacio lineal
  vec3 esc = e.a > 0.001 ? pow(max(e.rgb / e.a, 0.0), vec3(1.0 / 2.2)) : vec3(0.0);
  return mix(fondo(p), esc, e.a);
}

float sdCaja(vec2 p, vec4 r, float rad) {
  vec2 c = r.xy + r.zw * 0.5;
  vec2 h = r.zw * 0.5;
  rad = min(rad, min(h.x, h.y));
  vec2 q = abs(p - c) - (h - rad);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
}

void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uVista;
  vec3 col = todo(p);

  // Sombra suave bajo los paneles
  float sombra = 0.0;
  for (int i = 0; i < ${MAX_VIDRIOS}; i++) {
    if (i >= uN) break;
    if (uTipos[i] > 0.5) continue;
    float d = sdCaja(p - vec2(0.0, 14.0), uRects[i], uRadios[i]);
    sombra = max(sombra, (1.0 - smoothstep(-10.0, 34.0, d)) * 0.28);
  }

  bool dentro = false;
  for (int i = 0; i < ${MAX_VIDRIOS}; i++) {
    if (i >= uN) break;
    vec4 r = uRects[i];
    float rad = uRadios[i];
    float tipo = uTipos[i];
    float d = sdCaja(p, r, rad);
    if (d > 1.5) continue;

    vec2 c = r.xy + r.zw * 0.5;
    vec2 h = r.zw * 0.5;
    float canto = clamp(min(rad, min(h.x, h.y)) * (tipo > 0.5 ? 1.0 : 0.9), 14.0, min(h.x, h.y));
    // Normal del borde (gradiente de la distancia)
    vec2 e = vec2(1.0, 0.0);
    vec2 n = normalize(vec2(sdCaja(p + e.xy, r, rad) - sdCaja(p - e.xy, r, rad),
                            sdCaja(p + e.yx, r, rad) - sdCaja(p - e.yx, r, rad)) + 1e-5);
    float prof = max(-d, 0.0);
    float t = clamp(1.0 - prof / canto, 0.0, 1.0);
    float k = t * t * (3.0 - 2.0 * t);

    vec3 g;
    if (tipo > 0.5) {
      // Lupa y perilla: aumentan lo que hay detrás, con aberración en el canto
      float aum = tipo < 1.5 ? 0.62 : 0.8;
      vec2 base = c + (p - c) * aum;
      vec2 off = -n * k * k * (tipo < 1.5 ? 26.0 : 14.0);
      float ab = k * 1.2;
      g.r = todo(base + off * (1.0 + 0.10 * ab)).r;
      g.g = todo(base + off).g;
      g.b = todo(base + off * (1.0 - 0.10 * ab)).b;
      g = mix(g, vec3(1.0), 0.06);
    } else {
      // Panel: dobla en el canto y esmerila un poco el centro
      vec2 base = p - n * k * k * 46.0;
      float bl = uDesen[i] * (0.6 + 0.4 * (1.0 - k)) + 0.001;
      vec3 s = todo(base) * 0.2;
      s += todo(base + vec2( bl, 0.0)) * 0.1;
      s += todo(base + vec2(-bl, 0.0)) * 0.1;
      s += todo(base + vec2(0.0,  bl)) * 0.1;
      s += todo(base + vec2(0.0, -bl)) * 0.1;
      s += todo(base + vec2( bl,  bl) * 0.7) * 0.1;
      s += todo(base + vec2(-bl,  bl) * 0.7) * 0.1;
      s += todo(base + vec2( bl, -bl) * 0.7) * 0.1;
      s += todo(base + vec2(-bl, -bl) * 0.7) * 0.1;
      g = s;
      g = mix(g, vec3(1.0), 0.07);
      g *= 1.04;
    }
    // Brillo del borde: más fuerte arriba a la izquierda, como si la luz viniera de ahí
    float borde = 1.0 - smoothstep(0.0, 2.2, abs(d + 1.0));
    float luz = 0.35 + 0.45 * clamp(dot(-n, normalize(vec2(-1.0, -1.2))), 0.0, 1.0);
    g += vec3(1.0) * borde * luz;
    g += vec3(1.0) * k * k * 0.10;

    float a = 1.0 - smoothstep(-0.75, 0.75, d);
    col = mix(col, g, a);
    dentro = dentro || d < 0.0;
    if (d < 0.0) break;
  }
  if (!dentro) col *= 1.0 - sombra;

  gl_FragColor = vec4(col, 1.0);
}
`
