// The background alone may override a window theme. Never write a global theme.
(() => {
  type Lease = {windowId:number;tabId:number;port:any;closed:boolean;gradient?:string;writes:number[]};
  const leases=new Map<number,Lease>();
  let queue=Promise.resolve();
  const enqueue=(fn:()=>Promise<void>)=>{
    queue=queue.then(fn).catch(error=>console.warn("Window tint unavailable",error));
  };
  const initial=(theme:any)=>theme.colors===null && theme.images===null && theme.properties===null;
  type Palette={rgb:number[];brightness:number;bounds:number[]};
  const gradient=(theme:any)=>JSON.stringify([theme?.images?.theme_frame?.["linear-gradient"],
    theme?.images?.additional_backgrounds?.[0]?.["linear-gradient"]]);
  function release(lease:Lease){
    if(lease.closed) return;
    lease.closed=true;
    if(leases.get(lease.windowId)===lease) leases.delete(lease.windowId);
    lease.port.disconnect();
    enqueue(async()=>{
      if(!lease.gradient) return;
      const actual=await browser.theme.getCurrent(lease.windowId);
      if(gradient(actual)===lease.gradient) await browser.theme.reset(lease.windowId);
    });
  }

  // Preserve RGB ratios. Only dim colors that would lose contrast with white.
  function stopColor(rgb:number[],brightness:number) {
    const linear=(v:number)=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;
    const readable=(scale:number)=>{
      const [r,g,b]=rgb.map(v=>linear(Math.round(v*scale*255)/255));
      return 1.05/(0.05+0.2126*r+0.7152*g+0.0722*b)>=4.6;
    };
    let scale=Math.min(brightness/100,1/Math.max(...rgb));
    if(!readable(scale)){
      let lo=0,hi=scale;
      for(let i=0;i<12;i++){
        const mid=(lo+hi)/2;
        if(readable(mid)) lo=mid;
        else hi=mid;
      }
      scale=lo;
    }
    return "#"+rgb.map(v=>Math.round(v*scale*255).toString(16).padStart(2,"0")).join("");
  }
  function layers({rgb,brightness,bounds}:Palette,width:number,height:number){
    const n=rgb.length/6;
    const stops:string[]=[];
    for(let i=0;i<rgb.length;i+=3) stops.push(stopColor(rgb.slice(i,i+3),brightness));
    const [x,w,y,h]=bounds;
    const line=(start:number,offset:number,length:number)=>stops.slice(start,start+n)
      .map((color,i)=>color+" "+((offset+length*(i+.5)/n)*100).toFixed(2)+"%").join(", ");
    // Nightly paints both surfaces on one background. Fade the top layer out
    // at the content boundary to expose the vertical layer underneath.
    const end=(width*100).toFixed(2);
    const across="90deg, "+line(0,x*width,w*width)+", "+stops[n-1]+" "+end+"%, transparent "+(width*100+Math.min(2,50*(1-width))).toFixed(2)+"%";
    const down="180deg, "+line(n,1-height+y*height,h*height);
    return {images:{theme_frame:{"linear-gradient":across},additional_backgrounds:[{"linear-gradient":down}]},
      top:stops[Math.floor(n/2)],right:stops[n+Math.floor(n/2)]};
  }
  async function tint(lease:Lease,values:Palette){
    if(lease.closed) return;
    const {windowId,tabId}=lease;
    const [tab]=await browser.tabs.query({windowId,active:true});
    const actual=await browser.theme.getCurrent(windowId);
    if(lease.closed) return;
    if(tab?.id!==tabId ||
       (lease.gradient ? gradient(actual)!==lease.gradient : !initial(actual))) {
      return release(lease);
    }
    const win=await browser.windows.get(windowId);
    if(lease.closed) return;
    const width=Math.min(1,tab.width/win.width),height=Math.min(1,tab.height/win.height);
    if(!(width>0 && height>0)) return;
    const {images,top,right}=layers(values,width,height);
    const next=gradient({images});
    if(next===lease.gradient) return;
    const previous=lease.gradient;
    lease.gradient=next;
    try {
      await browser.theme.update(windowId,{
        images,
        colors:{frame:top,frame_inactive:top,tab_background_text:"#ffffff",toolbar:top,toolbar_text:"#ffffff",
          icons:"#ffffff",sidebar:right,sidebar_text:"#ffffff",tab_selected:"#252532",
          tab_text:"#ffffff",
          // Let the toolbar gradient show through until the field expands over page content.
          toolbar_field:"rgba(0,0,0,0.12)",toolbar_field_border:"rgba(255,255,255,0.10)",
          toolbar_field_text:"#ffffff",toolbar_field_focus:top,toolbar_field_text_focus:"#ffffff",
          toolbar_field_border_focus:"#ffffff"}
      });
      const now=Date.now();
      lease.writes.push(now);
      while(lease.writes[0]<=now-1000) lease.writes.shift();
    } catch(error){
      lease.gradient=previous;
      release(lease);
      throw error;
    }
  }

  // Advanced polls completed Firefox writes, excluding skipped or coalesced palettes.
  browser.runtime.onMessage.addListener((message:any)=>{
    if(message?.type!=="theme-stats") return;
    const lease=leases.get(message.windowId);
    if(!lease || lease.tabId!==message.tabId) return Promise.resolve(null);
    const cutoff=Date.now()-1000;
    return Promise.resolve(lease.writes.filter(time=>time>cutoff).length);
  });

  browser.runtime.onConnect.addListener((port:any)=>{
    const tab=port.sender?.tab;
    if(port.name!=="video-edges" || !tab || port.sender.frameId!==0) return;
    const old=leases.get(tab.windowId);
    if(old) release(old);
    const lease:Lease={windowId:tab.windowId,tabId:tab.id,port,closed:false,writes:[]};
    leases.set(tab.windowId,lease);
    port.onDisconnect.addListener(()=>release(lease));
    // While Firefox is applying a theme, retain only the most recent pending colors.
    let latest:Palette|undefined;
    port.onMessage.addListener((data:Palette)=>{
      if(!data) return;
      const {rgb,brightness,bounds}=data;
      if(Array.isArray(rgb) && [18,24,48,96,192,384].includes(rgb.length) &&
         Number.isFinite(brightness) && brightness>=20 && brightness<=150 &&
         Array.isArray(bounds) && bounds.length===4 && bounds.every(x=>Number.isFinite(x)&&Math.abs(x)<=4) &&
         rgb.every(x=>Number.isFinite(x)&&x>=0&&x<=1.5)){
        if(!latest) enqueue(async()=>{
          const frame=latest!;
          latest=undefined;
          await tint(lease,frame);
        });
        latest=data;
      }
    });
  });
  browser.tabs.onActivated.addListener(({windowId,tabId})=>{
    const lease=leases.get(windowId);
    if(lease && lease.tabId!==tabId) release(lease);
  });
  browser.tabs.onRemoved.addListener((id:number)=>{
    for(const lease of leases.values()) if(lease.tabId===id) release(lease);
  });
  browser.theme.onUpdated.addListener(({windowId,theme})=>{
    for(const lease of leases.values()){
      if(windowId!==undefined && windowId!==lease.windowId) continue;
      if(!lease.gradient || gradient(theme)===lease.gradient) continue;
      // A user-selected global theme takes precedence over our local override.
      release(lease);
    }
  });
})();
