// What all lightning is painted with.

/** Lightning in four flat colours, for `t` from 0 to 1. */
export const LEMON = /* glsl */ `
vec3 lemon(float t){ vec3 c=mix(vec3(.80,.30,.045),vec3(1.,.66,.035),smoothstep(.20,.26,t));
  c=mix(c,vec3(1.,.90,.17),smoothstep(.44,.50,t)); return mix(c,vec3(1.,1.,.76),smoothstep(.72,.78,t)); }`;

/** A jagged line with a corner every so often, which is another line every tick. */
export const JAG = /* glsl */ `
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx)*2.-1.; }
vec3 corners(float s, float size, float tick, float who){ float i=floor(s/size); return mix(h33(vec3(i,tick,who)),h33(vec3(i+1.,tick,who)),fract(s/size)); }`;
