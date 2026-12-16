"""Headed Firefox Nightly smoke test against the packaged add-on."""
import time, json, zipfile
from pathlib import Path

def verify_playback(call,js,move,xpi):
    path=Path('target/observe.xpi').resolve()
    with zipfile.ZipFile(path,'w') as z:
        z.writestr('manifest.json',json.dumps(dict(manifest_version=3,name='observer',version='1.0',browser_specific_settings={'gecko':{'id':'observer@local.invalid'}},permissions=['theme'],background=dict(scripts=['bg.js']),content_scripts=[dict(matches=['https://www.youtube.com/*'],js=['c.js'])])))
        z.writestr('bg.js',"browser.runtime.onMessage.addListener(async(_,s)=>(await browser.theme.getCurrent(s.tab.windowId)).images?.theme_frame?.['linear-gradient']||'default')")
        z.writestr('c.js',"setInterval(()=>browser.runtime.sendMessage('read').then(data=>document.documentElement.dataset.tint=data),200)")
    call('/moz/addon/install',dict(path=str(path),temporary=True))
    def current():
        return js('return document.documentElement.dataset.tint')
    call('/window/rect',dict(x=2000,y=100,width=1100,height=800))
    addon=call('/moz/addon/install',dict(path=str(xpi),temporary=True))
    call('/url',dict(url='https://www.youtube.com/watch?v=aqz-KE-bpKQ'))
    time.sleep(5)
    move(300)
    if js("return document.querySelector('video')?.paused"):
        call('/actions',dict(actions=[dict(type='pointer',id='mouse',actions=[
            dict(type='pointerDown',button=0),dict(type='pointerUp',button=0)])]))
    js("let v=document.querySelector('video');v.muted=true;v.play()")
    def active():
        return js("""const c=document.querySelector('#ye-glow');
            return !!c && c.clientWidth>0 && c.width===Math.ceil(c.parentElement.clientWidth/4)""")
    for _ in range(20):
        time.sleep(.6)
        if active() and js("return document.querySelector('video').currentTime>2"): break
    print('GPU',js("""const v=document.querySelector('video'),c=document.querySelector('#ye-glow');
        return [v.currentTime,v.videoHeight,c?.width,c?.clientWidth,document.hasFocus()]"""),flush=True)
    assert active()
    js("window.firstGlow=document.querySelector('#ye-glow');document.querySelector('video').pause()")
    time.sleep(.8)
    frozen=current()
    print('Paused tint',frozen,flush=True)
    time.sleep(.6)
    assert frozen and frozen.startswith('108deg') and current()==frozen
    assert active()
    # Simulate stale inline dimensions after a sidebar resize.
    assert js("""const v=document.querySelector('video.html5-main-video'),s=v.style;
        const saved={width:s.width,height:s.height,top:s.top,left:s.left};
        Object.assign(s,{width:'320px',height:'180px',top:'0px',left:'0px'});
        const p=window.firstGlow.getBoundingClientRect(),b=v.getBoundingClientRect();
        Object.assign(s,saved);
        const scale=Math.min(p.width/v.videoWidth,p.height/v.videoHeight);
        return Math.abs(b.width-v.videoWidth*scale)<1 && Math.abs(b.height-v.videoHeight*scale)<1
            && Math.abs(b.left+b.right-p.left-p.right)<1 && Math.abs(b.top+b.bottom-p.top-p.bottom)<1""")
    js("document.querySelector('video').play()")
    time.sleep(2)
    assert js("return document.querySelector('#ye-glow')===window.firstGlow && !document.querySelector('video').paused")
    original=call('/window',None,'GET')
    # A second window takes focus without changing the first window's active tab.
    second=call('/window/new',dict(type='window'))['handle']
    call('/window',dict(handle=second))
    time.sleep(2)
    call('/window',dict(handle=original))
    time.sleep(.6)
    assert js("return document.querySelector('#ye-glow')===window.firstGlow")
    assert current().startswith('108deg')
    print('Window focus change retained session',flush=True)
    call('/window',dict(handle=second))
    call('/window',None,'DELETE')
    call('/window',dict(handle=original))
    other=call('/window/new',dict(type='tab'))['handle']
    call('/window',dict(handle=other))
    time.sleep(.8)
    call('/window',dict(handle=original))
    time.sleep(3)
    assert active() and js("return !window.firstGlow.isConnected")
    js("scrollTo(0,innerHeight+150)")
    time.sleep(1)
    assert not active() and current()=='default'
    js("scrollTo(0,0)")
    time.sleep(2)
    assert active() and current().startswith('108deg')
    call('/moz/addon/uninstall',dict(id=addon))
    time.sleep(.5)
    assert not active()
    print("Passed pause, resume, tab return, disable")
