// Flat storage keys let separate popup windows change different controls independently.
declare const browser: any;
const lightDefaults={
  brightness:100, saturation:100, spread:100, blur:40, smoothing:15, fps:60,
  top:true, right:true, bottom:true, left:true, theme:true, themeRate:15, intensity:100,
  edgeSize:8, fadeStart:0, fadeCurve:100, contrast:100, flicker:20, blending:0,
  zones:32,layers:2,resolution:25, fullscreenGlow:false, energy:false, bars:false, themeSaturation:100, themeBrightness:100
};
type LightOptions=typeof lightDefaults;
type LightKey=keyof LightOptions;
const lightLimits={
  brightness:[0,180], saturation:[0,200], spread:[10,250], blur:[0,100],
  smoothing:[0,100], fps:[5,60], intensity:[0,150],
  edgeSize:[1,30], fadeStart:[0,90], fadeCurve:[25,300], contrast:[0,200],
  flicker:[0,100], blending:[0,100], zones:[12,256],layers:[1,4],resolution:[10,100],
  themeRate:[15,30], themeSaturation:[0,200], themeBrightness:[20,150]
};
function normalizeLight(input:Partial<LightOptions>):LightOptions {
  const result={...lightDefaults};
  for(const name of Object.keys(result) as LightKey[]){
    const value=input[name];
    if(typeof value!==typeof result[name]) continue;
    if(typeof value==="boolean") Object.assign(result,{[name]:value});
    else if(typeof value==="number" && Number.isFinite(value)){
      if(name==="themeRate" && value!==15 && value!==30) continue;
      if(name==="layers" && ![1,2,3,4].includes(value)) continue;
      if(name==="zones" && ![12,16,32,64,128,256].includes(value)) continue;
      const [min,max]=lightLimits[name as keyof typeof lightLimits];
      Object.assign(result,{[name]:Math.max(min,Math.min(max,Math.round(value)))});
    }
  }
  return result;
}
async function observeLight(update:(settings:LightOptions)=>void){
  let data={...lightDefaults};
  const touched=new Set<string>();
  browser.storage.local.onChanged.addListener((changes:Record<string,{newValue?:unknown}>)=>{
    if(!Object.keys(changes).some(key=>Object.hasOwn(lightDefaults,key))) return;
    for(const [name,change] of Object.entries(changes)){
      if(!Object.hasOwn(lightDefaults,name)) continue;
      touched.add(name);
      Object.assign(data,{[name]:change.newValue});
    }
    update(normalizeLight(data));
  });
  const saved=await browser.storage.local.get(lightDefaults);
  for(const name of touched) delete saved[name];
  data=normalizeLight({...data,...saved});
  // Consumers compare snapshots to decide when a paused video needs a fresh sample.
  update({...data});
}
