export const vertex = /* glsl */ `
attribute vec4 sourcePose, targetPose;
attribute vec3 traits;
uniform float travel, clockTime, phase, density;
uniform vec2 cursor, viewAngles;
varying vec3 metal;
varying vec2 edge;
varying float kind;
mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
void main(){
  float role=floor(traits.x),grain=fract(traits.x);
  float sizeFactor=1.;
  float delay=.12*traits.y+.10*clamp((sourcePose.y+1.)*.5,0.,1.);
  float t=smoothstep(delay,.84+delay*.55,travel);
  float chapter=floor(phase);
  vec3 p;
  if(chapter>=3. && chapter<=5.){
    // Custodians remain fixed while the request approaches the first rim.
    // Once confirmed, the left and right shares enter on opposing arcs.
    float distanceMoved=length(targetPose.xyz-sourcePose.xyz);
    float lateral=sign(sourcePose.x);
    float delayIn=mix(.05,.29,step(0.,lateral))+.23*traits.y;
    if(chapter==3. && role==8.)t=smoothstep(.18,.79,travel);
    if(chapter==4.){
      t=smoothstep(.08+.22*delayIn,.53+.13*delayIn,travel);
      if(role==7.)t=smoothstep(.60,.80,travel);
      if(role==5.)t=smoothstep(.82+.05*traits.y,.98,travel);
    }
    p=mix(sourcePose.xyz,targetPose.xyz,t);
    float arc=sin(t*3.14159)*min(1.,distanceMoved);
    p.y+=arc*(chapter==4.?.27*lateral:.085);
    p.z+=arc*.32;
    if(chapter==3. && role==8.)p.z+=arc*.55;
    if(chapter==4. && role<2.)p.y+=arc*.15*sin(6.*t+sourcePose.y);
    if(chapter==5. && role==6.)p.yz=turn(arc*.40)*p.yz;

  }else if(chapter==6.){
    // The marked lamina travels through the transverse exit only after
    // completion. Commitments assemble in the following half of the shot.
    float marked=float(role==7. || role==5.);
    t=smoothstep(.59+delay,.98,travel);
    p=mix(sourcePose.xyz,targetPose.xyz,t);
    p.x+=marked*(1.-t)*smoothstep(.11,.31,travel)*1.35;
    // Delivery leaves frame. Only the commitment filaments connect to the
    // new archive. Reintroduce the remaining identities after they settle.
    float retire=mix(smoothstep(.28,.56,travel),smoothstep(.31,.49,travel),marked);
    if(role!=9.) sizeFactor=1.-retire+smoothstep(.91,.99,travel);
    // The receipt alone leads into the commitment ledger.
    if(role==9.)p=mix(sourcePose.xyz,targetPose.xyz,smoothstep(.34,.84,travel));
  }else {
    if(chapter==7.) t=smoothstep(.13*traits.y+.2*step(0.,targetPose.x),.95,travel);
    p=mix(sourcePose.xyz,targetPose.xyz,t);
    float arc=sin(t*3.14159);
    if(chapter==0.)p.y+=arc*.24*targetPose.x;
    if(chapter==1.)p.yz=turn(arc*.49*sourcePose.x)*p.yz;
    if(chapter==7.){
      float candidate=1.-step(0.,targetPose.x);
      p.x+=candidate*.57*sin(t*3.14159);
      // Advect neighbours along the same curl of a scalar wave. Missing
      // candidate sectors stay open when the surviving tracks settle.
      vec2 flow=vec2(cos(3.*p.y+t),-cos(3.*p.x-t));
      p.xy+=arc*.11*flow;
      p.z+=arc*.27*(1.-grain);
    }
    if(chapter==8.)p.xy=turn(-arc*.36)*p.xy;
    p.z+=arc*(.06+.12*grain);
  }
  // Loose grains retain their own orbits outside the focal surface.
  float dust=step(.977,traits.y);
  p+=dust*vec3(cos(90.*traits.z),sin(90.*traits.z),grain-.5)*(.14+grain*.39);
  // A sparse rear layer uses the existing loose grains as a depth reference.
  float farField=step(.991,traits.y);
  p.z-=farField*.69;
  float delta=mod(targetPose.w-sourcePose.w+1.570796,3.141593)-1.570796;
  float angle=sourcePose.w+delta*t;
  vec2 local=position.xy;
  local*=vec2(.018+.024*grain,.004+.008*traits.y)*density*(1.-.42*dust);
  mat2 tangent=turn(angle);
  p.xy+=tangent*local*sizeFactor;
  p.xz=turn(viewAngles.x+.055*sin(clockTime*.21)+cursor.x*.065)*p.xz;
  p.yz=turn(viewAngles.y+cursor.y*.045)*p.yz;
  p.xy=turn(-.19)*p.xy;
  float light=clamp(.43+.27*p.x+.34*p.y+.32*p.z+.2*sin(p.y*7.+p.x*6.),0.,1.);
  vec3 patina=vec3(.37,.54,.52), bronze=vec3(.59,.43,.27),gold=vec3(.88,.77,.59);
  metal=mix(mix(patina,bronze,smoothstep(-.54,.11,p.x+.25*p.y+.08*sin(p.y*8.))),gold,light*.82);
  metal*=mix(.67,1.18,traits.z)*(.85+.37*p.z)*(1.-.42*dust)*(1.-.23*farField);
  float processing=smoothstep(4.,5.,phase)*(1.-smoothstep(6.,7.,phase));
  metal*=1.-processing*.40*float(role==3. || role==4.);
  metal=mix(metal,vec3(.75,.82,.76),processing*.64*float(role==5.));
  // Grazing light picks up the front cut of a flake. Recessed ribs keep
  // the same alloy hue but lose contrast with distance.
  float cut=abs(dot(tangent[0],vec2(.8,.6)));
  metal*=mix(.88,1.015,cut)*mix(.90,1.,smoothstep(-.5,.20,p.z));
  float entry=smoothstep(3.86,3.97,phase)*(1.-smoothstep(4.18,4.48,phase))*float(role==8.);
  float receipt=smoothstep(5.86,5.97,phase)*(1.-smoothstep(6.30,6.54,phase))*float(role==9.);
  metal=mix(metal,vec3(.67,.73,.64),.62*(entry+receipt));
  float archive=smoothstep(6.64,6.96,phase)*(1.-smoothstep(7.18,7.63,phase));
  metal+=archive*vec3(.13,.15,.13)*(.35+.65*cut);
  edge=uv;kind=grain;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
export const fragment = /* glsl */ `
varying vec3 metal;
varying vec2 edge;
varying float kind;
void main(){
  float border=min(min(edge.x,edge.y),1.-edge.x-edge.y);
  float wire=1.-smoothstep(.01,.13,border);
  float coverage=mix(.72,1.,wire);
  if(kind>.72) coverage=mix(.26,1.,wire);
  gl_FragColor=vec4(metal*coverage,1.);
}`;
