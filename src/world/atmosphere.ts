import * as THREE from "three";
import { DAYLIGHT, daylight } from "../look/daylight";
import { FOG, fog } from "../look/fog";

/** The glow of thin air: strongest along the horizon from the ground, and around the rim from space. */
export function atmosphere(radius: number, colour: string, lowest: number) {
  const top = radius * 1.28;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...daylight,
      ...fog,
      c: { value: new THREE.Color(colour) },
      R: { value: radius },
      low: { value: lowest },
      top: { value: top },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    vertexShader: `varying vec3 w, o, mid; varying float day; ${DAYLIGHT}
      void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; o=(modelMatrix*vec4(0.,0.,0.,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*p; mid=(modelViewMatrix*vec4(0.,0.,0.,1.)).xyz; day=dayAt(mid); }`,
    // how much air the line of sight goes through, up to the ground if it hits that
    fragmentShader: `uniform vec3 c; uniform float R,top,low; varying vec3 w,o,mid; varying float day; ${FOG}
      void main(){ vec3 d=normalize(w-cameraPosition), q=cameraPosition-o; float b=dot(q,d), h=b*b-dot(q,q)+top*top; if(h<0.) discard;
        float from=max(-b-sqrt(h),0.), to=-b+sqrt(h), g=b*b-dot(q,q)+low*low; if(g>0. && -b-sqrt(g)>0.) to=min(to,-b-sqrt(g));
        float air=max(to-from,0.), miss=sqrt(max(dot(q,q)-b*b*step(b,0.),0.));
        vec4 fog=fogHere(); float t=thick>0.?through(mid,fog):1.;
        gl_FragColor=vec4(mix(c,mix(fog.rgb*1.5,gloomy(c,vec3(0.),.5,mid),.35),thick*fog.a),t*mix(.06,1.,day)*(1.-exp(-air/(R*2.4)))*.85*(1.-smoothstep(R,top,miss)*step(top,length(q))));
        #include <colorspace_fragment>
      }`,
  });
  // wide enough that nothing on the planet sticks out of it
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius * 2, 48, 32), material);
  mesh.renderOrder = 3;
  return mesh;
}
