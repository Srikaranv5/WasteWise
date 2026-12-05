import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  BackSide,
  Color,
  DepthTexture,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  Object3D,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  Vector2,
  WebGLRenderTarget,
  type IUniform,
} from 'three'
import { toWorld } from '../../domain/geometry'
import type { Point } from '../../domain/model'
import type { GraphicsReport, Preset } from './graphics'

export function Atmosphere({
  center,
  readClock,
  night,
  quality,
}: {
  center: Point
  readClock: () => number
  night: IUniform<number>
  quality: Preset
}) {
  const sun = useRef<DirectionalLight>(null),
    sky = useRef<HemisphereLight>(null)
  const target = useMemo(() => {
    const o = new Object3D()
    o.position.set(...toWorld(center))
    return o
  }, [center])
  const colors = useMemo(
    () => ['#7c929e', '#b3ccd0', '#ffcc9a', '#fff0d9', '#c4d9ed'].map((v) => new Color(v)),
    [],
  )
  const dome = useRef<Mesh>(null)
  const shadowSample = useRef({ elapsed: Infinity, target: new Vector3(), span: 0 })
  const shadowTarget = useMemo(() => new Vector3(), [])
  const centerPosition = useMemo(() => new Vector3(...toWorld(center)), [center])
  const skyMaterial = useMemo(
    () =>
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        uniforms: { day: { value: 1 }, sunDir: { value: new Vector3() } },
        vertexShader:
          'varying vec3 direction; void main(){ direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `varying vec3 direction;uniform float day;uniform vec3 sunDir;
      void main(){vec3 d=normalize(direction);float up=pow(clamp(d.y,0.,1.),.55);
      vec3 horizon=mix(vec3(.084,.13,.19),vec3(.64,.77,.82),day);
      vec3 zenith=mix(vec3(.012,.033,.079),vec3(.17,.42,.65),day);
      float cosine=max(0.,dot(d,sunDir));vec3 col=mix(horizon,zenith,up);
      col+=vec3(1.,.69,.37)*(pow(cosine,24.)*.12+smoothstep(.9996,.9999,cosine)) * day;
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
      }`,
      }),
    [],
  )
  useEffect(() => () => skyMaterial.dispose(), [skyMaterial])
  useFrame(({ scene, camera, controls }, delta) => {
    if (!sun.current || !sky.current) return
    const phase = ((readClock() % 1440) / 1440) * 2 * Math.PI - Math.PI / 2
    const daylight = Math.min(1, Math.max(0, (Math.sin(phase) + 0.16) * 2.8))
    night.value = 1 - daylight
    if (scene.background instanceof Color) scene.background.copy(colors[0]).lerp(colors[1], daylight)
    const sunlight = sun.current
    const orbitTarget =
      controls && 'target' in controls && controls.target instanceof Vector3 ? controls.target : centerPosition
    const distance = camera.position.distanceTo(orbitTarget)
    const span = distance < 3 ? 1.4 : distance < 12 ? 5 : 17
    shadowTarget.copy(span === 17 ? centerPosition : orbitTarget)
    shadowTarget.y = 0
    const sample = shadowSample.current
    sample.elapsed += delta
    if (
      quality !== 'Performance' &&
      (sample.span !== span ||
        sample.elapsed > 0.35 ||
        sample.target.distanceToSquared(shadowTarget) > (span * 0.11) ** 2)
    ) {
      const shadowCamera = sunlight.shadow.camera
      shadowCamera.left = -span
      shadowCamera.right = span
      shadowCamera.top = span
      shadowCamera.bottom = -span
      shadowCamera.updateProjectionMatrix()
      target.position.copy(shadowTarget)
      sample.target.copy(shadowTarget)
      sample.elapsed = 0
      sample.span = span
      sunlight.shadow.needsUpdate = true
    }
    sunlight.position.copy(target.position)
    sun.current.position.x += Math.cos(phase) * 25
    sun.current.position.y += 9 + Math.max(0, Math.sin(phase)) * 23
    sun.current.position.z += 12
    sun.current.color
      .copy(colors[2])
      .lerp(colors[3], Math.max(0, Math.sin(phase)))
      .lerp(colors[4], night.value)
    if (dome.current) dome.current.position.copy(camera.position)
    skyMaterial.uniforms.day.value = daylight
    skyMaterial.uniforms.sunDir.value.copy(sun.current.position).sub(target.position).normalize()
    sun.current.intensity = 0.98 + daylight * 1.05
    sky.current.intensity = 1.1 + daylight * 0.36
  })
  return (
    <>
      {quality!=='Performance' && (
        <mesh ref={dome} material={skyMaterial} renderOrder={-100} frustumCulled={false} raycast={() => undefined}>
          <sphereGeometry args={[100, 32, 14]} />
        </mesh>
      )}
      <hemisphereLight ref={sky} args={['#d0e3f5', '#a7a78c', 1.3]} />
      <primitive object={target} />
      <directionalLight
        ref={sun}
        target={target}
        castShadow={quality !== 'Performance'}
        shadow-mapSize-width={quality === 'Ultra' ? 2048 : 1024}
        shadow-mapSize-height={quality === 'Ultra' ? 2048 : 1024}
        shadow-autoUpdate={false}
        shadow-camera-near={0.1}
        shadow-camera-far={85}
        shadow-normalBias={0.0007}
        shadow-bias={-0.00008}
      />
    </>
  )
}

export function FrameMeter({ active, onReport }: { active: boolean; onReport: (data: GraphicsReport) => void }) {
  const gl = useThree((s) => s.gl)
  const win = useRef({ seconds: 0, frames: 0, skip: 3 })
  const renderer = useMemo(() => {
    const context = gl.getContext(),
      ext = context.getExtension('WEBGL_debug_renderer_info')
    return String(ext ? context.getParameter(ext.UNMASKED_RENDERER_WEBGL) : context.getParameter(context.RENDERER))
  }, [gl])
  useEffect(() => {
    win.current = { seconds: 0, frames: 0, skip: 3 }
    onReport({ fps: 0, renderer })
  }, [active, onReport, renderer])
  useFrame((_, delta) => {
    const sample = win.current
    if (document.hidden || delta > (active ? 1 : 0.14)) {
      sample.seconds = 0
      sample.frames = 0
      return
    }
    if (sample.skip > 0) {
      sample.skip--
      return
    }
    sample.seconds += delta
    sample.frames++
    if (sample.seconds >= 2) {
      onReport({
        fps: Math.round(sample.frames / sample.seconds), renderer,
        calls: gl.info.render.calls, triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries, textures: gl.info.memory.textures,
      })
      sample.seconds = 0
      sample.frames = 0
    }
  })
  return null
}

// One full-screen pass. Depth differences darken local contacts and a short luminance
// gather softens bright details. No network textures or second geometry pass.
export function ContactAndBloom() {
  const resources = useMemo(() => {
    const target = new WebGLRenderTarget(1, 1, { depthBuffer: true })
    target.depthTexture = new DepthTexture(1, 1)
    const uniforms = {
      image: { value: target.texture },
      depthMap: { value: target.depthTexture },
      pixel: { value: new Vector2() },
      near: { value: 0.001 },
      far: { value: 120 },
    }
    const material = new ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 v;uniform sampler2D image,depthMap;uniform vec2 pixel;uniform float near,far;
      float linearZ(vec2 p){return near*far/(far-texture2D(depthMap,p).r*(far-near));}
      void main(){vec3 col=texture2D(image,v).rgb;float z=linearZ(v),ao=0.;vec3 glow=vec3(0.);
      for(int i=0;i<8;i++){float a=float(i)*.785398;vec2 dir=vec2(cos(a),sin(a));
        vec2 p=v+pixel*dir*3.;float dz=z-linearZ(p);
        ao+=smoothstep(.0008,.012,dz)*(1.-smoothstep(.02,.16,dz));
        vec3 light=texture2D(image,v+pixel*dir*2.).rgb;glow+=max(vec3(0.),light-.74);}
      gl_FragColor=vec4(col*(1.-ao*.026)+glow*.019,1.);
      #include <colorspace_fragment>
      }`,
    })
    const scene = new Scene(),
      quad = new Mesh(new PlaneGeometry(2, 2), material)
    scene.add(quad)
    return {
      target,
      uniforms,
      scene,
      camera: new OrthographicCamera(-1, 1, 1, -1, 0, 1),
      size: new Vector2(),
      dispose() {
        target.dispose()
        quad.geometry.dispose()
        material.dispose()
      },
    }
  }, [])
  useEffect(() => () => resources.dispose(), [resources])
  useFrame(({ gl, scene, camera }) => {
    const r = resources
    gl.getDrawingBufferSize(r.size)
    if (r.target.width !== r.size.x || r.target.height !== r.size.y) r.target.setSize(r.size.x, r.size.y)
    r.uniforms.pixel.value.set(1 / r.size.x, 1 / r.size.y)
    r.uniforms.near.value = camera.near
    r.uniforms.far.value = camera.far
    gl.info.autoReset = false
    gl.info.reset()
    gl.setRenderTarget(r.target)
    gl.render(scene, camera)
    gl.setRenderTarget(null)
    gl.render(r.scene, r.camera)
    gl.info.autoReset = true
  }, 1)
  return null
}
