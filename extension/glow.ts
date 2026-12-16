// One GPU session per visible video. No pixel data is read from the canvas.
declare const edgeShader:string;
async function createGlow(options:LightOptions,onPalette:(rgb:number[])=>void,fail: (error:unknown)=>void) {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw Error("No WebGPU adapter");
  const device = await adapter.requestDevice();
  const canvas = document.createElement("canvas");
  canvas.hidden=true;
  canvas.id = "ye-glow";
  canvas.setAttribute("aria-hidden","true");
  let closed = false;
  let cleanup = ()=>{};
  function close(){
    closed = true;
    cleanup();
    canvas.remove();
    device.destroy();
  }
  device.lost.then(reason=>{if(!closed) fail(reason.message)});
  device.onuncapturederror = e=>{if(!closed) fail(e.error.message)};
  try {
    const ctx = canvas.getContext("webgpu")!;
    const format = navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({device,format,alphaMode:"premultiplied"});
    const module = device.createShaderModule({code:edgeShader});
    const [compute,paint] = await Promise.all([
      device.createComputePipelineAsync({layout:"auto",compute:{module,entryPoint:"sampleEdges"}}),
      device.createRenderPipelineAsync({layout:"auto",vertex:{module,entryPoint:"quad"},
        fragment:{module,entryPoint:"glow",targets:[{format}]}})
    ]);
    const sampler = device.createSampler({magFilter:"linear",minFilter:"linear"});
    const colors = device.createBuffer({size:53248,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});
    const box = device.createBuffer({size:96,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    // Mapping can span more than one frame. Never wait for a slot or queue stale palettes.
    const available=Array.from({length:3},()=>device.createBuffer({
      size:4096,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST
    }));
    const paintGroup = device.createBindGroup({layout:paint.getBindGroupLayout(0),entries:[
      {binding:3,resource:{buffer:colors}}, {binding:4,resource:{buffer:box}}
    ]});
    let reference:Float32Array|undefined;
    let stillSince=0, saving=false;
    const timestamps:number[]=[];
    function stats(){
      const now=performance.now();
      return {zones:paletteZones,layers:paletteLayers,fps:timestamps.filter(t=>t>now-1000).length,width:canvas.width,height:canvas.height,saving};
    }
    let paletteZones=0, paletteLayers=0, refresh=false;
    let nextRead=0,lastSample=0,serial=0,accepted=0;
    let observed:HTMLVideoElement | undefined;
    const resize = new ResizeObserver(()=>{
      if(!closed && observed?.paused && canvas.isConnected) {
        try { draw(observed) } catch(error) { fail(error) }
      }
    });
    // Capture the displayed frame on pause or seek even if the frame cap skipped it.
    function freeze(){
      if(!closed && observed?.paused && !observed.ended && !observed.seeking &&
         observed.readyState>=2 && canvas.isConnected && !document.hidden){
        try { draw(observed,false,true) } catch(error) { fail(error) }
      }
    }
    cleanup=()=>{
      resize.disconnect();
      observed?.removeEventListener("pause",freeze);
      observed?.removeEventListener("seeked",freeze);
      observed?.style.removeProperty("--ye-aspect");
    };
    function draw(video:HTMLVideoElement, publish=false, capture=false) {
      const player=video.closest<HTMLElement>("#movie_player");
      if(!player || !video.videoWidth || !video.videoHeight) return;
      const ratio=String(video.videoWidth/video.videoHeight);
      if(video.style.getPropertyValue("--ye-aspect")!==ratio) video.style.setProperty("--ye-aspect",ratio);
      if(!canvas.isConnected) player.prepend(canvas);
      const r=video.getBoundingClientRect();
      const {width,height,left,top}=player.getBoundingClientRect();
      if(!width || !height || !r.width || !r.height) return;
      if(!observed) {
        observed=video;
        video.addEventListener('pause',freeze);
        video.addEventListener('seeked',freeze);
        resize.observe(player);
        resize.observe(video);
      }
      const w=Math.ceil(width*options.resolution/100), h=Math.ceil(height*options.resolution/100);
      if(canvas.width!==w) canvas.width=w;
      if(canvas.height!==h) canvas.height=h;
      const start=performance.now();
      const elapsed=Math.max(1,Math.min(100,start-lastSample));
      device.queue.writeBuffer(box,0,new Float32Array([
        (r.left-left)*w/width,(r.top-top)*h/height,r.width*w/width,r.height*h/height,
        options.brightness/100, options.saturation/100, options.spread/100, options.blur/100,
        +options.top,+options.right,+options.bottom,+options.left,
        options.smoothing/100,options.flicker/100,options.blending/100,+options.bars,
        options.edgeSize/100,options.fadeStart/100,options.fadeCurve/100,options.contrast/100,
        options.zones/4,+(paletteZones!==options.zones || paletteLayers!==options.layers),options.layers,elapsed
      ]));
      const commands=device.createCommandEncoder();
      if(!video.paused || capture){
        lastSample=start;
        paletteZones=options.zones;
        paletteLayers=options.layers;
        // External textures expire at the task boundary. Submit synchronously.
        const input=device.createBindGroup({layout:compute.getBindGroupLayout(0),entries:[
          {binding:0,resource:device.importExternalTexture({source:video})},
          {binding:1,resource:sampler}, {binding:2,resource:{buffer:colors}}, {binding:4,resource:{buffer:box}}
        ]});
        const pass=commands.beginComputePass();
        pass.setPipeline(compute);
        pass.setBindGroup(0,input);
        pass.dispatchWorkgroups(1);
        pass.end();
      }
      const render=commands.beginRenderPass({colorAttachments:[{
        view:ctx.getCurrentTexture().createView(),loadOp:"clear",storeOp:"store",clearValue:[0,0,0,0]
      }]});
      render.setPipeline(paint);
      render.setBindGroup(0,paintGroup);
      render.draw(3);
      render.end();
      const {zones,layers}=options;
      const bytes=zones*(options.energy?16:8);
      const due=refresh || (!video.paused && (publish || options.energy) && start>=nextRead);
      const staging=due ? available.pop() : undefined;
      const preview=refresh;
      if(staging){
        refresh=false;
        commands.copyBufferToBuffer(colors,0,staging,0,bytes);
      }
      device.queue.submit([commands.finish()]);
      const now=performance.now();
      timestamps.push(now);
      while(timestamps.length && timestamps[0]<=now-1000) timestamps.shift();
      if(!staging) return;
      const ticket=++serial;
      const interval=publish?1000/options.themeRate:250;
      nextRead=(start-nextRead>interval*0.5?start:nextRead)+interval;
      staging.mapAsync(GPUMapMode.READ).then(()=>{
        if(closed) return;
        if(ticket<=accepted){staging.unmap();return;}
        accepted=ticket;
        const values=new Float32Array(staging.getMappedRange(0,bytes));
        if(options.energy && bytes===zones*16 && zones===options.zones && layers===options.layers){
          if(!reference || values.some((v,i)=>Math.abs(v-reference![i])>0.015)){
            reference=values.slice();
            stillSince=now;
          }
          saving=now-stillSince>2000;
        }
        const palette:number[]=[];
        if((publish || preview) && zones===options.zones && layers===options.layers){
          for(let i=0;i<zones*2;i+=4) palette.push(values[i],values[i+1],values[i+2]);
        }
        staging.unmap();
        if(palette.length && (!video.paused || preview) && !video.ended && !document.hidden)
          onPalette(palette);
      }).catch(error=>{if(!closed)fail(error)}).finally(()=>{
        available.push(staging);
        if(!closed && refresh && observed?.paused) freeze();
      });
    }
    function configure(next:LightOptions){
      const changed=next.zones!==options.zones || next.layers!==options.layers;
      if(next.themeRate!==options.themeRate) nextRead=0;
      options=next;
      saving=false;
      reference=undefined;
      if(changed){
        nextRead=0;
        accepted=serial;
        if(observed?.paused && !closed && canvas.isConnected){
          refresh=true;
          freeze();
        }
      } else if(observed?.paused && !closed && canvas.isConnected) draw(observed);
    }
    return {draw,close,configure,stats,isSaving:()=>saving};
  } catch(error){close();throw error}
}
