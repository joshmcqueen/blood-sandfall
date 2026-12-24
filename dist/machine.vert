#version 300 es
layout(location=0) in vec4 bounds;
layout(location=1) in vec4 surface;
layout(location=2) in vec4 detail;
out vec2 local;
out vec2 world;
flat out vec2 halfSize;
flat out vec2 rot;
flat out vec3 props;
flat out vec4 trim;
void main(){
  halfSize = bounds.zw * 0.5;
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  rot=vec2(cos(surface.x),sin(surface.x));
  props=surface.yzw;
  trim=detail;
  local=c*(halfSize+max(2.,detail.w*3.2));
  world=bounds.xy+mat2(rot,vec2(-rot.y,rot.x))*local;
  gl_Position=vec4((world-vec2(384.,512.))/vec2(350.,-512.),0.,1.);
}
