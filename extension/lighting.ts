// Watch playback owns a single GPU session. A stale promise cannot revive it.
(() => {
  type Glow = Awaited<ReturnType<typeof createGlow>>;
  let options={...lightDefaults};
  type Session = { palette?:number[]; video:HTMLVideoElement; id:string; glow?:Glow; port?:any; blocked?:boolean; keepAlive?:number; frame:number; last:number };
  let current:Session|undefined;
  const mode = new MutationObserver(()=>sync());
  let target:HTMLVideoElement|undefined;
  let visible=false;
  const visibility=new IntersectionObserver(entries=>{
    for(const entry of entries) if(entry.target===target) visible=entry.isIntersecting;
    sync();
  });
  let failedId = "";
  let suspended = false;
  let navigating = false;
  let due: ((age:number,fps:number)=>number)|undefined;

  function stop(){
    const old=current;
    current=undefined;
    if(!old) return;

    old.video.cancelVideoFrameCallback(old.frame);
    old.glow?.close();
    clearInterval(old.keepAlive);
    old.port?.disconnect();
  }

  function disconnectTint(session:Session){
    clearInterval(session.keepAlive);
    const port=session.port;
    session.port=undefined;
    port?.disconnect();
  }

  function publish(session:Session,rgb:number[]){
    if(session!==current || session.blocked || navigating ||
       location.pathname!=="/watch" || new URL(location.href).searchParams.get("v")!==session.id) return;
    session.palette=rgb;
    if(!options.theme || !options.intensity) return disconnectTint(session);
    try {
      if(!session.port) {
        const port=browser.runtime.connect({name:"video-edges"});
        session.port=port;
        port.onDisconnect.addListener(()=>{
          if(session.port!==port) return;
          session.blocked=true;
          session.port=undefined;
          clearInterval(session.keepAlive);
        });
        // Keep a paused MV3 session alive without reading or submitting frames.
        session.keepAlive=window.setInterval(()=>{
          if(session.video.paused && current===session) port.postMessage(null);
        },20000);
      }
      const tint=rgb.map((value,i)=>{
        const start=i-i%3;
        const gray=rgb[start]*.2126+rgb[start+1]*.7152+rgb[start+2]*.0722;
        const color=gray+(value-gray)*options.themeSaturation/100;
        return Math.max(0,Math.min(1.5,color*options.intensity/100));
      });
      const rect=session.video.getBoundingClientRect();
      session.port.postMessage({rgb:tint,brightness:options.themeBrightness,
        bounds:[rect.left/innerWidth,rect.width/innerWidth,(rect.top+scrollY)/innerHeight,rect.height/innerHeight]});
    } catch {session.blocked=true;clearInterval(session.keepAlive)}
  }

  function fail(session:Session,reason:unknown){
    if(current!==session) return;
    failedId=session.id;
    stop();
    console.warn("YouTubeEnhancer WebGPU lighting stopped",reason);
  }

  function sync(){
    const id=location.pathname==="/watch" ? new URL(location.href).searchParams.get("v") : null;
    const full=document.fullscreenElement;
    if(!id || navigating || suspended || document.hidden ||
       (full && !options.fullscreenGlow) || !due || failedId===id) {
      visibility.disconnect();
      mode.disconnect();
      target=undefined;
      visible=false;
      return stop();
    }
    const watch=document.querySelector("ytd-watch-flexy:not([hidden])");
    mode.disconnect();
    if(watch) mode.observe(watch,{attributes:true,attributeFilter:["theater"]});
    const player=watch?.querySelector("#movie_player:not(.ad-showing)");
    const eligible=player && (full ? full.contains(player) : !watch?.hasAttribute("theater"));
    const video=eligible ? player.querySelector<HTMLVideoElement>("video.html5-main-video") : null;
    if(target!==video) {
      visibility.disconnect();
      target=video??undefined;
      visible=false;
      if(video) visibility.observe(video);
    }
    if(!visible || !video || video.ended || video.error || video.mediaKeys) return stop();
    if(current && (current.video!==video || current.id!==id)) stop();
    if(video.paused || video.readyState<2) return;
    if(!current) {
      const session:Session={video,id,frame:0,last:-1000};
      current=session;
      createGlow(options,rgb=>publish(session,rgb),reason=>fail(session,reason)).then(glow=>{
        if(session!==current) return glow.close();
        session.glow=glow;
        glow.configure(options);
        sync();
      }).catch(reason=>fail(session,reason));
      return;
    }
    const session=current;
    if(!session.glow || session.frame) return;
    session.frame=video.requestVideoFrameCallback(function frame(now){
      if(session!==current) return;
      session.frame=0;
      if(!video.isConnected || document.hidden || video.ended ||
         location.pathname!=="/watch" || new URL(location.href).searchParams.get("v")!==id ||
         video.closest(".ad-showing") || (!document.fullscreenElement && video.closest("[theater]")) || video.mediaKeys) return stop();
      if(video.paused) return;
      try {
        if(session.glow!.isSaving() ? now-session.last>=500 : due!(now-session.last,options.fps)){
          session.last=now;
          session.glow!.draw(video,!session.blocked && options.theme && !!options.intensity);
        }
        session.frame=video.requestVideoFrameCallback(frame);
      } catch(error){fail(session,error)}
    });
  }

  document.addEventListener("yt-navigate-start",()=>{navigating=true;sync()});
  document.addEventListener("yt-navigate-finish",()=>{navigating=false;sync()});
  window.addEventListener("pagehide",()=>{suspended=true;stop()});
  window.addEventListener("pageshow",()=>{suspended=false;sync()});
  window.addEventListener("popstate",sync);
  for(const name of ["visibilitychange","fullscreenchange","yt-page-data-updated",
                     "playing","loadeddata","ended","error","emptied","resize"]) {
    document.addEventListener(name,event=>{
      if(event.type==="error" && !(event.target instanceof HTMLVideoElement)) return;
      if(event.target===current?.video && (name==="ended"||name==="emptied")) return stop();
      sync();
    },true);
  }
  browser.runtime.onMessage.addListener((request:unknown)=>{
    if(request!=="light-stats") return;
    const state=current?.glow?.stats();
    return Promise.resolve(state ? {...state,paused:current?.video.paused} : {available:!failedId});
  });
  const ready=observeLight(next=>{
    const prev=options;
    options=next;
    if(next.fullscreenGlow!==prev.fullscreenGlow && document.fullscreenElement) sync();
    const session=current;
    if(!session) return;
    try {
      if(next.zones!==prev.zones || next.layers!==prev.layers) session.palette=undefined;
      session.glow?.configure(next);
      if(!next.theme || !next.intensity) disconnectTint(session);
      else if(session.palette && (next.theme!==prev.theme || next.intensity!==prev.intensity ||
              next.themeSaturation!==prev.themeSaturation || next.themeBrightness!==prev.themeBrightness))
        publish(session,session.palette);
    } catch(error){fail(session,error)}
  }).catch(error=>console.warn("Using lighting defaults",error));
  Promise.all([watchPolicy,ready]).then(([policy])=>{due=policy?.sample_due;sync()});
})();
