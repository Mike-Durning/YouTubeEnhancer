(() => {
  const get=(id:string)=>document.getElementById(id)!;
  const controls=get("controls") as HTMLFieldSetElement;
  const reset=get("reset") as HTMLButtonElement;
  const status=get("status");
  const ranges={brightness:"Brightness",saturation:"Saturation",spread:"Spread",
    blur:"Blur",smoothing:"Smoothing",fps:"Frame rate",intensity:"Intensity",
    edgeSize:"Edge size",fadeStart:"Fade start",fadeCurve:"Fade curve",contrast:"Contrast",
    flicker:"Flicker reduction",blending:"Frame blending",resolution:"Render resolution",
    themeSaturation:"Saturation",themeBrightness:"Brightness"};
  const sides={top:"north",right:"east",bottom:"south",left:"west"};
  for(const [id,name] of Object.entries(ranges)){
    const [min,max]=lightLimits[id as keyof typeof ranges];
    const label=document.createElement("label");
    label.innerHTML=`<span class="caption">${name}<span class="value" id="${id}-value"></span></span>
      <input type="range" id="${id}" min="${min}" max="${max}" aria-label="${name}">`;
    const group=id==="intensity"?"tint":id.startsWith("theme")?"chrome":id==="resolution"?"quality":
      ["edgeSize","fadeStart","fadeCurve","contrast","flicker","blending"].includes(id)?"detail":"levels";
    if(group==="chrome") label.querySelector("input")!.setAttribute("aria-label","Theme "+name);
    get(group).append(label);
  }
  for(const id of Object.keys(sides)){
    const label=document.createElement("label");
    label.innerHTML=`<input type="checkbox" id="${id}"><span>${id[0].toUpperCase()+id.slice(1)}</span>`;
    get("sides").append(label);
  }
  let options={...lightDefaults};
  function render(next:LightOptions){
    options=next;
    for(const key of Object.keys(next) as LightKey[]){
      const input=get(key) as HTMLInputElement;
      const value=next[key];
      if(typeof value==="boolean") input.checked=value;
      else {
        input.value=String(value);
        if(key==="layers" || key==="themeRate") continue;
        if(key==="zones"){
          get("zoneHint").textContent=(value/4)+" per edge · Page glow and Firefox theme";
          continue;
        }
        const display=value+(key==="fps"?" fps":"%");
        input.setAttribute("aria-valuetext",display);
        get(key+"-value").textContent=display;
      }
    }
    for(const id of ["intensity","themeRate","themeSaturation","themeBrightness"]) (get(id) as HTMLInputElement).disabled=!next.theme;
    for(const [key,id] of Object.entries(sides)) get(id).hidden=!next[key as LightKey];
    get("rateHint").textContent=!next.theme?"Enable Browser theme in Basic to compare rates.":
      next.fps<next.themeRate?"Glow is capped at "+next.fps+" fps. Raise Frame rate in Basic to try "+next.themeRate+" Hz.":
      "30 Hz can use more CPU. Unchanged colors skip updates.";
    if(!next.theme) get("themeActivity").hidden=true;
    get("theme").closest("label")!.title="Uses Firefox’s default theme";
    document.querySelector<HTMLElement>(".scene")!.style.filter=`contrast(${next.contrast}%)`;
    const count=next.zones/4;
    const sample=Array.from({length:count},(_,i)=>{
      const t=(i+.5)/count;
      return "hsl("+Math.round(229+146*t)+" 85% "+Math.round(65+12*Math.cos(t*12))+"%) "+(100*t)+"%";
    });
    const north=get("north");
    north.style.background="linear-gradient(90deg,"+sample.join(",")+")";
    north.style.boxShadow=Array.from({length:next.layers-1},(_,i)=>
      "0 -"+(i+1)*3+"px 5px hsla("+(245+20*i)+",85%,65%,0.55)").join(",");
    const style=document.documentElement.style;
    style.setProperty("--power",String(next.brightness/180));
    style.setProperty("--sat",next.saturation+"%");
    style.setProperty("--blur",(3+next.blur*.21)+"px");
    style.setProperty("--reach",(next.spread*.105)+"px");
  }
  let revision=0;
  function feedback(text:string,error=false){
    status.textContent=text;
    status.classList.toggle("error",error);
  }
  async function save(patch:Partial<LightOptions>){
    const stamp=++revision;
    render({...options,...patch});
    feedback("Saving…");
    try {
      await browser.storage.local.set(patch);
      if(stamp===revision) feedback("Saved");
    } catch {
      if(stamp===revision) feedback("Save failed · retry the change",true);
    }
  }
  const presets=get("presets") as HTMLSelectElement;
  const store=get("store") as HTMLButtonElement;
  const remove=get("remove") as HTMLButtonElement;
  const name=get("name") as HTMLInputElement;
  type Preset={name:string; settings:LightOptions};
  let bank:Preset[]=[];
  let confirmed="";
  function cancelDelete(){
    confirmed="";
    remove.textContent="Delete";
  }
  function refresh(selected=""){
    cancelDelete();
    presets.length=1;
    for(const item of bank) presets.add(new Option(item.name,item.name));
    presets.value=selected;
    remove.disabled=!selected;
  }
  async function persist(next:Preset[],selected:string){
    try {
      await browser.storage.local.set({presets:next});
      bank=next;
      refresh(selected);
      get("cancel").click();
      feedback("Presets saved");
    } catch {feedback("Could not save presets",true)}
  }
  presets.onchange=()=>{
    cancelDelete();
    const entry=bank.find(item=>item.name===presets.value);
    remove.disabled=!entry;
    if(entry) save(normalizeLight(entry.settings));
  };
  store.onclick=()=>{
    get("naming").hidden=false;
    store.parentElement!.hidden=true;
    name.value="";
    name.focus();
  };
  get("cancel").onclick=()=>{
    get("naming").hidden=true;
    store.parentElement!.hidden=false;
  };
  get("naming").onsubmit=event=>{
    event.preventDefault();
    const label=name.value.trim();
    if(!label || bank.some(item=>item.name===label)) return feedback("Enter a unique preset name",true);
    persist([...bank,{name:label,settings:{...options}}],label);
  };
  remove.onclick=()=>{
    if(confirmed!==presets.value){
      confirmed=presets.value;
      remove.textContent="Confirm";
      setTimeout(cancelDelete,3500);
      return;
    }
    persist(bank.filter(p=>p.name!==presets.value),"");
  };
  let timer=0;
  async function stats(){
    const activity=get("themeActivity");
    let measured="";
    let text="Open a YouTube video for live statistics";
    try {
      const [tab]=await browser.tabs.query({active:true,currentWindow:true});
      const data=await browser.tabs.sendMessage(tab.id,"light-stats");
      if(data?.width) text=[data.paused?"Paused":data.fps+" glow fps",data.width+" × "+data.height+" px",
        data.zones+" × "+data.layers,data.saving?"Power saving":"WebGPU"].join("  ·  ");
      else if(data?.available===false) text="WebGPU lighting unavailable";
      if(data?.width && options.theme){
        const count=await browser.runtime.sendMessage({type:"theme-stats",windowId:tab.windowId,tabId:tab.id});
        if(typeof count==="number") measured=count+" theme updates in the last second";
      }
    } catch {}
    activity.hidden=!measured || !options.theme;
    activity.textContent=measured;
    get("stats").textContent=text;
  }
  for(const id of ["basic","advanced"]) get(id+"Tab").onclick=()=>{
    for(const tab of ["basic","advanced"]){
      get(tab).hidden=tab!==id;
      get(tab+"Tab").setAttribute("aria-pressed",String(tab===id));
    }
    clearInterval(timer);
    if(id==="advanced"){stats();timer=window.setInterval(stats,1000)}
  };
  controls.addEventListener("input",event=>{
    const input=event.target as HTMLInputElement;
    refresh();
    save({[input.id]:input.type==="checkbox"?input.checked:Number(input.value)});
  });
  reset.addEventListener("click",()=>{refresh();save({...lightDefaults})});
  browser.storage.local.get({...lightDefaults,presets:[]}).then((saved:LightOptions & {presets:Preset[]})=>{
    bank=Array.isArray(saved.presets)?saved.presets:[];
    refresh();
    store.disabled=false;
    render(normalizeLight(saved));
    controls.disabled=reset.disabled=false;
    feedback("Changes save automatically");
  }).catch(()=>feedback("Reopen to retry loading settings",true));
})();
