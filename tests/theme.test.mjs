import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const script=name=>readFileSync('dist/unpacked/'+name+'.js','utf8');
const edge=runInNewContext(script('glow')+'\nthemeEdge');
test('vivid corners influence their own edge without changing neutral colors',()=>{
  const values=new Float32Array(64).fill(.25);
  for(const i of [8,15]) values.set([.75,0,0,1],4*i);
  assert.deepEqual([...edge(values,0)],[.25,.25,.25]);
  const [r,g,b]=edge(values,8);
  assert.ok(r>.55 && g<.1 && b===g);
});

function writer(field="sidebar"){
  let connect,send,actual={colors:null,images:null,properties:null};
  const event={addListener(){}};
  const browser={
    runtime:{onConnect:{addListener(fn){connect=fn}}},
    tabs:{onActivated:event,onRemoved:event,query:async()=>[{id:1}]},
    theme:{onUpdated:event,getCurrent:async()=>actual,update:async(_,theme)=>{actual=theme}}
  };
  runInNewContext(script('theme'),{browser});
  connect({name:'video-edges',sender:{frameId:0,tab:{id:1,windowId:2}},
    onDisconnect:event,onMessage:{addListener(fn){send=fn}}});
  return async(rgb,brightness=100)=>{
    send([0,0,1,...rgb,brightness]);
    await new Promise(resolve=>setImmediate(resolve));
    return actual.colors[field];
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
