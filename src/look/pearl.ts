// The sheen on obsidian, as on a black pearl: a few flat colours beside each other, that change places as you move.
export const PEARL = /* glsl */ `
vec3 pearl(float t){ float s=abs(fract(t)*2.-1.)*3.3; vec3 c=mix(vec3(.482,.371,1.),vec3(.888,.479,.658),smoothstep(.96,1.04,s));
  c=mix(c,vec3(1.,.888,.791),smoothstep(1.96,2.04,s)); return mix(c,vec3(.342,.807,.686),smoothstep(2.36,2.44,s)); }
// how the colours have moved from where you are now
float moved(){ return dot(cameraPosition,vec3(.11,.17,.13)); }
// what is black gets the sheen where it faces the light, for which lit is 1
vec3 sheen(vec3 c, float lit){ return mix(c,pearl(lit*2.6+moved()),step(c.r+c.g+c.b,.1)*smoothstep(.74,.77,lit)); }`;
