// Up to 32 zones per side, in screen order: top, right, bottom, left.
struct Palette { colors: array<vec4f,128>, previous:array<vec4f,128>, rim:array<vec4f,1024> }
@group(0) @binding(0) var movie: texture_external;
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var<storage,read_write> history: Palette;

struct Settings { bounds:vec4f, light:vec4f, sides:vec4f, timing:vec4f, shape:vec4f, zones:vec4f }
@group(0) @binding(4) var<uniform> settings: Settings;

// Probe 8 positions on each edge and require agreement on opposite sides.
// This changes the sampling area only. The video is never cropped.
var<workgroup> matte: array<f32,32>;
fn orient(side:u32,along:f32,depth:f32)->vec2f {
  if(side==1u){return vec2f(1.-depth,along);}
  if(side==2u){return vec2f(along,1.-depth);}
  if(side==3u){return vec2f(depth,along);}
  return vec2f(along,depth);
}
fn inset(side:u32)->f32{
  var lo=0.25;
  for(var k=0u;k<8u;k++){lo=min(lo,matte[side*8u+k]);}
  return lo;
}
@compute @workgroup_size(32)
fn sampleEdges(@builtin(local_invocation_index) i:u32) {
  let side = i / 8u;
  var depthFound=0.;
  if(settings.timing.w>0.5){
    for(var d=0u;d<24u;d++){
      let uv=orient(side,0.15+0.1*f32(i%8u),0.005+f32(d)*0.01);
      let c=textureSampleBaseClampToEdge(movie,linearSampler,uv).rgb;
      if(max(c.r,max(c.g,c.b))>0.065){break;}
      depthFound+=0.01;
    }
    if(depthFound>=0.239){depthFound=0.;}
  }
  matte[i]=depthFound;
  workgroupBarrier();
  let across=(side+1u)%4u;
  let offset=min(inset(side),inset((side+2u)%4u));
  let ends=min(inset(across),inset((across+2u)%4u));
  let count=u32(settings.zones.x);
  let parts=max(1u,count/8u);
  let steps=32u/parts;
  var fine:array<vec3f,4>;
  for(var k=0u;k<32u;k++){
    let n=i*32u+k;
    let t=(f32(n%256u)+0.5)/256.;
    let uv=orient(side,mix(ends,1.-ends,t),offset+0.001);
    let pixel=textureSampleBaseClampToEdge(movie,linearSampler,uv);
    history.rim[n]=pixel;
    if(parts>1u){fine[k/steps]+=pixel.rgb;}
  }
  // Subdivide the original lanes while keeping the same total depth sample budget.
  if(i%8u>=count){return;}
  let speed=pow(0.0484,settings.timing.x);
  let limit=vec3f(mix(1.,0.045,settings.timing.y)*speed);
  for(var part=0u;part<parts;part++){
    let zone=(i%8u)*parts+part;
    let index=side*count+zone;
    var rgb=vec3f(0.);
    let columns=steps/4u;
    for(var j=0u;j<steps;j++){
      let along=(f32(zone)+(f32(j%columns)+0.5)/f32(columns))/f32(count);
      let depth=offset+(0.1+f32(j/columns)*0.31)*settings.shape.x;
      let uv=orient(side,mix(ends,1.-ends,along),depth);
      rgb+=textureSampleBaseClampToEdge(movie,linearSampler,uv).rgb;
    }
    let raw=mix(rgb,fine[part],select(0.,0.25,parts>1u))/f32(steps);
    let old=history.colors[index];
    let previous=history.previous[index];
    let reset=settings.zones.y>0.5 || old.a==0.;
    let blended=mix(raw,previous.rgb,0.5*settings.timing.z*previous.a);
    history.previous[index]=vec4f(raw,1.);
    let delta=clamp((blended-old.rgb)*speed,-limit,limit);
    history.colors[index]=vec4f(select(old.rgb+delta,raw,reset),1.);
  }
}

@vertex fn quad(@builtin(vertex_index) i:u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i<<1u)&2u),f32(i&2u))*2.-1.,0.,1.);
}
@group(0) @binding(3) var<storage,read> palette: Palette;

fn sampleColor(base:u32,t:f32) -> vec3f {
  let count=settings.zones.x;
  let p=clamp(t*count-0.5,0.,count-1.);
  let i = u32(p);
  return mix(palette.colors[base+i].rgb,palette.colors[base+min(u32(count)-1u,i+1u)].rgb,smoothstep(0.,1.,fract(p)));
}
fn edge(base:u32,t:f32) -> vec3f {
  let radius=settings.light.w*min(0.25,1./settings.zones.x);
  let near=sampleColor(base,t-radius)+sampleColor(base,t+radius);
  let far=sampleColor(base,t-2.*radius)+sampleColor(base,t+2.*radius);
  return (sampleColor(base,t)*6.+near*4.+far)/16.;
}
fn rim(side:u32,t:f32)->vec3f {
  let p=clamp(t*256.-0.5,0.,255.);
  let i=side*256u+u32(p);
  return mix(palette.rim[i].rgb,palette.rim[min(i+1u,side*256u+255u)].rgb,fract(p));
}
@fragment fn glow(@builtin(position) pos:vec4f) -> @location(0) vec4f {
  let p=pos.xy-settings.bounds.xy;
  let size=settings.bounds.zw;
  let outside=max(-p,p-size);
  if(all(outside<=vec2f(-1.5))){return vec4f(0.);}
  let uv=p/size;
  let count=u32(settings.zones.x);
  let h=edge(select(0u,2u*count,uv.y>0.5),uv.x);
  let v=edge(select(3u*count,count,uv.x>0.5),uv.y);
  let gap=length(max(outside,vec2f(0.)));
  let corner=max(0.25,min(gap*0.6,size.y*0.03));
  let blend=smoothstep(-corner,corner,outside.x-outside.y);
  let sides=settings.sides;
  let weight=mix(select(sides.x,sides.z,uv.y>0.5),select(sides.w,sides.y,uv.x>0.5),blend);
  let exact=mix(rim(select(0u,2u,uv.y>0.5),uv.x),rim(select(3u,1u,uv.x>0.5),uv.y),blend);
  let fade=smoothstep(0.,max(3.,size.y*0.115*settings.light.z),gap);
  let color=mix(h,v,blend);
  let gray=dot(color,vec3f(0.2126,0.7152,0.0722));
  let adjusted=clamp((mix(vec3f(gray),color,settings.light.y)-0.5)*settings.shape.w+0.5,vec3f(0.),vec3f(1.));
  let falloff=max(1.,size.y*0.17)*settings.light.z;
  let distance=max(0.,length(max(outside,vec2f(0.)))/falloff-2.*settings.shape.y);
  // Color controls affect the halo progressively. Preserve the source at the join.
  let rgb=mix(exact,adjusted,fade);
  let alpha=weight*mix(min(1.,settings.light.x),min(1.,settings.light.x*0.56*exp(-pow(distance,settings.shape.z))),fade);
  return vec4f(rgb*alpha,alpha);
}
