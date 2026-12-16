"""Render original component tiles locally. No public listener or third-party asset fetches.
Requires Python 3.11+, Playwright, Chrome or Chromium, Pillow for blank detection.
Only run on a trusted workstation with the browser sandbox enabled.
"""
import argparse
import asyncio
from base64 import b64decode
from collections import Counter
from io import BytesIO
import json
from pathlib import Path
import sys
import time
import uuid
from PIL import Image, ImageStat
from playwright.async_api import async_playwright

HERE=Path(__file__).resolve().parent
SIZES={'buttons':416,'icons':416,'forms':544,'pickers':544,'feedback':544,'typography':544,
       'hero':1120,'sections':1120,'tables':1120,'video':1120}
SHELL="""<!doctype html><meta charset="utf-8"><style>body{margin:0;overflow:hidden;background:#f2f2f4}iframe{width:100vw;height:100vh;border:none}</style>
<script>window.addEventListener("message",e=>{
  if(e.origin!=="null" || e.source!==document.querySelector("iframe")?.contentWindow)return;
  if(e.data==='swan:ready')window.result='ready';
  if(e.data?.type==='swan:unavailable')window.result=['compile','runtime','empty','utility','values'].includes(e.data.reason)?e.data.reason:'runtime';
})</script><body></body>"""

def has_ink(data):
    with Image.open(BytesIO(data)) as im:
        if im.width<300 or im.height<185:return False
        test=im.convert('RGB')
        stats=ImageStat.Stat(test)
        return max(stats.stddev)>1.75 and max(hi-lo for lo,hi in stats.extrema)>15

async def capture(page,cdp,job,base,options):
    uid,kind,tag=job
    w=SIZES.get(kind,728)
    h=round(w*5/8)
    if page.viewport_size['width']!=w: await page.set_viewport_size({'width':w,'height':h})
    await page.goto(base+'/studio',wait_until='load')
    await page.evaluate("""url=>{
        let frame=document.createElement('iframe');
        frame.setAttribute('sandbox','allow-scripts');
        frame.setAttribute('referrerpolicy','no-referrer');
        frame.src=url;document.body.appendChild(frame)
    }""",base+'/frame/'+uid+'/'+tag)
    await page.wait_for_function("()=>!!window.result",timeout=20000)
    status=await page.evaluate("window.result")
    if status!='ready':return status
    # Recharts starts its entry animation on mount. Capturing at the generic
    # 340 ms mark freezes lines halfway across the plot. Give only chart hosts
    # a bounded settle window, keeping the common path fast.
    try:
        chart=await page.frames[-1].evaluate("()=>!!document.querySelector('.recharts-wrapper')")
    except Exception:
        chart=False
    for delay in [max(options.delay,1550) if chart else options.delay,860,640]:
        # Motion only triggered by interaction should get one real pointer
        # event after the idle capture has proved empty, never a synthetic click.
        if delay==640:
            await page.mouse.move(w*.4,h*.4)
            await page.mouse.move(w*.52,h*.51,steps=3)
        await page.wait_for_timeout(delay)
        if await page.evaluate("window.result")!='ready':return 'runtime'
        snap=await cdp.send('Page.captureScreenshot',{'format':'webp','quality':86,'fromSurface':True,
            'clip':{'x':0,'y':0,'width':w,'height':h,'scale':min(1,640/w)}})
        data=b64decode(snap['data'])
        if len(data)>1000000:return 'size'
        if has_ink(data):
            return data
    return 'blank'

async def run(options,config,playwright):
    base='http://127.0.0.1:'+str(config['port'])
    keys={job[0] for job in config['entries']}
    selected=set(options.id or [])
    if not selected<=keys:raise ValueError('Unexpected component ID')
    dest=Path(config['root'])
    dest.mkdir(parents=True,exist_ok=True)
    pool=asyncio.Queue()
    stats=Counter()
    cache={entry.name for entry in dest.glob('21st-*.webp')}
    failures={}
    held={}
    if options.changed and not options.replace:
        try:
            saved=json.loads((dest/'status.json').read_text(encoding='utf8'))
            if isinstance(saved,dict):held=saved
        except (OSError,ValueError):pass
    stale_files={}
    for file in cache:
        stale_files.setdefault(file[:25],[]).append(file)
    jobs=[job for job in config['entries'] if not selected or job[0] in selected]
    if not selected:
        # Give the first pages of each category priority without perturbing catalog order.
        priority=Counter()
        def rank(job):
            priority[job[1]]+=1
            return 0 if priority[job[1]]<=24 else 1
        slots=jobs[:144]
        jobs=slots+sorted(jobs[144:],key=rank)
    for i,job in enumerate(jobs):
        if options.limit and pool.qsize()>=options.limit:break
        if not options.replace and job[0]+'-'+job[2]+'.webp' in cache:
            stats['cached']+=1
            continue
        old=held.get(job[0])
        if isinstance(old,list) and len(old)==2 and old[0]==job[2] and not selected:
            stats['unchanged']+=1
            failures[job[0]]=old[1]
            continue
        pool.put_nowait(job)
    total=pool.qsize()
    started=time.monotonic()
    report=dest/('audit-'+str(int(time.time()))+'.json')
    def progress():
        done=total-pool.qsize()
        info={'total':total,'taken':done,'seconds':round(time.monotonic()-started,2),'stats':dict(stats)}
        print(json.dumps(info))
        report.write_text(json.dumps({**info,'failed':failures}),encoding='utf-8')
    progress()
    def publish_status():
        # Only a completed scan for this library is authoritative. Failures from
        # single-item tests, truncated runs or an interrupted browser never hide previews.
        if selected or options.limit or stats['error']:return
        state={uid:[tag,failures[uid]] for uid,_,tag in jobs if uid in failures}
        temp=dest/('status-'+uuid.uuid4().hex+'.tmp')
        temp.write_text(json.dumps(state,separators=(',',':')),encoding='utf8')
        temp.replace(dest/'status.json')
    if total==0:
        publish_status()
        return
    browser=await playwright.chromium.launch(channel=options.browser,chromium_sandbox=True,headless=True,
        args=['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows',
              '--mute-audio','--autoplay-policy=user-gesture-required','--disable-features=WebRtcAllowInputVolumeAdjustment',
              '--force-webrtc-ip-handling-policy=disable_non_proxied_udp','--ignore-gpu-blocklist','--enable-gpu']+
              (['--use-angle=d3d11'] if sys.platform=='win32' else []))
    async def worker():
        context=None
        seen=0
        allowed=None
        async def handle(route):
            request=route.request
            url=request.url
            if request.method!='GET':return await route.abort()
            if url==base+'/studio' and request.is_navigation_request():
                return await route.fulfill(content_type='text/html',body=SHELL)
            if url==allowed and request.is_navigation_request():
                return await route.continue_(headers={'x-render-key':config['secret']})
            if url.startswith(base+'/preview-assets/') and request.resource_type in ('image','font','media','fetch','xhr'):
                return await route.continue_()
            return await route.abort()
        async def ws(route):
            await route.close()
        async def close():
            nonlocal context
            if context:
                try:await asyncio.wait_for(context.close(),6)
                except Exception:pass
                context=None
        try:
            while not pool.empty():
                item=pool.get_nowait()
                uid,_,tag=item
                allowed=base+'/frame/'+uid+'/'+tag
                if seen%60==0:await close()
                seen+=1
                try:
                    if not context:
                        context=await browser.new_context(locale='en-US',viewport={'width':728,'height':455},
                            permissions=[],accept_downloads=False)
                        await context.route('**/*',handle)
                        await context.route_web_socket('**/*',ws)
                        page=await context.new_page()
                        cdp=await context.new_cdp_session(page)
                    value=await asyncio.wait_for(capture(page,cdp,item,base,options),27)
                    if isinstance(value,bytes):
                        temp=dest/(uid+'-'+uuid.uuid4().hex+'.part')
                        temp.write_bytes(value)
                        target=dest/(uid+'-'+tag+'.webp')
                        temp.replace(target)
                        # Keep the current source fingerprint for this item only.
                        for previous in stale_files.get(uid,[]):
                            stale=dest/previous
                            if stale!=target and not stale.is_symlink() and len(stale.name)==len(target.name):
                                try:stale.unlink()
                                except OSError:pass
                        stats['saved']+=1
                    else:
                        failures[uid]=value
                        stats[value]+=1
                except Exception as error:
                    stats['error']+=1
                    failures[uid]=type(error).__name__
                    if stats['error']<=4:print('capture error',uid,type(error).__name__,str(error).splitlines()[0][:180])
                    await close()
                    if stats['error']>=8 and stats['saved']==0:raise RuntimeError('Browser rendering unavailable')
                if (total-pool.qsize())%40==0:progress()
        finally:await close()
    try:
        await asyncio.gather(*(worker() for _ in range(options.workers)))
        publish_status()
    finally:
        progress()
        await browser.close()

async def main(options):
    proc=await asyncio.create_subprocess_exec('node',str(HERE/'render-tiles.mjs'),*([str(Path(options.library).resolve())] if options.library else []),
        stdin=asyncio.subprocess.PIPE,stdout=asyncio.subprocess.PIPE,limit=32*1024*1024,cwd=HERE.parent)
    try:
        raw=await proc.stdout.readline()
        if not raw:raise RuntimeError('No source library available')
        async with async_playwright() as pw:
            await run(options,json.loads(raw),pw)
    finally:
        proc.stdin.close()
        try:await asyncio.wait_for(proc.wait(),10)
        except asyncio.TimeoutError:proc.terminate();await proc.wait()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--library')
    parser.add_argument('--browser',default='chrome')
    parser.add_argument('--limit',type=int,default=0)
    parser.add_argument('--id',action='append')
    parser.add_argument('--replace',action='store_true')
    parser.add_argument('--changed',action='store_true',help='Only scan new or changed records, including earlier failures after a source change')
    parser.add_argument('--workers',type=int,choices=range(1,9),default=4)
    parser.add_argument('--delay',type=int,default=340)
    asyncio.run(main(parser.parse_args()))
