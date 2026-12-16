// One GPU session per visible video. No pixel data is read from the canvas.
declare const edgeShader:string;
async function createGlow(options:LightOptions,fail: (error:unknown)=>void) {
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
    const colors = device.createBuffer({size:17408,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});
    const box = device.createBuffer({size:80,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    const staging = device.createBuffer({size:512,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
    const paintGroup = device.createBindGroup({layout:paint.getBindGroupLayout(0),entries:[
      {binding:3,resource:{buffer:colors}}, {binding:4,resource:{buffer:box}}
    ]});
    let reference:Float32Array|undefined;
    let stillSince=0, saving=false;
    const timestamps:number[]=[];
    function stats(){
      const now=performance.now();
      return {fps:timestamps.filter(t=>t>now-1000).length,width:canvas.width,height:canvas.height,saving};
    }
    let pending=false, lastRead=-Infinity;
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
        try { draw(observed,undefined,true) } catch(error) { fail(error) }
      }
    }
    cleanup=()=>{
      resize.disconnect();
      observed?.removeEventListener("pause",freeze);
      observed?.removeEventListener("seeked",freeze);
      observed?.style.removeProperty("--ye-aspect");
    };
    function draw(video:HTMLVideoElement, publish?: (palette:number[])=>void, capture=false) {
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
      device.queue.writeBuffer(box,0,new Float32Array([
        (r.left-left)*w/width,(r.top-top)*h/height,r.width*w/width,r.height*h/height,
        options.brightness/100, options.saturation/100, options.spread/100, options.blur/100,
        +options.top,+options.right,+options.bottom,+options.left,
        options.smoothing/100,options.flicker/100,options.blending/100,+options.bars,
        options.edgeSize/100,options.fadeStart/100,options.fadeCurve/100,options.contrast/100
      ]));
      const commands=device.createCommandEncoder();
      if(!video.paused || capture){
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
      const read=(publish || options.energy) && !pending && !video.paused && performance.now()-lastRead>=250;
      if(read) commands.copyBufferToBuffer(colors,0,staging,0,options.energy?512:256);
      device.queue.submit([commands.finish()]);
      const now=performance.now();
      timestamps.push(now);
      while(timestamps.length && timestamps[0]<=now-1000) timestamps.shift();
      if(!read) return;
      pending=true;
      lastRead=performance.now();
      staging.mapAsync(GPUMapMode.READ).then(()=>{
        if(closed) return;
        const values=new Float32Array(staging.getMappedRange());
        if(options.energy && values.length===128){
          if(!reference || values.some((v,i)=>Math.abs(v-reference![i])>0.015)){
            reference=values.slice();
            stillSince=now;
          }
          saving=now-stillSince>2000;
        }
        const palette=Array(6).fill(0);
        for(let i=0;i<16;i++) for(let channel=0;channel<3;channel++)
          palette[(i>>3)*3+channel]+=values[i*4+channel]/8;
        staging.unmap();
        if(!video.paused && !video.ended && !document.hidden) publish?.(palette);
      }).catch(error=>{if(!closed)fail(error)}).finally(()=>{pending=false});
    }
    function configure(next:LightOptions){
      options=next;
      saving=false;
      reference=undefined;
      if(observed?.paused && !closed && canvas.isConnected) draw(observed);
    }
    return {draw,close,configure,stats,isSaving:()=>saving};
  } catch(error){close();throw error}
}
