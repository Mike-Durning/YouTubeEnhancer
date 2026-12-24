"""Use a test-only XPI to exercise the settings document alongside real playback."""
import time
import zipfile
from pathlib import Path

# The popup fixture drives its own form. No test hooks ship in the release.
FORM = b"""
browser.runtime.onMessage.addListener(async request=>{
  if(request!=='exercise') return;
  const item=id=>document.getElementById(id);
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  item('advancedTab').click();
  if(item('zones').value!=='32'||item('layers').value!=='2') return false;
  const full=item('fullscreenGlow');
  if(full.checked) return false;
  full.click();
  const rate=item('themeRate');
  if(rate.value!=='15') return false;
  item('theme').click();
  if(!rate.disabled) return false;
  item('theme').click();
  if(rate.disabled) return false;
  rate.closest('details').open=true;
  for(const hz of [30,15,30]){
    rate.value=String(hz);
    rate.dispatchEvent(new Event('input',{bubbles:true}));
    await pause(200);
    if((await browser.storage.local.get('themeRate')).themeRate!==hz) return false;
  }
  for(const count of [12,16,32,64,128,256]){
    item('zones').value=String(count);
    item('zones').dispatchEvent(new Event('input',{bubbles:true}));
    await pause(250);
    if((await browser.storage.local.get('zones')).zones!==count) return false;
  }
  for(const count of [1,2,3,4]){
    item('layers').value=String(count);
    item('layers').dispatchEvent(new Event('input',{bubbles:true}));
    await pause(250);
    if((await browser.storage.local.get('layers')).layers!==count) return false;
  }
  for(const id of ['bars','energy','top']) item(id).click();
  item('store').click();
  item('name').value='Sunset';
  item('naming').requestSubmit();
  await pause(400);
  item('reset').click();
  await pause(400);
  if(full.checked || rate.value!=='15') return false;
  item('presets').value='Sunset';
  item('presets').dispatchEvent(new Event('change'));
  await pause(400);
  if(!full.checked || rate.value!=='30'||item('zones').value!=='256'||item('layers').value!=='4'||!item('bars').checked || !item('energy').checked || item('top').checked) return false;
  for(const [id,value] of Object.entries({resolution:50,fps:10,contrast:85,themeBrightness:120})){
    item(id).value=value;
    item(id).dispatchEvent(new Event('input',{bubbles:true}));
  }
  return true;
});
browser.runtime.onMessage.addListener(request=>{
  if(request==='restore') document.getElementById('reset').click();
});
"""
DRIVER = b"""
document.addEventListener('exercise',async()=>{
  const ok=await browser.runtime.sendMessage('exercise');
  document.documentElement.dataset.exercised=String(ok);
});
document.addEventListener('restore',()=>browser.runtime.sendMessage('restore'));
"""

def verify_settings(call, js, xpi):
    original=call('/window',None,'GET')
    fixture=Path('target/popup-test.xpi').resolve()
    with zipfile.ZipFile(xpi) as source, zipfile.ZipFile(fixture,'w') as out:
        for name in source.namelist():
            data=source.read(name)
            if name=='theme.js':
                data+=b"""\nbrowser.runtime.onInstalled.addListener(()=>{
                    browser.windows.create({url:browser.runtime.getURL('popup.html'),type:'normal',width:420,height:680})
                });"""
            if name=='popup.js':data+=FORM
            if name=='watch.js':data+=DRIVER
            out.writestr(name,data)
    call('/moz/addon/install',dict(path=str(fixture),temporary=True))
    time.sleep(2)
    call('/window',dict(handle=original))
    call('/url',dict(url='https://www.youtube.com/watch?v=aqz-KE-bpKQ'))
    time.sleep(4)
    js("const v=document.querySelector('video');v.muted=true;v.play()")
    # Allow for pre-roll before the standard video starts.
    for _ in range(85):
        time.sleep(.6)
        if js("return !!document.querySelector('#ye-glow')"):break
    before=js("return document.querySelector('#ye-glow')?.width")
    assert before, js("const v=document.querySelector('video');return [document.title,v?.currentTime,v?.paused,document.querySelector('#movie_player')?.className,document.querySelector('.ytp-error-content-wrap')?.innerText?.slice(0,100)]")
    def toggle_fullscreen():
        call('/actions',dict(actions=[dict(type='key',id='keyboard',actions=[
            dict(type='keyDown',value='f'),dict(type='keyUp',value='f')])]))
        time.sleep(1.5)
    toggle_fullscreen()
    assert js("return !!document.fullscreenElement && !document.querySelector('#ye-glow')")
    js("document.dispatchEvent(new Event('exercise'))")
    time.sleep(7)
    assert js("return document.documentElement.dataset.exercised")=='true'
    assert js("return !!document.fullscreenElement && document.querySelector('#ye-glow')?.clientWidth>0")
    toggle_fullscreen()
    assert js("return !document.fullscreenElement")
    after=js("return document.querySelector('#ye-glow')?.width")
    print('Live render width',before,after,flush=True)
    assert abs(before*2-after)<=1
    js("document.querySelector('video').pause();document.dispatchEvent(new Event('restore'))")
    time.sleep(1)
    assert js("return document.querySelector('#ye-glow')?.width")==before
    print('Passed presets, live playback and paused updates')
