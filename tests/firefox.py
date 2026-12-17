"""Run from repo root with Python 3, Firefox Nightly and geckodriver."""
import json, os, subprocess, time, urllib.request, threading, zipfile, sys
from pathlib import Path
from http.server import BaseHTTPRequestHandler, HTTPServer

class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type","text/html")
        self.end_headers()
        self.wfile.write(b"""<!doctype html><style>body{margin:0}
        #masthead-container{position:fixed;top:0;width:100%;height:56px;z-index:10}
        #page-manager{margin-top:56px}footer{height:600px}</style>
        <ytd-app><div id="masthead-container"><input></div>
        <div id="page-manager"><ytd-watch-flexy><div id="primary"><div id="player">
        <div id="movie_player"><button class="ytp-size-button" onclick="window.modeClicked=true;document.querySelector('ytd-watch-flexy').toggleAttribute('theater')">T</button>
        <button id="cc" class="ytp-subtitles-button" aria-pressed="true" onclick="clicks++;this.ariaPressed=String(this.ariaPressed!=='true')">CC</button>
        <button class="ytp-settings-menu" onclick="cc.click()">Track</button>
        </div></div><footer>Channel<div style="width:calc(100vw + 300px);height:10px">wide</div></footer></div></ytd-watch-flexy></div></ytd-app>
        <script>window.clicks=0;document.onkeydown=e=>{if(e.key==='c')cc.click()}</script>
        <script>let q='hd720';Object.assign(document.querySelector('#movie_player'),{
        getVideoData:()=>({video_id:new URL(location.href).searchParams.get('v')}),
        getAvailableQualityLevels:()=>['hd720','hd1080','hd2160'],
        getPlaybackQuality:()=>q,setPlaybackQualityRange:(a,b)=>{if(a===b)q=a}})</script>""")

base='http://127.0.0.1:47419'
def call(path,data,method='POST'):
    req=urllib.request.Request(base+path,json.dumps(data).encode(),{'Content-Type':'application/json'},method=method)
    try:
        with urllib.request.urlopen(req,timeout=35) as r:
            return json.load(r)['value']
    except urllib.error.HTTPError as e:
        raise RuntimeError(e.read()[:500])

def js(script):
    return call('/execute/sync',dict(script=script,args=[]))

def move(y):
    call('/actions',dict(actions=[dict(type='pointer',id='mouse',actions=[
        dict(type='pointerMove',x=99,y=y,duration=50)])]))
    time.sleep(.5)

probe="""const p=document.querySelector('#movie_player'), top=s=>document.querySelector(s)?.getBoundingClientRect().top;
return [document.title.slice(0,55),document.documentElement.hasAttribute('ye-watch'),
top('#masthead-container'),top('footer')??top('#below'),innerHeight,p?.getPlaybackQuality?.(),
p?.getAvailableQualityLevels?.(),p?.getBoundingClientRect().toJSON(),document.querySelector('video')?.videoHeight,
document.querySelector('ytd-watch-flexy')?.hasAttribute('theater'),document.querySelector('.ytp-error-content-wrap')?.innerText?.slice(0,90)]"""
driver=subprocess.Popen([os.getenv('GECKODRIVER','geckodriver'),'--port','47419'],stdout=subprocess.DEVNULL,stderr=subprocess.STDOUT)
session=None
try:
    time.sleep(1)
    opts={'binary':os.getenv('FIREFOX',r'C:\Program Files\Firefox Nightly\firefox.exe'),'args':[] if '--gpu' in sys.argv or '--popup' in sys.argv else ['-headless']}
    session=call('/session',{'capabilities':{'alwaysMatch':{'moz:firefoxOptions':opts,'pageLoadStrategy':'eager'}}})['sessionId']
    base+='/session/'+session
    version=json.loads(Path('extension/manifest.json').read_text())['version']
    xpi=Path(f'dist/YouTubeEnhancer-{version}.xpi').resolve()
    if '--popup' in sys.argv:
        from popup import verify_settings
        verify_settings(call,js,xpi)
    elif '--gpu' in sys.argv:
        from gpu import verify_playback
        verify_playback(call,js,move,xpi)
    elif '--captions' in sys.argv:
        call('/moz/addon/install',dict(path=str(xpi),temporary=True))
        call('/url',dict(url='https://www.youtube.com/watch?v=jNQXAC9IVRw'))
        control="""const p=document.querySelector('#movie_player:not(.ad-showing)');
            const b=p?.querySelector('button.ytp-subtitles-button');"""
        # Simulate a watch transition on a fully initialized, real player.
        time.sleep(6)
        move(300)
        if js("return document.querySelector('video')?.paused"):
            call('/actions',dict(actions=[dict(type='pointer',id='mouse',actions=[
                dict(type='pointerDown',button=0),dict(type='pointerUp',button=0)])]))
        for _ in range(40):
            if js(control+"return !!b && p.getVideoData()?.video_id==='jNQXAC9IVRw'"): break
            time.sleep(.5)
        else:
            raise AssertionError('No matching non-ad player with CC')
        print('Player:',js(probe),flush=True)
        js(control+"""const url=location.href;
            history.replaceState(history.state,'','/');
            document.dispatchEvent(new Event('yt-navigate-finish'));
            history.replaceState(history.state,'',url);
            if (b.ariaPressed==='false') b.click()""")
        time.sleep(1)
        assert js(control+"return b?.ariaPressed")=='true'
        js("document.dispatchEvent(new Event('yt-navigate-finish'))")
        time.sleep(1)
        assert js(control+"return b?.ariaPressed")=='false'
        print('Live CC changed from on to off',flush=True)
        js(control+"p.focus()")
        call('/actions',dict(actions=[dict(type='key',id='keyboard',actions=[
            dict(type='keyDown',value='c'),dict(type='keyUp',value='c')])]))
        time.sleep(.3)
        print('After C:',js(control+"return [document.activeElement.id,b?.ariaPressed,p?.getPlayerState()]"),flush=True)
        time.sleep(4)
        assert js(control+"return b?.ariaPressed")=='true'
        print('Live C shortcut kept captions on')
    elif '--live' in sys.argv:
        call('/moz/addon/install',dict(path=str(xpi),temporary=True))
        call('/url',dict(url='https://www.youtube.com/watch?v=aqz-KE-bpKQ'))
        time.sleep(5)
        move(300)
        if js("return document.querySelector('video')?.paused"):
            call('/actions',dict(actions=[dict(type='pointer',id='mouse',actions=[
                dict(type='pointerDown',button=0),dict(type='pointerUp',button=0)])]))
        for _ in range(20):
            time.sleep(1)
            if js("return document.querySelector('video')?.videoHeight===1080 && document.querySelector('video').currentTime>1"):
                break
        print('Playback:',js("const v=document.querySelector('video');return [v?.currentTime,v?.paused,v?.videoWidth,v?.videoHeight]"))
        move(300)
        result=js(probe)
        print('Live:',result,flush=True)
        print('Captions:',js("""const b=document.querySelector('#movie_player .ytp-subtitles-button');
            return [b?.ariaPressed,b?.disabled,b?.title]"""),flush=True)
        print('Columns:',js("""return ['#primary','#secondary','#player','#player-container-inner','video','#owner'].map(s=>{
            const r=document.querySelector(s)?.getBoundingClientRect();return [s,r?.top,r?.left,r?.width,r?.height]})"""))
        assert js("return document.documentElement.scrollWidth === document.documentElement.clientWidth")
        assert result[9] is False and result[3]>=result[4]
        move(2)
        print('Hover:',js(probe)[2],flush=True)
        move(300)
        js('scrollBy(0,260)')
        time.sleep(.6)
        print('Scrolled:',js(probe)[2:5],flush=True)
        js('scrollTo(0,0)')
        # Simulate a layout without the secondary column in this disposable profile.
        js("""const style=document.createElement('style');
            style.textContent='ytd-watch-flexy #secondary {display:none!important}';
            document.head.append(style)""")
        widths=[]
        for width in (1196,1486,1196):
            call('/window/rect',dict(width=width,height=908))
            time.sleep(1.3)
            size=js("""const v=document.querySelector('#movie_player video');
                const r=v.getBoundingClientRect();
                return [innerWidth,innerHeight,r.width,r.height,v.videoWidth/v.videoHeight,
                    document.documentElement.scrollWidth,document.querySelector('#below').getBoundingClientRect().top,
                    document.querySelector('ytd-watch-flexy').hasAttribute('theater')]""")
            print('Resize:',size,flush=True)
            w,h,vw,vh,ratio,scroll,below,theater=size
            assert not theater and scroll==w and below>=h
            assert abs(vw-vh*ratio)<3 and abs(vw-min(w,h*ratio))<6
            widths.append(vw)
        assert widths[0]<widths[1] and widths[0]==widths[2]
    else:
        server=HTTPServer(('127.0.0.1',0),Fixture)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        test=Path('target/fixture.xpi').resolve()
        with zipfile.ZipFile(xpi) as source, zipfile.ZipFile(test,'w') as out:
            for name in source.namelist():
                data=source.read(name)
                if name=='manifest.json':
                    data=data.replace(b'https://www.youtube.com/*',b'http://127.0.0.1/*')
                out.writestr(name,data)
        call('/moz/addon/install',dict(path=str(test),temporary=True))
        call('/url',dict(url=f'http://127.0.0.1:{server.server_port}/watch?v=a'))
        move(200)
        time.sleep(1)
        result=js(probe)
        print('Fixture:',result,flush=True)
        assert js("return document.documentElement.scrollWidth === document.documentElement.clientWidth")
        js('scrollTo(300,0)')
        assert js('return scrollX') == 0
        assert result[9] is False and not js('return window.modeClicked')
        assert result[1:6]==[True,-56,result[4],result[4],'hd1080']
        assert js('return [cc.ariaPressed,clicks]')==['false',1]
        def click_control(selector):
            element=call('/element',dict(using='css selector',value=selector))
            call('/element/'+next(iter(element.values()))+'/click',{})
            time.sleep(.7)
            assert js("return cc.ariaPressed")=='true'
        click_control('#cc')
        move(2)
        assert js(probe)[2]==0
        js("document.querySelector('input').focus()")
        move(300)
        assert js(probe)[2]==0
        js("document.activeElement.blur();scrollBy(0,200)")
        time.sleep(.6)
        assert js(probe)[2:4]==[-56,result[4]-200]
        js("q='hd720'; history.pushState({},'', '/watch?v=b');document.dispatchEvent(new Event('yt-navigate-finish'))")
        time.sleep(1)
        assert js(probe)[5]=='hd1080'
        assert js("return cc.ariaPressed")=='false'
        call('/actions',dict(actions=[dict(type='key',id='keyboard',actions=[
            dict(type='keyDown',value='c'),dict(type='keyUp',value='c')])]))
        time.sleep(.7)
        assert js("return cc.ariaPressed")=='true'
        js("""window.nextVideo=id=>{history.pushState({},'', '/watch?v='+id);
            document.dispatchEvent(new Event('yt-navigate-finish'))};
            movie_player.classList.add('ad-showing');nextVideo('ad')""")
        time.sleep(.5)
        assert js("return cc.ariaPressed")=='true'
        js("cc.disabled=true;movie_player.classList.remove('ad-showing')")
        time.sleep(.5)
        assert js("return cc.ariaPressed")=='true'
        js("cc.disabled=false")
        time.sleep(.7)
        assert js("return cc.ariaPressed")=='false'
        click_control('.ytp-settings-menu')
        before=js("cc.ariaPressed='false';nextVideo('late');return window.clicks")
        time.sleep(.7)
        assert js("return [cc.ariaPressed,window.clicks]")==['false',before]
        js("cc.ariaPressed='true'")
        time.sleep(.7)
        assert js("return [cc.ariaPressed,window.clicks]")==['false',before+1]
        assert not js('return window.modeClicked')
        js("history.pushState({},'', '/');document.dispatchEvent(new Event('yt-navigate-finish'))")
        time.sleep(.4)
        assert not js(probe)[1]
        assert js("return document.documentElement.scrollWidth > document.documentElement.clientWidth")
        print('Passed')
finally:
    if session:
        call('',None,'DELETE')
    driver.terminate()
