#version 300 es
precision highp float;
in vec2 local;
in vec2 world;
flat in vec2 halfSize;
flat in vec2 rot;
flat in vec3 props;
flat in vec4 trim;
uniform bool bloodTheme;
uniform bool zoneColors;
uniform float structureAlpha;
out vec4 pixel;

float noiseAt(vec2 p) {
  vec3 p3=fract(p.xyx*vec3(.1031,.11369,.13787));
  p3+=dot(p3,p3.yzx+19.19);
  return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(noiseAt(i),noiseAt(i+vec2(1,0)),f.x),
             mix(noiseAt(i+vec2(0,1)),noiseAt(i+1.),f.x),f.y);
}
float box(vec2 p,vec2 b,float r) {
  vec2 q=abs(p)-b+r;
  return length(max(q,0.))+min(max(q.x,q.y),0.)-r;
}
float oval(vec2 p,vec2 b) {
  float a=length(p/b);
  return (a-1.)*a/max(.00001,length(p/(b*b))) - (1.-step(.0001,a))*min(b.x,b.y);
}
// Signed distance to a machined profile in component-local coordinates.
float field(vec2 p,int kind) {
  if(kind==1) return oval(p,halfSize);
  if(kind==9) return max(-p.y,max(oval(p,halfSize),-oval(p,halfSize-trim.y)));
  if(kind==2) return max(oval(p,halfSize),-oval(p,max(halfSize-trim.y,vec2(.1))));
  if(kind==3) {
    float a=(trim.y-1.)*halfSize.x/(2.*halfSize.y);
    float w=halfSize.x+a*(p.y+halfSize.y);
    vec2 q=vec2((abs(p.x)-w)*inversesqrt(1.+a*a),abs(p.y)-halfSize.y)+trim.x;
    return length(max(q,0.))+min(max(q.x,q.y),0.)-trim.x;
  }
  if(kind==8){
    return max(box(p,halfSize,trim.x),trim.y*(p.x+halfSize.x)-p.y-halfSize.y);
  }
  if(kind==7){
    float a=atan(p.y,p.x)*trim.y;
    float tooth=smoothstep(-.43,.18,cos(a));
    return length(p)-halfSize.x+trim.x*(1.-tooth);
  }
  return box(p,halfSize,trim.x);
}
vec2 rotate(vec2 v) { return mat2(rot,vec2(-rot.y,rot.x))*v; }
vec2 unrotate(vec2 v){ return mat2(rot,vec2(-rot.y,rot.x))*-v + 2.*rot.x*v; }
float bell(float x,float width){ float a=x/width;return exp(-a*a); }
float glint(vec3 n, vec3 h, float shine){return pow(max(0.,dot(n,normalize(h))),shine);}

// Keep the screen fixed to the print while the metal turns beneath it.
// A rotated grid and small variations in dot size break up long rows.
float halftone(float tone, float aa) {
  float pitch=clamp(2.85/aa,3.3,6.0);
  vec2 p=mat2(.9063,.4226,-.4226,.9063)*gl_FragCoord.xy/pitch;
  vec2 waves=cos(p*6.2831853);
  float threshold=.5-.25*(waves.x+waves.y);
  threshold+=.21*(noiseAt(floor(p+.5))-.5)+.12*(noiseAt(gl_FragCoord.xy)-.5);
  float t=clamp(tone,0.,1.);
  float ink=smoothstep(-.47/pitch,.47/pitch,t-threshold);
  return mix(t,ink,.83);
}

// Shape the reflections before screening. In particular the hopper and
// bucket reflect two narrow strips around their curved, tapered faces.
vec3 silver(int kind, int mat, vec2 st, vec3 n, float d, float roll, float aa) {
  if(mat==7) return vec3(.016);
  float key=dot(n,normalize(vec3(-.46,-.78,.55)));
  float strip=halfSize.x<halfSize.y ? st.x : st.y;
  float t=.16+.47*bell(strip+.42,.48)+.16*bell(strip-.7,.27);
  if(kind==3) {
    float x=st.x/mix(1.,trim.y,.5+.5*st.y);
    if(halfSize.x>120.) {
      t=.036+.62*bell(x+.65,.28)+.57*bell(x-.72,.27);
    } else {
      t=.076+.68*bell(x+.39,.37)+.29*bell(x-.79,.18);
    }
  } else if(kind==8) {
    t=.062+.49*bell(st.x+.57,.19)+.34*bell(st.x-.86,.15);
  } else if(kind==1 || kind==7) {
    t=.13+.65*bell(st.y+.37*st.x+.47,.53);
  } else if(kind==2 || kind==9) {
    t=.20+.59*bell(abs(st.y+.42*st.x)-.75,.29);
  }
  if(mat==1) t*=.39;
  if(mat==2) t+=.17;
  if(mat==3) t=.07+.51*bell(st.x+.85,.12)+.5*bell(st.x+.16,.16)+.51*bell(st.x-.7,.13);
  if(mat==4) t*=.085;
  if(mat==5) t*=.24;
  if(mat==6) t=.55+.42*t;
  t*=trim.z*(1.-.77*roll);
  t+=bell(roll-.52,.25)*max(0.,key)*.67;
  float ink=halftone(t,aa);
  // A fine continuous cut line keeps thin edges legible on small screens.
  float rim=1.-smoothstep(.26,1.12,abs(d+.67*aa)/max(.78,aa));
  ink=max(ink,rim*(mat==4 || mat==5 ? .46 : .82+.17*key));
  return mix(vec3(.026,.023,.024),vec3(1.,.99,.965),ink);
}

vec3 ruby(vec2 st, float r, float l, float aa, bool handle) {
  float u=aa/halfSize.x;
  float light=smoothstep(-.48,.71,l);
  if(handle) light=mix(light,halftone(light,aa),.34);
  vec3 red=mix(vec3(.24,.002,.015),vec3(1.,.039,.066),light);
  red+=vec3(.64,.055,.034)*bell(r-.89,.104);
  red+=vec3(.26,.19,.16)*bell(st.y+.61,.24)*bell(st.x+.22,.54);
  // Filter the pin light even when a falling bead is only a few pixels wide.
  float spot=length(st+vec2(.28,.36));
  float glare=1.-smoothstep(.19-.6*u,.27+.6*u,spot);
  red+=vec3(.27,.93,.84)*(glare+.28*bell(spot,.39));
  return red;
}

void shade(){
  int kind=int(props.x);
  int mat=int(props.y);
  float bevel=props.z;
  float gain=trim.z;
  vec2 st=local/halfSize;
  float aa=clamp(length(vec2(dFdx(local.x),dFdx(local.y))),.32,2.6);
  if(kind==6){
    float a=max(0.,1.-dot(st,st));
    pixel=vec4(.008,.006,.006,1.)*(a*a*gain);
    return;
  }
  if(kind==4 || kind==5){
    float r=length(st);
    float edge=(r-1.)*halfSize.x;
    float alpha=clamp(.5-edge/aa,0.,1.);
    vec3 n=vec3(st,sqrt(max(0.,1.-r*r)));
    float l=dot(n,vec3(-.39,-.72,.56));
    if(bloodTheme && (kind==4 || !zoneColors || mat==0)){
      pixel=vec4(ruby(st,r,l,aa,kind==4)*alpha,alpha);
      return;
    }
    if(kind==5) {
      vec3 sand=mix(vec3(.68,.31,.025),vec3(1.12,.766,.17),clamp(gain*.58+l*.52,0.,1.));
      sand+=vec3(.38,.42,.55)*glint(n,vec3(-.38,-.47,.82),5.);
      sand+=vec3(.13,.14,.075)*(gain-.73)*2.;
      // Zone tints in the Blood inspector. The hopper stays gold.
      if(zoneColors && mat>1) {
        vec3 tint=vec3(1.,.49,.29);
        if(mat==3) tint=vec3(.33,.85,1.);
        if(mat==4) tint=vec3(.75,.60,1.);
        if(mat==5) tint=vec3(1.,.49,.65);
        if(mat==6) tint=vec3(.28,.94,.71);
        sand=tint*(.69+.29*l+.22*gain)+.43*glint(n,vec3(-.38,-.47,.82),7.);
      }
      pixel=vec4(sand*alpha,alpha);
    }else{
      vec3 enamel=vec3(.36,.008,.004)+vec3(.64,.059,.015)*max(0.,l+.19);
      enamel+=vec3(.29,.057,.014)*bell(r-.89,.12);
      enamel+=vec3(.13,.015,.0)*bell(st.y+.38,.32);
      enamel+=vec3(1.,.92,.80)*glint(n,vec3(-.31,-.53,.82),67.);
      enamel+=vec3(.97,.77,.59)*glint(n,vec3(.65,-.44,.60),160.);
      enamel+=vec3(.63,.12,.03)*glint(n,vec3(.06,.9,.32),25.);
      float sh=.7*max(0.,1.-length(st-vec2(.06,.33))*.7)*(1.-alpha);
      pixel=vec4(enamel*alpha,alpha+sh);
    }
    return;
  }
  float d=field(local,kind);
  float alpha=clamp(.5-d/aa,0.,1.);
  float shadow=0.;
  float side=0.;
  float relief=trim.w;
  if(relief>0. && alpha<1.){
    float sd=field(local-unrotate(vec2(.55,1.)*relief),kind);
    side=clamp(.5-sd/aa,0.,1.)*(1.-alpha);
    float sd2=field(local-unrotate(vec2(.52,1.65)*relief),kind);
    shadow=.67*(1.-smoothstep(-.5,relief*1.7+1.,sd2))*(1.-alpha-side);
  }
  if(alpha+side<.001){pixel=vec4(0.,0.,0.,shadow);return;}
  vec2 grad=vec2(field(local+vec2(.35,0.),kind)-field(local-vec2(.35,0.),kind),
                 field(local+vec2(0.,.35),kind)-field(local-vec2(0.,.35),kind));
  grad=rotate(grad/max(.0001,length(grad)));
  float roll=1.-clamp(-d/max(bevel,.2),0.,1.);
  vec2 bend=vec2(0.);
  if(kind==3 && trim.x>4.) bend=rotate(vec2(.62*st.x,.035*st.y));
  if(kind==1) bend=rotate(st)*.16;
  vec3 n=normalize(vec3(grad*sin(roll*1.41)+bend,cos(roll*1.41)));
  if(bloodTheme){
    vec3 ink=silver(kind,mat,st,n,d,roll,aa);
    pixel=vec4(ink*alpha+vec3(.041)*side,alpha+side+shadow);
    return;
  }
  vec2 tex=local;
  if(halfSize.x<halfSize.y*.6) tex=local.yx;
  float dust=noiseAt(floor(local*1.43))-.5;
  float grain=(noise(tex*vec2(.063,1.65))-.5)*.116+(noise(tex*vec2(.017,.39))-.5)*.063+dust*.09;
  float brush=grain + .04*(noise(tex*.12)-.5);
  vec2 pos=world/vec2(700.,1010.);
  float key=dot(n,normalize(vec3(-.46,-.78,.55)));
  float fill=dot(n,normalize(vec3(.78,-.45,.36)));
  float lum=.33+.60*max(0.,key)+.27*max(0.,fill);
  // Long reflected strips from the studio lights, stationary as parts turn.
  float u=pos.x+.135*pos.y+.27*n.x;
  float v=pos.y-.15*pos.x+.14*n.y;
  float sheen=.30*bell(u-.565,.071)+.25*bell(u-.904,.045)+.20*bell(u-.254,.059)
             +.19*bell(v-.685,.079)+.12*cos(14.*v+4.*u)+.09*sin(26.*u-9.*v);
  float spec=.96*glint(n,vec3(-.29,-.53,.83),55.)+.74*glint(n,vec3(.48,-.38,.86),46.)
            +.52*glint(n,vec3(.68,.54,.62),35.);
  float line=bell(roll-.55,.21)*(.28+.26*key+.23*fill);
  float edgeLight=(.145+.50*max(key,0.)+.18*fill)*bell(d+.65,.56);
  vec3 base=vec3(.877,.590,.267);
  vec3 gleam=vec3(1.,.845,.595);
  if(mat==1){ base=vec3(.24,.261,.305);gleam=vec3(.63,.687,.78); }
  if(mat==2){ base=vec3(.616,.62,.654);gleam=vec3(.92,.94,.99); }
  if(mat==4){ base=vec3(.104,.106,.127);gleam=vec3(.33,.34,.39); }
  if(mat==5) base=vec3(.59,.328,.14);
  if(mat==6) base=vec3(1.,.76,.419);
  if(mat==7){base=vec3(.037,.032,.037);gleam=vec3(.14,.133,.14);}
  vec3 color=base*gain*(lum+sheen+brush*1.28)+gleam*(spec+line+edgeLight)*min(gain,1.);
  if(kind==3 && trim.x>5. && halfSize.y>22.){
    // Vertical reflections on the turned, tapered bucket.
    color *= .67+.32*bell(st.x+.28,.27)+.37*bell(st.x-.78,.075);
    color += vec3(.24,.18,.09)*bell(st.x+.46,.17);
  }
  if(mat==3) {
    float t=local.y+.92*sin(local.x*.031)+noise(local*.044)*5.6 + noise(local*.091)*1.2;
    float fiber=noise(vec2(local.x*.026,t*.86))+.53*noise(vec2(local.x*.065,t*2.3));
    float band=.52+.19*sin(t*.71)+.6*fiber+.47*noise(local*vec2(.014,.17));
    color=vec3(.39,.171,.081)*gain*(lum+sheen+brush)*band+vec3(.58,.32,.185)*(line*.62+spec*.44+edgeLight*.5);
    base=vec3(.23,.1,.04);
  }
  color*=1.-.23*roll*roll;
  pixel=vec4(max(vec3(0.),color)*alpha+base*.24*side,alpha+side+shadow);
}

void main(){
  shade();
  if(int(props.x)!=5) pixel*=structureAlpha;
}
