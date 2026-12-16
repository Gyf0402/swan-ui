import { bounds, geometry, hull, water, type Pose, type SwanRenderer } from './model'

const common = `
precision highp float;
uniform vec4 motion; // time, progress, pointer light, pressure
uniform vec4 joint;  // lift, wing spread, launch time, time since the last touch
uniform vec4 frame;
#define time motion.x
#define progress motion.y
#define hover motion.z
#define press motion.w
#define rise joint.x
#define spread joint.y
#define flight joint.z
#define pulse joint.w
`

const vertex = `#version 300 es
${common}
layout(location=0) in vec3 rest;
layout(location=1) in vec2 rib;
layout(location=2) in vec3 bone;
uniform bool wing;
out vec2 coord;
out vec2 surface;
out vec3 world;
void main(){
  vec2 xy;
  if (!wing) {
    xy = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
    coord = frame.xy + xy*frame.zw;
    world = vec3(coord,0.);
    surface = vec2(0.);
  } else {
    vec2 shoulder = vec2(515.,735.);
    vec3 v = rest - vec3(shoulder,0.);
    float open = smoothstep(bone.z, 1., spread);
    float flex = .043 * sin(rib.x*3.14159) * open;
    float pitch = bone.x*open + flex;
    float yaw = bone.y*open;
    // Lift about the shoulder, flex through the spine and fan out towards the camera.
    v.xy = mat2(cos(pitch),-sin(pitch),sin(pitch),cos(pitch))*v.xy;
    v.xz = mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*v.xz;
    world = v + vec3(shoulder,0.);
    vec2 projected = shoulder + v.xy * (3400. / (3400. - v.z + rest.z));
    projected.y -= rise;
    xy = (projected-frame.xy)/frame.zw;
    coord = rest.xy;
    surface = rib;
  }
  gl_Position = vec4(xy.x*2.-1.,1.-xy.y*2.,0.,1.);
}
`

const fragment = `#version 300 es
${common}
uniform sampler2D art;
uniform sampler2D layers;
uniform bool wing;
uniform bool dark;
in vec2 coord;
in vec2 surface;
in vec3 world;
out vec4 pixel;
const vec2 size = vec2(1536.,1024.);
const vec2 pool = vec2(718.,919.);
float sq(float x) { return x*x; }
float band(float d, float width){return exp(-sq(d/width));}
vec3 glass(vec2 uv) {return clamp(texture(art,uv).rgb*1.035,0.,1.);}
float density(vec3 color){ return 1.-min(color.r,min(color.g,color.b)); }
// The sweep samples the canvas directly. Store premultiplied RGBA, including
// the night palette, so a DOM snapshot needs neither CSS filters nor a matte.
vec4 crystalInk(vec3 c) {
  c = clamp(c,0.,1.);
  float a = density(c);
  if (a < .009) return vec4(0.);
  if (dark) {
    float luma = dot(c,vec3(.213,.715,.072));
    vec3 glow = clamp((1.-luma)+(c-luma)*.82,0.,1.);
    return vec4(glow,max(glow.r,max(glow.g,glow.b)));
  }
  return vec4(c-(1.-a),a);
}
vec3 shade(vec3 c, float along, float shine) {
  float ink = smoothstep(.015,.38,density(c));
  float wave = band(along - (.02 + .96*progress + .19*flight),.073);
  float light = wave*(.38*hover+.47*press+.23*progress) + shine;
  // A thin white caustic with a cooler trailing edge, confined to the crystal.
  c = mix(c,vec3(.01,.48,1.),ink*min(.74, .055*hover+.15*progress+.47*light));
  return mix(c,vec3(.9,1.,1.),ink*min(.48,.29*light*light));
}
vec3 pond(vec2 p) {
  vec2 r = (p-pool)*vec2(1.,7.0);
  float radius = length(r);
  float wake = smoothstep(0.,.07,pulse)*(1.-smoothstep(.18,1.46,pulse));
  float front = radius - (175.+810.*pulse);
  float splash = band(front,45.) - .54*band(front-66.,42.);
  float phase = .041*radius - 3.*time - 10.*progress;
  float breathing = sin(phase)*band(radius-449.,291.);
  float flutter = .18*breathing + wake*splash + progress*.62*breathing;
  vec2 uv = p + vec2(1.8,4.6)*flutter;
  float inside = 1.-smoothstep(.87,1.,max(abs(uv.x-768.)/768.,abs(uv.y-903.)/121.));
  float mask = texture(layers,uv/size).g * inside;
  vec3 original = glass(uv/size);
  // Scattered light fills in behind the keel as the swan leaves the water.
  float fill = band(radius,425.) * (.24 + .105*sin(phase*1.6));
  vec3 c = mix(vec3(1.)-vec3(.72,.46,.05)*fill,original,mask);
  float energy = wake*max(0.,splash) + .7*progress*max(0.,breathing);
  c -= vec3(.34,.175,.012)*energy;
  c += .23*wake*band(front-55.,25.);
  return mix(clamp(c,0.,1.),vec3(1.),smoothstep(930.,1170.,radius));
}
void main(){
  if (wing) {
    vec3 n = normalize(cross(dFdx(world),dFdy(world)));
    if(n.z < 0.) n = -n;
    vec2 uv = coord/size;
    float f = surface.x;
    float across = surface.y;
    // Dispersion increases as the glass turns to the light.
    vec2 refractUV = .0038*spread*n.xy*sin(3.14159*across);
    vec3 c = glass(uv);
    c.rb = vec2(glass(uv+refractUV).r,glass(uv-refractUV).b);
    float edge = density(c);
    vec3 halfVector = normalize(vec3(.3*sin(4.*progress+1.2),-.29+.55*progress,1.));
    float glint = pow(max(0.,dot(n,halfVector)),32.);
    float fresnel = pow(1.-abs(n.z),2.);
    float high = (.63*glint+.41*fresnel)*spread;
    float tip = smoothstep(.72,1.,progress)*smoothstep(.65,.93,f);
    float ray = band(f-.34-.44*spread-.16*sin(time*2.1),.09);
    c = shade(c,.415+f*.6,high+.65*tip+ray*spread*.68);
    pixel = crystalInk(c)*smoothstep(.005,.095,edge);
  } else {
    vec2 q = coord + vec2(0.,rise);
    vec2 uv = q/size;
    float silhouette = texture(layers,uv).r;
    if(q.y < 0. || q.y > size.y || q.x < 0. || q.x > size.x) silhouette = 0.;
    if (silhouette < .001 && (coord.y < 750. || coord.y > 1100.)) discard;
    vec3 c = glass(uv);
    vec3 base = coord.y > 750. ? pond(coord) : vec3(1.);
    float crown = .035+.145*clamp((q.x-260.)/350.,0.,1.);
    float neck = mix(crown,.405,smoothstep(246.,780.,q.y));
    float along = mix(neck,.406+.41*(q.x-540.)/800.,smoothstep(560.,775.,q.y));
    float spark = .60*band(length(q-vec2(476.,151.)),115.)*hover;
    c = shade(c,along,spark);
    // Only the glass rises. Fade its tiny reflected edge into the waterline.
    float alpha = silhouette*smoothstep(.003,.12,density(c));
    pixel = crystalInk(mix(base,c,alpha));
  }
}
`

function masks() {
  const layer = document.createElement('canvas')
  layer.width = 1536
  layer.height = 1024
  const pen = layer.getContext('2d')!
  pen.fillStyle = 'black'
  pen.fillRect(0, 0, layer.width, layer.height)
  pen.fillStyle = 'red'
  pen.fill(new Path2D(hull))
  pen.globalCompositeOperation = 'lighter'
  pen.fillStyle = 'lime'
  pen.fill(new Path2D(water))
  return layer
}

export function crystal(canvas: HTMLCanvasElement, image: HTMLImageElement): SwanRenderer | null {
  const gl = canvas.getContext('webgl2', { depth:false, antialias:true, alpha:true, premultipliedAlpha:true, preserveDrawingBuffer:true })
  if (!gl) return null
  const program = gl.createProgram()!
  for (const [kind, code] of [[gl.VERTEX_SHADER,vertex], [gl.FRAGMENT_SHADER,fragment]] as const) {
    const shader = gl.createShader(kind)!
    gl.shaderSource(shader,code)
    gl.compileShader(shader)
    gl.attachShader(program,shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    console.warn('Crystal swan',gl.getProgramInfoLog(program))
    gl.deleteProgram(program)
    return null
  }
  gl.useProgram(program)
  const { vertices, indices } = geometry()
  const mesh = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh)
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW)
  const faces = gl.createBuffer()
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,faces)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW)
  for (const [id, width, offset] of [[0,3,0],[1,2,3],[2,3,5]]) {
    gl.enableVertexAttribArray(id)
    gl.vertexAttribPointer(id,width,gl.FLOAT,false,32,offset*4)
  }
  const uniform = (name: string) => gl.getUniformLocation(program,name)
  function sampler(name:string, unit:number, data:TexImageSource) {
    const tex = gl!.createTexture()
    gl!.activeTexture(gl!.TEXTURE0 + unit)
    gl!.bindTexture(gl!.TEXTURE_2D,tex)
    gl!.texImage2D(gl!.TEXTURE_2D,0,gl!.RGBA,gl!.RGBA,gl!.UNSIGNED_BYTE,data)
    gl!.texParameteri(gl!.TEXTURE_2D,gl!.TEXTURE_WRAP_S,gl!.CLAMP_TO_EDGE)
    gl!.texParameteri(gl!.TEXTURE_2D,gl!.TEXTURE_WRAP_T,gl!.CLAMP_TO_EDGE)
    gl!.generateMipmap(gl!.TEXTURE_2D)
    gl!.texParameteri(gl!.TEXTURE_2D,gl!.TEXTURE_MIN_FILTER,gl!.LINEAR_MIPMAP_LINEAR)
    gl!.uniform1i(uniform(name),unit)
    return tex
  }
  const art = sampler('art',0,image)
  const layers = sampler('layers',1,masks())
  const motion = uniform('motion')
  const joint = uniform('joint')
  const wing = uniform('wing')
  const dark = uniform('dark')
  gl.uniform4f(uniform('frame'),bounds.x,bounds.y,bounds.w,bounds.h)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  gl.clearColor(0,0,0,0)
  return {
    draw({time,progress,hover,press,flight,pulse,rise,open}:Pose) {
      gl.viewport(0,0,canvas.width,canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform1i(dark,document.documentElement.dataset.theme === 'dark' ? 1 : 0)
      gl.uniform4f(motion,time,progress,hover,press)
      gl.uniform4f(joint,rise,open,flight,pulse)
      gl.uniform1i(wing,0)
      gl.drawArrays(gl.TRIANGLES,0,3)
      gl.uniform1i(wing,1)
      gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0)
    },
    dispose() {
      gl.deleteBuffer(mesh)
      gl.deleteBuffer(faces)
      gl.deleteTexture(art)
      gl.deleteTexture(layers)
      gl.deleteProgram(program)
    },
  }
}
