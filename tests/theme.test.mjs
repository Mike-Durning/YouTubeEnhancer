import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const script=name=>readFileSync('dist/unpacked/'+name+'.js','utf8');
test('zone counts default to High and reject unsupported settings',()=>{
  const normalize=runInNewContext(script('preferences')+'\nnormalizeLight');
  for(const themeRate of [undefined,0,16,29,31,'30']) assert.equal(normalize({themeRate}).themeRate,15);
  for(const zones of [12,16,32,64,128,256]) assert.equal(normalize({zones}).zones,zones);
  for(const layers of [1,2,3,4]) assert.equal(normalize({layers}).layers,layers);
  for(const layers of [-1,0,1.5,5,undefined,'3']) assert.equal(normalize({layers}).layers,2);
  for(const zones of [0,28,undefined,'64',129]) assert.equal(normalize({zones}).zones,32);
});

function writer(field="sidebar",history=[]){
  let connect,send,actual={colors:null,images:null,properties:null};
  const event={addListener(){}};
  const browser={
    runtime:{onMessage:event,onConnect:{addListener(fn){connect=fn}}},
    tabs:{onActivated:event,onRemoved:event,query:async()=>[{id:1,width:800,height:900}]},
    windows:{get:async()=>({width:1000,height:1000})},
    theme:{onUpdated:event,getCurrent:async()=>actual,update:async(_,theme)=>{actual=theme;history.push(theme.colors.sidebar)}}
  };
  runInNewContext(script('theme'),{browser});
  connect({name:'video-edges',sender:{frameId:0,tab:{id:1,windowId:2}},
    onDisconnect:event,onMessage:{addListener(fn){send=fn}}});
  return async(rgb,brightness=100)=>{
    send({rgb:rgb.length===3?Array(8).fill([0,0,1]).concat(Array(8).fill(rgb)).flat():rgb,
      brightness,bounds:[0,1,0,1]});
    await new Promise(resolve=>setImmediate(resolve));
    return field==="images"?actual.images:actual.colors[field];
  };
}
test('dark red and blue stay faithful, bright red retains hue',async()=>{
  const write=writer();
  assert.equal(await write([.6,.1,.1]),'#991a1a');
  assert.equal(await write([0,0,1]),'#0000ff');
  const red=await write([1,0,0]);
  console.log('Full red maps to',red);
  assert.match(red,/^#e[0-9a-f]0000$/);
});
test('white text contrast after rounding and brightness adjustment',async()=>{
  const write=writer();
  const levels=[0,.1,.3,.5,.75,1,1.5];
  for(const brightness of [20,100,150]) for(const r of levels) for(const g of levels) for(const b of levels){
    const hex=await write([r,g,b],brightness);
    const [x,y,z]=hex.slice(1).match(/../g).map(c=>{
      const n=parseInt(c,16)/255;
      return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;
    });
    assert.ok(1.05/(.05+.2126*x+.7152*y+.0722*z)>=4.6,hex);
  }
});
test('address bar lets the gradient through and uses the toolbar color on focus',async()=>{
  const right=[1,0,0];
  assert.equal(await writer('toolbar_field')(right),'rgba(0,0,0,0.12)');
  assert.equal(await writer('toolbar_field_focus')(right),await writer('toolbar')(right));
  assert.equal(await writer('toolbar_field_text_focus')(right),'#ffffff');
});
test('dark upper right stays independent of a bright middle sidebar',async()=>{
  const write=writer('images');
  for(const n of [3,4,8,16,32,64]){
    const colors=Array.from({length:2*n},(_,i)=>i===n-1||i===n?[0,0,0]:i<n?[0,0,1]:[1,0,0]);
    const images=await write(colors.flat());
    const top=images.theme_frame['linear-gradient'];
    const side=images.additional_backgrounds[0]['linear-gradient'];
    assert.equal(top.match(/#/g).length,n+1);
    assert.equal(side.match(/#/g).length,n);
    assert.match(top,/#000000 80.00%, transparent/);
    assert.match(side,/^180deg, #000000 [^,]+, #eb0000/);
  }
});
test('first layer edit leaves the previous snapshot intact for paused comparisons',async()=>{
  let change;
  const local={onChanged:{addListener(fn){change=fn}},get:async()=>({})};
  const observe=runInNewContext(script('preferences')+'\nobserveLight',{browser:{storage:{local}}});
  const snapshots=[];
  await observe(options=>snapshots.push(options));
  change({layers:{newValue:1}});
  assert.deepEqual(snapshots.map(item=>item.layers),[2,1]);
});
test('fresh profiles use fast defaults while stored settings and presets win',()=>{
  const normalize=runInNewContext(script('preferences')+'\nnormalizeLight');
  const config={themeRate:15,fps:60,smoothing:15,flicker:20,blending:0,layers:2,zones:32};
  const saved={themeRate:30,fps:15,smoothing:50,flicker:50,blending:60,layers:3,zones:128};
  for(const input of [{},saved]){
    const result=normalize(input);
    for(const [key,value] of Object.entries({...config,...input})) assert.equal(result[key],value);
  }
});
test('a burst of queued colors applies the latest palette only',async()=>{
  const history=[];
  const write=writer('sidebar',history);
  await Promise.all([write([1,0,0]),write([0,1,0]),write([0,0,1])]);
  assert.deepEqual(history,['#0000ff']);
});
