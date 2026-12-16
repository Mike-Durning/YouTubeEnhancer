// Up to 64 zones per side, in screen order: top, right, bottom, left.
struct Palette { // The compact composite comes first for bounded theme and energy readback.
  composite:array<vec4f,256>, colors:array<vec4f,1024>, previous:array<vec4f,1024>, rim:array<vec4f,1024> }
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
fn magnitude(v:vec3f)->f32 {
  let d=abs(v);
  return max(d.x,max(d.y,d.z));
}
// Compare consecutive raw samples with the displayed color. A large luminance
// excursion must persist for a second sample before it gets the fast cut path.
fn filtered(index:u32,raw:vec3f)->vec3f {
  let old=history.colors[index];
  let prev=history.previous[index];
  let dt=settings.zones.w;
  let delta=raw-old.rgb;
  let change=magnitude(delta);
  let stable=magnitude(raw-prev.rgb)<0.16;
  let confirmed=change>0.28 && stable;
  let flicker=settings.timing.y;
  let jump=abs(dot(delta,vec3f(0.2126,0.7152,0.0722)));
  let suspect=jump>0.32 && !stable && prev.a<=1. && flicker>0.;
  let reset=settings.zones.y>0.5 || old.a==0.;
  history.previous[index]=vec4f(raw,select(1.,2.,suspect && !reset));
  if(reset){return raw;}
  let blend=select(0.5*settings.timing.z,0.,prev.a>1.);
  let desired=mix(raw,prev.rgb,blend);
  let smoothing=settings.timing.x;
  let tau=1.+smoothing*(95.+260.*smoothing);
  let motion=smoothstep(0.035,0.33,change);
  let fast=select(1.-0.7*motion,0.12,confirmed);
  let alpha=1.-exp(-dt/(tau*fast));
  let limit=mix(1.,0.035,flicker)*dt/16.667;
  let adjustment=clamp((desired-old.rgb)*alpha,vec3f(-limit),vec3f(limit));
  if(suspect){return old.rgb+adjustment*(1.-0.95*min(1.,flicker*5.));}
  return old.rgb+adjustment;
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
  var fine:array<vec3f,8>;
  for(var k=0u;k<32u;k++){
    let n=i*32u+k;
    let t=(f32(n%256u)+0.5)/256.;
    let uv=orient(side,mix(ends,1.-ends,t),offset+0.001);
    let pixel=textureSampleBaseClampToEdge(movie,linearSampler,uv);
    // Retain exact spatial detail, but damp isolated bright/dark rim impulses too.
    let last=history.rim[n];
    let jump=abs(dot(pixel.rgb-last.rgb,vec3f(0.2126,0.7152,0.0722)));
    let hold=last.a==1. && settings.zones.y==0. && jump>0.32 && settings.timing.y>0.;
    let rimColor=mix(pixel.rgb,last.rgb,select(0.,0.95*min(1.,settings.timing.y*5.),hold));
    history.rim[n]=vec4f(rimColor,select(1.,2.,hold));
    if(parts>1u){fine[k/steps]+=pixel.rgb;}
  }
  // Subdivide the original lanes while keeping the same total depth sample budget.
  if(i%8u>=count){return;}
  let layers=u32(settings.zones.z);
  for(var part=0u;part<parts;part++){
    let zone=(i%8u)*parts+part;
    let zoneIndex=side*count+zone;
    let columns=steps/4u;
    // Split the edge-size strip into equal depth bands. Three bands use
    // two rows each, the other modes use four rows in total.
    let rows=(4u+layers-1u)/layers;
    var composite=vec3f(0.);
    var total=0.;
    for(var layer=0u;layer<layers;layer++){
      let index=layer*4u*count+zoneIndex;
      var rgb=vec3f(0.);
      for(var j=0u;j<columns*rows;j++){
        let along=(f32(zone)+(f32(j%columns)+0.5)/f32(columns))/f32(count);
        let depth=(f32(layer)+(f32(j/columns)+0.5)/f32(rows))/f32(layers);
        let uv=orient(side,mix(ends,1.-ends,along),offset+depth*settings.shape.x);
        rgb+=textureSampleBaseClampToEdge(movie,linearSampler,uv).rgb;
      }
      let raw=mix(rgb/f32(columns*rows),fine[part]/f32(steps),select(0.,0.25,parts>1u && layer==0u));
      let color=filtered(index,raw);
      history.colors[index]=vec4f(color,1.);
      let weight=f32(layers-layer);
      composite+=color*weight;
      total+=weight;
    }
    history.composite[zoneIndex]=vec4f(composite/total,1.);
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
// Only the neighboring pair contributes at each distance from the picture.
fn layered(base:u32,t:f32,depth:f32)->vec3f {
  let level=depth*(settings.zones.z-1.);
  let stride=4u*u32(settings.zones.x);
  let start=base+u32(level)*stride;
  let inner=edge(start,t);
  if(fract(level)==0.){return inner;}
  return mix(inner,edge(start+stride,t),smoothstep(0.,1.,fract(level)));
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
  let gap=length(max(outside,vec2f(0.)));
  let depth=clamp(gap/max(4.,size.y*0.16*settings.light.z),0.,1.);
  let h=layered(select(0u,2u*count,uv.y>0.5),uv.x,depth);
  let v=layered(select(3u*count,count,uv.x>0.5),uv.y,depth);
  let corner=max(0.25,min(gap*0.6,size.y*0.03));
  let blend=smoothstep(-corner,corner,outside.x-outside.y);
  let sides=settings.sides;
  let weight=mix(select(sides.x,sides.z,uv.y>0.5),select(sides.w,sides.y,uv.x>0.5),blend);
  let exact=mix(rim(select(0u,2u,uv.y>0.5),uv.x),rim(select(3u,1u,uv.x>0.5),uv.y),blend);
  let fade=smoothstep(0.,max(3.,size.y*(0.115/settings.zones.z)*settings.light.z),gap);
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
