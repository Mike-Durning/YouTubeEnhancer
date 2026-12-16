import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const code=readFileSync('dist/unpacked/updates.js','utf8');
const repo='https://github.com/Mike-Durning/YouTubeEnhancer/releases';
async function check(version,missing=false) {
  const fields={'#check-update':{},'#version':{},span:{},a:{}};
  const document={querySelector:id=>fields[id],getElementById:id=>fields["#"+id]};
  fields['#updates']=document;
  const browser={runtime:{getManifest:()=>({version:'0.2.9'})}};
  const fetch=async()=>({ok:true,json:async()=>({
    tag_name:'v'+version,
    assets:(missing?[]:['updates.json','YouTubeEnhancer-'+version+'.xpi']).map(name=>({
      browser_download_url:repo+'/download/v'+version+'/'+name
    }))
  })});
  runInNewContext(code,{document,browser,fetch,AbortSignal});
  await fields['#check-update'].onclick();
  assert.equal(fields['#check-update'].disabled,false);
  return fields;
}
test('compares numbers and links only complete releases',async()=>{
  const result=await check('0.2.10');
  assert.equal(result.a.href,repo+'/tag/v0.2.10');
  assert.match(result.span.textContent,/available/);
  assert.match((await check('0.2.9')).span.textContent,/Up to date/);
  assert.match((await check('0.2.8')).span.textContent,/Ahead/);
});
test('rejects missing assets and malformed versions',async()=>{
  for(const result of [await check('0.3.0',true),await check('0.3.0-beta')]){
    assert.equal(result.a.hidden,true);
    assert.match(result.span.textContent,/Try again/);
  }
});
