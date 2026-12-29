/** Converts an Earth-fixed position in km to scene units, where the globe has radius 1 and y points north. */
const TO_SCENE = `vec3 toScene(vec3 p){ return vec3(p.x, p.z, -p.y) / 6371.; }`

export const globeVertex = `
varying vec3 vPoint; varying vec3 vNormal; varying vec3 vView;
void main(){
  vPoint = normalize(position); vNormal = normalize(normalMatrix * normal);
  vec4 view = modelViewMatrix * vec4(position, 1.); vView = view.xyz;
  gl_Position = projectionMatrix * view;
}`

export const globeFragment = `
uniform sampler2D land; uniform vec3 sun; uniform vec3 rim;
varying vec3 vPoint; varying vec3 vNormal; varying vec3 vView;
void main(){
  vec3 p = normalize(vPoint);
  float onLand = texture2D(land, vec2(atan(-p.z, p.x) / 6.2831853 + .5, asin(p.y) / 3.14159265 + .5)).r;
  float daylight = smoothstep(-.18, .12, dot(p, sun));
  vec3 day = mix(vec3(.075, .29, .60), vec3(.93, .89, .76), onLand);
  vec3 night = mix(vec3(.043, .10, .29), vec3(.18, .26, .52), onLand);
  float edge = pow(1. - max(dot(normalize(vNormal), normalize(-vView)), 0.), 3.);
  gl_FragColor = vec4(mix(mix(night, day, daylight), rim, edge * .6), 1.);
}`

const DOT_COLOR = `
vec4 dotColor(float orbit, float emphasis){
  vec3 c = orbit < .5 ? vec3(1.) : orbit < 1.5 ? vec3(.49, .95, .78) : vec3(1., .60, .72);
  return emphasis > 1.5 ? vec4(1., .83, .23, 1.) : vec4(c, (orbit < .5 ? .62 : .95) * (emphasis < .5 ? .12 : 1.));
}`

export const dotVertex = `
attribute vec3 velocity; attribute float orbit; attribute float emphasis;
uniform float dt; uniform float pixelRatio; varying vec4 vColor;
${TO_SCENE} ${DOT_COLOR}
void main(){
  gl_Position = projectionMatrix * modelViewMatrix * vec4(toScene(position + velocity * dt), 1.);
  vColor = dotColor(orbit, emphasis);
  gl_PointSize = length(position) < 1. ? 0. : (emphasis > 1.5 ? 5.5 : orbit < .5 ? 2.3 : 3.6) * pixelRatio;
}`

export const dotFragment = `
varying vec4 vColor;
void main(){ gl_FragColor = vec4(vColor.rgb, vColor.a * smoothstep(.5, .36, length(gl_PointCoord - .5))); }`

/** Converts an Earth-fixed position to its direction from the observer, with y up and z south. */
const TO_SKY = `
uniform vec3 origin; uniform vec3 east; uniform vec3 up; uniform vec3 north;
vec3 toSky(vec3 p){ vec3 d = normalize(p - origin); return vec3(dot(d, east), dot(d, up), -dot(d, north)); }`

export const skyDotVertex = `
attribute vec3 velocity; attribute float orbit; attribute float emphasis;
uniform float dt; uniform float pixelRatio; varying vec4 vColor;
${TO_SKY} ${DOT_COLOR}
void main(){
  vec3 d = toSky(position + velocity * dt);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(d * 50., 1.);
  vColor = dotColor(orbit, emphasis);
  gl_PointSize = d.y < 0. || length(position) < 1. ? 0. : (emphasis > 1.5 ? 8. : 4.) * pixelRatio;
}`

export const skyTrailVertex = `
attribute vec3 velocity; attribute float orbit; attribute float emphasis; attribute float tail;
uniform float dt; varying vec4 vColor;
${TO_SKY} ${DOT_COLOR}
void main(){
  vec3 d = toSky(position + velocity * (dt - tail * 12.));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(d * 50., 1.);
  vColor = dotColor(orbit, emphasis); vColor.a *= d.y < 0. ? 0. : .65 * (1. - tail);
}`

export const skyTrailFragment = `varying vec4 vColor; void main(){ gl_FragColor = vColor; }`

/** Draws one strand per instance as a ribbon with a constant width on the screen. */
export const hairVertex = `
attribute float along; attribute float side;
attribute vec3 tip; attribute vec3 tipVelocity; attribute vec3 strand;
uniform float dt; uniform float time; uniform float pixelRatio; uniform float maxLength;
uniform vec2 resolution; uniform vec3 root; uniform vec3 sway;
varying float vAlpha; varying float vPicked;
${TO_SCENE}
vec3 pointAt(float t){
  vec3 d = toScene(tip + tipVelocity * dt) - root;
  float size = min(length(d), maxLength) * strand.x;
  float bend = t * t * size;
  vec3 breeze = vec3(sin(time * 1.3 + strand.y * 40.), 0., cos(time * 1.1 + strand.y * 31.)) * .02;
  return root + normalize(d) * size * t + (sway * (.6 + .8 * strand.y) + breeze) * bend;
}
void main(){
  mat4 m = projectionMatrix * modelViewMatrix;
  vec4 a = m * vec4(pointAt(along), 1.); vec4 b = m * vec4(pointAt(along + .02), 1.);
  vec2 dir = (b.xy / b.w - a.xy / a.w) * resolution;
  dir = length(dir) < 1e-5 ? vec2(0., 1.) : normalize(dir);
  float width = mix(1.1, 3., strand.z) * (1. - .6 * along) * pixelRatio;
  a.xy += vec2(-dir.y, dir.x) * side * width * 2. / resolution * a.w;
  float reaches = step(length(toScene(tip) - root), maxLength);
  vAlpha = strand.x < .01 ? 0. : mix(max(.95 * (1. - pow(along, 1.4)), reaches * .85), 1., strand.z);
  vPicked = strand.z;
  gl_Position = a;
}`

export const hairFragment = `
varying float vAlpha; varying float vPicked;
void main(){ gl_FragColor = vec4(mix(vec3(1., .83, .23), vec3(1.), vPicked), vAlpha); }`

export const skyVertex = `varying vec3 vPoint; void main(){ vPoint = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`

export const skyFragment = `
uniform vec3 top; uniform vec3 bottom; uniform vec3 sun; varying vec3 vPoint;
void main(){
  vec3 d = normalize(vPoint);
  vec3 c = mix(bottom, top, smoothstep(0., .75, d.y));
  float dusk = smoothstep(-.3, -.02, sun.y) * (1. - smoothstep(.05, .35, sun.y));
  float toward = .5 + .5 * dot(normalize(vec3(d.x, .001, d.z)), normalize(vec3(sun.x, .001, sun.z)));
  c = mix(c, vec3(.98, .62, .36), dusk * pow(toward, 3.) * exp(-max(d.y, 0.) * 7.) * .85);
  c = mix(c, vec3(1., .95, .8), smoothstep(.9994, .9997, dot(d, sun)));
  if (d.y < 0.) c = vec3(.035, .06, .19);
  gl_FragColor = vec4(c, 1.);
}`
