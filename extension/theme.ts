// The background alone may override a window theme. Never write a global theme.
(() => {
  type Lease = {windowId:number;tabId:number;port:any;closed:boolean;gradient?:string};
  const leases=new Map<number,Lease>();
  let queue=Promise.resolve();
  const enqueue=(fn:()=>Promise<void>)=>{
    queue=queue.then(fn).catch(error=>console.warn("Window tint unavailable",error));
  };
  const initial=(theme:any)=>theme.colors===null && theme.images===null && theme.properties===null;
  const gradient=(theme:any)=>theme?.images?.theme_frame?.["linear-gradient"];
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

  // Darken both stops so white text and controls remain readable.
  function stopColor(rgb:number[],brightness:number) {
    return "#"+rgb.map(value=>Math.min(101,Math.round((21+value*66)*brightness/100)).toString(16).padStart(2,"0")).join("");
  }
  async function tint(lease:Lease,values:number[]){
    if(lease.closed) return;
    const {windowId,tabId}=lease;
    const [tab]=await browser.tabs.query({windowId,active:true});
    const actual=await browser.theme.getCurrent(windowId);
    if(lease.closed) return;
    if(tab?.id!==tabId ||
       (lease.gradient ? gradient(actual)!==lease.gradient : !initial(actual))) {
      return release(lease);
    }
    const top=stopColor(values.slice(0,3),values[6]), right=stopColor(values.slice(3,6),values[6]);
    const next="108deg, "+top+" 38%, "+right+" 94%";
    if(next===lease.gradient) return;
    const previous=lease.gradient;
    lease.gradient=next;
    try {
      await browser.theme.update(windowId,{
        images:{theme_frame:{"linear-gradient":next}},
        colors:{frame:top,frame_inactive:top,tab_background_text:"#ffffff",toolbar:top,toolbar_text:"#ffffff",
          icons:"#ffffff",sidebar:right,sidebar_text:"#ffffff",tab_selected:"#252532",
          tab_text:"#ffffff",toolbar_field:"#191922",toolbar_field_text:"#ffffff"}
      });
    } catch(error){
      lease.gradient=previous;
      release(lease);
      throw error;
    }
  }

  browser.runtime.onConnect.addListener((port:any)=>{
    const tab=port.sender?.tab;
    if(port.name!=="video-edges" || !tab || port.sender.frameId!==0) return;
    const old=leases.get(tab.windowId);
    if(old) release(old);
    const lease:Lease={windowId:tab.windowId,tabId:tab.id,port,closed:false};
    leases.set(tab.windowId,lease);
    port.onDisconnect.addListener(()=>release(lease));
    port.onMessage.addListener((rgb:number[])=>{
      if(Array.isArray(rgb) && rgb.length===7 && rgb[6]>=20 && rgb[6]<=150 && rgb.slice(0,6).every(x=>Number.isFinite(x)&&x>=0&&x<=1.5))
        enqueue(()=>tint(lease,rgb));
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
