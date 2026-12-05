import { MeshStandardMaterial, type IUniform } from 'three'

// Metre-scaled procedural wall patterns on the original extruded outlines.
// Screen-space derivatives fade the pattern before individual windows alias.
export function facadeMaterial(night: IUniform<number>) {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.09 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wwNight = night
    shader.vertexShader = 'varying vec3 wwPoint; varying vec3 wwNormal;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nwwPoint=position*100.; wwNormal=normal;',
    )
    shader.fragmentShader =
      'varying vec3 wwPoint; varying vec3 wwNormal; uniform float wwNight;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec3 wallNormal=normalize(wwNormal);
      float across=dot(wwPoint.xz,vec2(-wallNormal.z,wallNormal.x));
      vec2 cell=vec2(across/2.8,wwPoint.y/3.15);
      vec2 uv=fract(cell);
      vec2 aa=clamp(fwidth(cell),.002,.18);
      vec2 low=mix(vec2(.16,.21),vec2(.08,.1),1.-step(3.2,wwPoint.y));
      vec2 pane=smoothstep(low-aa,low+aa,uv)*(1.-smoothstep(vec2(.85,.84)-aa,vec2(.85,.84)+aa,uv));
      float detail=1.-smoothstep(.22,.75,max(fwidth(cell.x),fwidth(cell.y)));
      float glazing=abs(wallNormal.y)<.5?pane.x*pane.y*detail:0.;
      float noise=fract(sin(dot(floor(cell),vec2(12.71,78.23)))*4325.12);
      float lit=step(.47,noise)*wwNight;
      // Bonded brick and precast panels use real-world dimensions. Fade mortar in the distance.
      float brickRow=floor(wwPoint.y/.085);
      vec2 brick=vec2(across/.255+.5*mod(brickRow,2.),wwPoint.y/.085);
      vec2 mortar=smoothstep(vec2(.025),vec2(.085),min(fract(brick),1.-fract(brick)));
      float brickDetail=1.-smoothstep(.22,.8,max(fwidth(brick.x),fwidth(brick.y)));
      float grain=fract(sin(dot(floor(brick),vec2(31.7,19.1)))*4321.6);
      vec3 masonry=mix(diffuseColor.rgb*.92,diffuseColor.rgb*(.86+.25*grain),mortar.x*mortar.y);
      masonry+=vec3(.040,.033,.025)*(1.-mortar.x*mortar.y);
      diffuseColor.rgb=mix(diffuseColor.rgb,masonry,brickDetail*(1.-abs(wallNormal.y)));
      float viewHeight=clamp(normalize(cameraPosition-wwPoint*.01).y+.35,0.,1.);
      float horizon=clamp(.34+.40*uv.y+.16*viewHeight+.12*noise,0.,1.);
      vec3 glass=mix(vec3(.035,.075,.085),vec3(.30,.46,.54),horizon);
      float blind=step(.65,noise)*smoothstep(.55,.58,uv.y);
      glass=mix(glass,vec3(.39,.39,.34),blind*.66);
      glass=mix(glass,vec3(.86,.52,.24)*(1.-.40*blind),lit);
      vec2 edge=min(uv-low,vec2(.85,.84)-uv);
      float reveal=smoothstep(.0,.035,min(edge.x,edge.y));
      float mullion=smoothstep(.013,.025,abs(uv.x-.505))*smoothstep(.009,.024,abs(uv.y-.67));
      float inner=reveal*mullion;
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.075,.088,.085),glass,inner),glazing);
      float sill=(1.-smoothstep(.012,.034,abs(uv.y-low.y+.024)))*smoothstep(low.x-.04,low.x,uv.x)*(1.-smoothstep(.85,.89,uv.x));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.38,.33),sill*detail*(1.-abs(wallNormal.y)));
      diffuseColor.rgb*=mix(.66,1.,smoothstep(0.,1.4,wwPoint.y));
      diffuseColor.rgb*=1.-.11*(1.-smoothstep(.0,.08,uv.y))*detail*(1.-abs(wallNormal.y));
      glazing*=inner;
    `,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(.67,.35,.10)*glazing*lit;',
    )
  }
  return material
}
