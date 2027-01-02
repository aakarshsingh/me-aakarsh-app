// How the room is coloured, in GLSL. Small shaders on real shapes start in about a second.
// One large shader that described the whole room took ten.
import { MATERIAL, ROW, SEAT } from './shapes';

const materials = Object.entries(MATERIAL)
  .map(([name, number]) => `const float ${name.toUpperCase()} = ${number}.;`)
  .join('\n');

// What the others share: noise, where the sun is, and its light through the windows.
const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
precision highp sampler2DArray;

// The size that's drawn, and the time in seconds.
uniform vec2 size;
uniform float time;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float hash(vec3 p) {
  p = fract(p * .3183099 + .1) * 17.;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z
  );
}

const vec3 TO_SUN = vec3(-.8165, .5062, -.2776);
const vec3 SUN = vec3(2.625, 1.775, 1.);
const vec3 HAZE = vec3(.62, .42, .265);

// How much light comes through a point of the window wall, with its bars. s blurs it.
float window(vec2 w, float s) {
  float z = abs(fract(w.x / 2.2 + .18) - .5) * 2.2, y = abs(w.y - 1.95);
  float light = smoothstep(s, -s, z - .74) * smoothstep(s, -s, y - .78);
  float bar = abs(fract(w.x / 2.2 * 6. + .08) - .5) / 6. * 2.2;
  light *= mix(1., smoothstep(.012 - s, .012 + s, bar), exp(-s * 18.));
  return light * mix(1., smoothstep(.02 - s, .02 + s, abs(w.y - 2.25)), exp(-s * 9.));
}
// How much sun reaches a point in the room.
float sun(vec3 p) {
  float way = (p.x + 5.2) / -TO_SUN.x;
  return window((p + TO_SUN * way).zy, .015 + way * .03);
}
`;

// The part of the whole picture that's in view: where it starts, and how large it is.
const CROP = `uniform vec4 crop;
vec2 whole(vec2 uv) { return crop.xy + uv * crop.zw; }
`;

/** Places the boxes. Also for the shadows, which are drawn from the sun. */
export const placing = `#version 300 es
precision highp float;
${materials}
layout(location = 0) in vec3 corner;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec4 place;  // x, y, z, turn
layout(location = 3) in vec4 shape;  // half of its size, edge
layout(location = 4) in vec4 kind;   // taper, material, spin, arm
layout(location = 5) in vec4 seat;   // seat, row
uniform mat4 camera;
uniform float time, rounded;
// The seat of a chair in the front row, and how far it has sunk into the floor.
uniform vec2 chair;
// Measured where a triangle covers the pixel. In the middle of a pixel that a thin one only
// touches, these were far outside the room, and so bright that the glow made a black square.
centroid out vec3 at, facing, own;
flat out vec3 what;

void main() {
  vec3 h = shape.xyz;
  float edge = rounded * min(shape.w, min(h.x, min(h.y, h.z)) * .98);
  vec3 v = corner * (h - edge) + normal * edge, n = normal;
  v.xy *= mix(1., kind.x, v.z / h.z * .5 + .5);
  own = v;
  v.x += kind.w;
  float a = place.w + kind.z * time, c = cos(a), s = sin(a);
  v.xz = vec2(c * v.x + s * v.z, c * v.z - s * v.x);
  n.xz = vec2(c * n.x + s * n.z, c * n.z - s * n.x);
  at = v + place.xyz;
  if (kind.y == CHAIR && seat.y == 0. && seat.x == chair.x) at.y -= chair.y * 2.;
  facing = n;
  what = vec3(kind.y, seat.xy);
  gl_Position = camera * vec4(at, 1);
}`;

/** For the shadows, which only need to know how far away something is. */
export const depth = `#version 300 es
precision highp float;
void main() {}`;

/** Colours the boxes. Its fourth number is the distance, for the haze. */
export const room = `${HEAD}
${materials}
const float SEAT_WIDTH = ${SEAT.toFixed(2)}, ROW_DEPTH = ${ROW.toFixed(2)};
centroid in vec3 at, facing, own;
flat in vec3 what;
uniform vec3 eye;
uniform float mirrored;
uniform mat4 fromSun;
uniform sampler2DShadow shadows;
uniform sampler2D reflection;
uniform sampler2DArray screens;
// How bright each of the five screens is, from left to right.
uniform float power[5];
out vec4 colour;

// How far a point is from a rectangle.
float rect(vec2 p, vec2 half_) {
  vec2 q = abs(p) - half_;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.);
}
vec3 ambient(vec3 n) {
  return vec3(.30, .215, .15) * (.65 + .35 * n.y) + vec3(.12, .08, .045) * max(-n.x, 0.);
}

void main() {
  float m = what.x;
  bool mirror = mirrored > .5;
  vec3 w = at;
  if (mirror && w.y < .002) discard;
  vec3 n = normalize(facing), v = vec3(w.x, mirror ? -w.y : w.y, w.z) - eye;
  float far = length(v);
  vec3 ray = v / far;
  if (mirror) ray.y = -ray.y;
  float clear = exp(-far * .075), px = far * .0016;
  // The closest seat, and where this is from there.
  vec2 cell = vec2(clamp(round(w.x / SEAT_WIDTH), -3., 3.), max(round((w.z + .29) / ROW_DEPTH), 0.));
  vec3 here = w - vec3(cell.x * SEAT_WIDTH, 0., cell.y * ROW_DEPTH);

  vec3 paint = vec3(.36, .33, .28);
  if (m == FLOOR) {
    vec2 tile = abs(fract(w.xz / .6) - .5);
    float joint = .003 + px;
    paint = mix(vec3(.30, .255, .21), vec3(.2, .17, .145), smoothstep(.491 - joint, .491 + joint, max(tile.x, tile.y)));
    paint *= .8 + .4 * noise(w * 3.);
  } else if (m == CEILING) paint = vec3(.46, .43, .37);
  else if (m == WALL) {
    paint = mix(vec3(.16, .25, .245), vec3(.5, .46, .37), smoothstep(1.135 - px, 1.135 + px, w.y));
    paint *= .86 + .24 * noise(w * 2.3);
  } else if (m == DESK) paint = vec3(.3, .18, .1) * (.75 + .5 * noise(w * vec3(3., 30., 40.)));
  else if (m == MONITOR) paint = vec3(.56, .5, .385) * (.9 + .2 * noise(w * 9.));
  else if (m == SCREEN) paint = vec3(.02);
  else if (m == COMPUTER) {
    paint = vec3(.52, .465, .36);
    // The slot for a disk.
    if (own.z < -.2) paint *= .62 + .38 * smoothstep(0., .004 + px, abs(rect(own.xy - vec2(.09, .01), vec2(.09, .012))));
  } else if (m == KEYBOARD) {
    vec2 key = abs(fract(own.xz * 42.) - .5);
    float gap = smoothstep(.34, .48, max(key.x, key.y)) * smoothstep(.02, .0, px) * step(.5, n.y);
    paint = vec3(.5, .45, .35) * mix(1., .55, gap);
  } else if (m == CHAIR) paint = vec3(.17, .1, .065);

  // Darker where things touch, worked out from where the desks and computers are.
  float open = 1.;
  if (w.y < .73 && m != WALL) {
    float desk = rect(vec2(w.x, here.z + .06), vec2(4.4, .44));
    open *= mix(.5, 1., smoothstep(-.35, .45, desk)) * mix(1., .9, step(w.y, .01));
  }
  if (m == FLOOR || m == WALL) open *= .55 + .45 * smoothstep(0., .7, m == FLOOR ? 5.2 - abs(w.x) : min(w.y, 3.3 - w.y));
  if (m == CEILING) open *= .6 + .4 * smoothstep(0., .9, 5.2 - abs(w.x));
  if (m == DESK && n.y > .5) open *= .45 + .55 * smoothstep(-.01, .14, rect(here.xz - vec2(0, .05), vec2(.225, .21)));
  if (m == COMPUTER && n.y > .5) open *= .5 + .5 * smoothstep(-.02, .12, rect(own.xz, vec2(.11)));
  if ((m == MONITOR || m == COMPUTER || m == KEYBOARD) && n.y < -.3) open *= .5;

  float facingSun = max(dot(n, TO_SUN), 0.), lit = 0.;
  if (facingSun > 0.) {
    lit = sun(w);
    if (lit > .01 && far < 22.) {
      vec3 u = (fromSun * vec4(w + n * .02, 1)).xyz * .5 + .5;
      float seen = 0.;
      for (int i = 0; i < 4; i++) seen += texture(shadows, vec3(u.xy + (vec2(i & 1, i >> 1) - .5) * .0009, u.z - .0012));
      lit *= seen * .25;
    }
  }
  vec3 c = paint * (ambient(n) * open + SUN * facingSun * lit * 2.6);

  // The five screens light up what's around them.
  if (cell.y < .5 && abs(cell.x) < 2.5 && m != SCREEN) {
    vec3 glow = vec3(cell.x * SEAT_WIDTH, 1.08, -.09) - w;
    float away = dot(glow, glow), side = w.x / SEAT_WIDTH - cell.x;
    // Halfway to the next one it's as bright as both together, so there's no edge between them.
    int seat = int(cell.x) + 2, next = clamp(seat + (side < 0. ? -1 : 1), 0, 4);
    float on = mix(power[seat], power[next], .5 * smoothstep(.25, .5, abs(side)));
    c += paint * vec3(.78, .9, 1.) * on * max(dot(n, normalize(glow)), 0.) * .07 / (.045 + away) * step(w.z, .02) * open;
  }
  if (m == WALL && w.x < 0.) c = mix(c, SUN * 1.5 + vec3(.01, .02, .028), window(w.zy, .01 + px));
  if (m == SCREEN) {
    // Glass that curves a little, with the windows in it.
    vec3 curved = normalize(n + vec3(own.xy, 0.) * .42 * step(n.z, -.5)), r = reflect(ray, curved);
    c = vec3(.012) + SUN * .045 * pow(max(1. + dot(ray, curved), 0.), 2.);
    c += SUN * .05 * smoothstep(.1, .9, window(vec2(r.y * 4., r.x * 1.5 + 2.4), .2));
    if (what.z == 0. && abs(what.y) < 2.5 && n.z < -.5) {
      vec2 u = own.xy / vec2(.356, .282) + .5, border = smoothstep(.5, .47, abs(u - .5));
      vec3 shown = pow(texture(screens, vec3(u.x, 1. - u.y, what.y + 2.)).rgb, vec3(2.2));
      c += shown * 1.15 * power[int(what.y) + 2] * border.x * border.y * (.97 + .03 * sin(time * 61. + what.y * 9.));
    }
  }

  // The floor is polished, and so are the desks.
  if (!mirror && (m == FLOOR || m == DESK && n.y > .5)) {
    float shine = (.05 + .5 * pow(1. - max(dot(n, -ray), 0.), 4.)) * (m == FLOOR ? 1.15 : .8);
    vec2 rough = vec2(noise(w * 40.), noise(w * 40. + 9.)) - .5;
    vec3 back;
    if (m == FLOOR) back = textureLod(reflection, gl_FragCoord.xy / size + rough * vec2(.012, .05) * min(1., 2. / far), 1.).rgb;
    else {
      vec3 r = reflect(ray, normalize(n + vec3(rough.x, 0, rough.y) * .05));
      back = vec3(.5, .36, .24) * .75;
      if (r.x < 0.) back = mix(back, SUN * 1.5, window((w + r * ((w.x + 5.2) / -r.x)).zy, .06));
    }
    c = mix(c, back, shine);
  }
  // One number that isn't finite would spread to a whole square in the smaller copies that
  // photo blurs with. Nothing in the room is brighter than 5.
  c = mix(HAZE, c, clear);
  if (any(isnan(c)) || any(isinf(c))) c = HAZE;
  colour = vec4(clamp(c, 0., 64.), clamp(far, 0., 60.));
}`;

/** One triangle over the whole picture, for the two below. */
export const everywhere = `#version 300 es
void main() {
  gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0, 1);
}`;

/** Sunlight hanging in the air. It's drawn small, because it's soft. */
export const haze = `${HEAD}${CROP}
uniform sampler2D picture;
uniform vec3 eye, right, up, ahead;
uniform vec2 lens;
out vec4 colour;

void main() {
  vec2 uv = gl_FragCoord.xy / size, film = whole(uv) * 2. - 1.;
  vec3 ray = ahead + film.x * lens.x * right + film.y * lens.y * up;
  ray = normalize(ray);
  float far = min(textureLod(picture, uv, 1.).a, 17.), light = 0., start = hash(gl_FragCoord.xy + fract(time) * 61.);
  for (int i = 0; i < 12; i++) {
    vec3 p = eye + ray * (float(i) + start) / 12. * far;
    light += sun(p) * (.55 + .9 * noise(p * 1.6 + vec3(time * .05, -time * .03, 0)));
  }
  colour = vec4(SUN * light / 12. * far * .034 * (.5 + 1.1 * pow(max(dot(ray, TO_SUN), 0.), 2.)), 1);
}`;

/** Puts it together like a photo, with a soft glow, darker corners and some grain. */
export const photo = `${HEAD}${CROP}
uniform sampler2D picture, light;
out vec4 colour;

vec3 blurred(sampler2D from, vec2 uv, vec2 e, float level) {
  return .25 * (textureLod(from, uv + e, level).rgb + textureLod(from, uv - e, level).rgb
    + textureLod(from, uv + vec2(e.x, -e.y), level).rgb + textureLod(from, uv + vec2(-e.x, e.y), level).rgb);
}
vec3 glow(vec2 uv, float level) {
  return blurred(picture, uv, exp2(level) * .75 / vec2(textureSize(picture, 0)), level);
}

void main() {
  vec2 uv = gl_FragCoord.xy / size, middle = whole(uv) - .5;
  float corner = dot(middle, middle);
  // Colours drift apart a little towards the corners, as in a cheap lens.
  vec2 drift = middle * corner * .008 / crop.zw;
  vec3 c = vec3(texture(picture, uv - drift).r, texture(picture, uv).g, texture(picture, uv + drift).b);
  vec3 soft = glow(uv, 3.) * .26 + glow(uv, 4.) * .26 + glow(uv, 5.) * .25 + glow(uv, 6.) * .23;
  c = mix(c, soft, .16) + max(soft - .32, 0.) * .45;
  c += blurred(light, uv, 1.5 / vec2(textureSize(light, 0)), 0.);
  c *= 1. - corner * .95;
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
  colour = vec4(c + (hash(gl_FragCoord.xy + fract(time * 7.) * 91.) - .5) * .035, 1);
}`;
