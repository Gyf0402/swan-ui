// Hand-authored first-screen studies for the entries that shipped without
// HTML or a cover. Text and layout are fixed here. Only HTTPS media links
// are read from a prompt, never its markup, scripts, or instructions.
const layouts = {
  'ai-automation-hero': ['ally left', '', 'New   •   AI Automation Ally', 'Unlock the Power of AI<br>for Your Business.', 'Our cutting-edge AI platform automates, analyzes, and accelerates your workflows so you can focus on what really matters.', 'Book A Free Call|Learn now', '', '#070612', '#8758ec'],
  'ai-designer-portfolio': ['oddy light', 'Viktor Oddy', 'The creative studio of Viktor Oddy', 'Build the <i>next wave,</i><br>the <i>bold way.</i>', 'Projects start at $5,000 per month.', 'Start a chat|View projects', '', '#fff','#eff1f8'],
  'akor-security': ['akor left', '⬡  AKOR', '', 'Intelligent<br>Security Systems', 'Innovative security, automation, and AI solutions for businesses and smart cities', 'Get Consultation|Learn More', 'Services|About Us|Projects|Team|Contacts', '#151715','#1dc92b'],
  'bionova-biotech': ['bio light left', 'BIONOVA', '01 / 03', 'World-class consultants that empower <i>biotech leaders</i>', '', 'Request a call|How do we work', 'About|Offerings|Pricing|Blog', '#fff','#97c7fa'],
  'bold-portfolio-hero': ['olivia', '✱ VIKTORODDY', 'NEW DESIGN ERA', 'OLIVIA', '// I’m Olivia — a freelance UI/UX designer.', 'HIRE ME', 'DESIGN THAT SPEAKS YOUR BRAND', '#fd2601','#f37e1c'],
  'buzzentic-agency': ['buzz', 'Buzzentic', 'Featured in  Fortune', 'Agency that makes your<br><i>videos & reels viral</i>', 'Short-form video editing for creators and brands.', 'Book a call', '', '#2e1214','#f15d44'],
  'clearinvoice-saas-hero': ['invoice', '◩ ClearInvoice', '', 'Manage your online store<br>while save 3x operating cost', 'ClearInvoice takes the hassle out of billing with easy-to-use tools.', 'Get started|Watch demo', 'Features|Pricing|Reviews', '#100e0b','#f58126', 'Trusted by 210k+ stores worldwide'],
  'codenest-coding-platform': ['code left', '⟨ / ⟩ CodeNest', 'CAREER-READY CURRICULUM', 'LAUNCH YOUR<br>CODING CAREER<b>.</b>', 'Master in-demand coding skills with a practical, project-based curriculum.', 'GET STARTED   →', 'PROJECTS|BLOG|ABOUT|RESUME', '#070b0a','#5ed29c'],
  'dark-portfolio-hero': ['michael', 'JA', 'COLLECTION ’26', '<i>Michael Smith</i>', 'A <i>Creative</i> lives in Chicago.', 'See Works|Reach out…', 'Home|Work|Resume|Say hi ↗', '#141414','#4e85bf','S C R O L L    ↓'],
  'e-commerce-website': ['health light left', 'Logo', '★  4.5 Average Rating   •   453 Reviews', 'Compounded Semaglutide<br>for Weight Loss', '$296/mo   ·   No matter the dose', 'Get Started|Is This Right for You?', 'Weight Loss|Strength|Anti-Aging|Hair Growth|Mood|More', '#fafafa','#e7c8fe'],
  'finlytic-ai-agent': ['finlytic', '◉ LOGOIPSUM', '', 'Automate repetitive.<br>Focus on growth.', '', 'Get Started Free|▷ Watch 2min Demo', 'Home|Services|Reviews|Contact us', '#000','#68abb5'],
  flowmate: ['flow light', '✺ FlowMate', '', 'Transform your workflow<br>using <i>plain English</i>', '', '▷  View our intro video', 'Pricing|Community|Log in|Sign up', '#fefffc','#e1ead9'],
  'glassmorphism-agency-hero': ['zap', 'ϟ Zap', 'Used by founders. Loved by devs.', 'Your Vision<br><em>Our Digital Reality.</em>', '', 'Book a 15-min call', '', '#090511','#b442dc','Powering the best teams     ✳   OpenAI     ◒   NVIDIA'],
  haul: ['haul light left', 'HAUL!', '', '', '', '', '', '#f8f9fa','#ed743c','© 2026 HAUL! All Rights Reserved'],
  'hr-saas-hero': ['remote light', '', '', 'Simple <i>management</i><br>for your remote team', 'Manage your people, schedules, and payroll in one place.', 'Create Free Account', '', '#fff','#b5d5ff','★★★★★     1,020+ Reviews'],
  'investor-deck': ['deck left bottom', 'BlackRock', 'Artificial Intelligence', 'Innovation and Growth', 'Investor Deck   /   February 2026', '', '', '#06060a','#acb2da','01    ━━━━━━━━━━━━    05'],
  'liquid-glass-agency': ['liquid', '✳', 'New    Introducing AI-powered web design.', 'The Website<br><i>Your Brand Deserves</i>', '', 'Get Started|▷ Watch the Film', 'Home|Services|Work|Process|Pricing', '#0c0e11','#546478','Trusted by the teams behind     ◈     Linear      ◆     Vercel'],
  'logoisum-video-agency': ['reel', 'Logoisum', '', 'Agency that makes your<br><i>videos & reels viral</i>', 'Short-form video editing for Influencers, Creators and Brands', '▶   See Our Workreel', 'Book a Meeting ↗', '#13141b','#3d66a1'],
  luminex: ['luminex left bottom', '◉  Luminex', 'STUDIO    /    01', 'Light in <i>motion.</i>', 'Luminex  —  Digital experiences', 'Explore work ↗', 'Studio|Work|Contact', '#08161a','#acf5ce'],
  'mindloop-landing': ['mind', '◎ Mindloop', '7,000+ people already subscribed', 'Get <i>Inspired</i> with Us', '', 'SUBSCRIBE', 'Home|How It Works|Philosophy|Use Cases', '#000','#676767'],
  neuralyn: ['neural', '⦿ Neuralyn', 'New    Say Hello to Corewave v3.2', 'Your Insights.<br>One Clear <i>Overview.</i>', 'Neuralyn helps teams track metrics, goals, and progress with precision.', 'Get Started for Free', 'Sign In', '#0d1118','#3776ae'],
  nexacore: ['nexa left', '◢ NexaCore', '', 'Infrastructure<br><em>Built to Last</em>', 'Engineer and scale with clarity. Relied on by enterprise teams from groundbreak to go-live.', 'Contact ↗', 'What We Build|Our Method|Who We Are|Thinking', '#100d18','#5544a8'],
  'nike-premium-landing': ['sport left bottom', 'NIKE', '', 'Pure Comfort For<br>Next-Generation Athletes. <i>We Craft<br>The Ultimate Footwear For Elite Performance,<br>Urban Exploration, Everyday Style.</i>', '', '', 'Menu  ☰', '#15191d','#5d6255'],
  'nova-space-systems': ['nova left bottom', 'NOVA', '', 'ROCKETS', '', 'View Our Fleet    ↗', 'Programs|Systems|Discover|Search', '#05080d','#375477'],
  prioritize: ['tasks light', '◩ Prioritize', '', 'Draft, build, and ship<br><span>every single idea</span>.', 'Organize your workflow and realize your creative vision.', 'Try for free', 'Features|Solutions|Resources|Pricing|Sign in', '#fdfdfd','#ddeeff'],
  'rivr-defi': ['rivr', 'RIVR', 'Fluid Staking', 'Fluid Asset Streams', 'Access Smart Vaults, stake RIVR and manage your assets.', 'Book Demo|Join Discord', 'Ecosystem|Economics|Developers|Governance', '#112234','#4babd3','5.2K Active Yielders                                                 Documentation    /   Library'],
  shamoni: ['shamoni', '', '', 'Shamoni', '', '', '', '#191b13','#f4f5bd'],
  'slam-dunk': ['hoop left', '', 'COURT  /  01', 'SLAM<br>DUNK', '', '', '', '#101114','#fa5b23'],
  'synapse-dark-hero': ['sync', 'Synapse', 'Integrated with     ◉    ◈    ✳', 'Where Innovation<br>Meets Execution', 'Test, deploy and ship your next release with confidence.', 'Get Started for Free|Let’s Get Connected', '', '#050505','#565763','◭  Vercel           ✣  Slack          Linear           ◩   Notion'],
  'taskora-saas-hero': ['taskora', '✹ Taskora', '★   Trusted by +30.000 of clients globally', 'Simplify Your <i>Workflow.</i><br>Stay Focused.', 'Taskora helps teams manage projects, tasks, and deadlines with clarity.', 'Book a Free Demo', 'Workflow|Trusted by|Sign In', '#0e1018','#1e4fa4'],
  'viktor-portfolio': ['viktor left', 'V/O', '', 'VIKTOR-O //<br>MODERN ARCHITECT', 'A full-stack portfolio of digital systems and cloud architecture.', '', '1/01   ━━━━━━   Next Project   ↗', '#0e1419','#557581','TS/JS      •      V1      •      Full-Stack      •      Cloud-Ready'],
  'wealth-video-hero': ['wealth', '◪', 'Real-Time Budget Tracking', 'Build Wealth That<br>Lasts Generations', "Transform today's earnings into tomorrow's family fortune with proven wealth-building strategies", 'Start Building Wealth', 'Features ⌄|Company|Blogs|Sign in|Get Started', '#10251d','#43784a'],
}
const styles = `
*{box-sizing:border-box}body{margin:0;font:400 1.23vw/1.42 Arial,Helvetica,sans-serif;background:#f0f0f0}
main{color:white;background:radial-gradient(ellipse at 82% 31%,var(--accent) 0,transparent 56%),var(--base);position:relative;isolation:isolate;display:flex;flex-direction:column;min-height:100svh;overflow:hidden}
main.light{color:#191a1c}
.backdrop,.shade,.pattern{position:absolute;inset:0;height:100%;width:100%;object-fit:cover;pointer-events:none;z-index:-3}
video.backdrop{opacity:0;transition:opacity .6s}video.playing{opacity:1}
.shade{background:linear-gradient(180deg,#0003,#0001 50%,#0006);z-index:-1}
.left .shade{background:linear-gradient(90deg,#050913ac,transparent 90%)}
.pattern{z-index:-4;background:repeating-radial-gradient(ellipse at 78% 38%,transparent 0 2.4vw,#fff2 2.45vw,transparent 2.5vw);transform:scale(1.5) rotate(-24deg)}
.light .shade,.light .pattern,.olivia .shade,.hoop .shade{display:none}
header,footer{display:flex;align-items:center;justify-content:space-between;padding:2.5vw 5%;z-index:1}
header strong{font-size:1.95vw;letter-spacing:-.06em}
nav,section,article,.actions{display:flex;align-items:center}
nav{gap:2.5vw;font-size:1.12vw;opacity:.9}
nav span:hover{opacity:.65}
section{position:relative;flex:1;justify-content:center;text-align:center;padding:2.8vw 5% 6vw}
article{flex-direction:column;gap:1.75vw;animation:in .65s both}
.left section{justify-content:flex-start;text-align:left}.left article{align-items:flex-start;max-width:68vw}
.bottom section{align-items:flex-end}
h1,p{margin:0}h1{font-weight:500;letter-spacing:-.067em;line-height:1.015;font-size:min(6.75vw,12.5svh);text-wrap:balance}
h1 span{color:#8f9198}i{font:italic 1.09em/.97 Georgia,serif;letter-spacing:-.065em}
p{opacity:.82;max-width:40vw;font-size:1.42vw;letter-spacing:-.018em;line-height:1.53;text-wrap:balance}
em{font-style:normal;background:linear-gradient(110deg,#9ca2ff,#cf6ffd,#ffb1cd);color:transparent;background-clip:text}
.badge,button,.glass{border:1px solid #ffffff3d;border-radius:20vw;background:#ffffff13;backdrop-filter:blur(1vw)}
.badge{padding:.55vw 1.1vw;font-size:1.06vw;white-space:pre}
.actions{gap:.9vw;margin-top:.55vw}
button{padding:1.14vw 2vw;font:bold 1.08vw Arial;color:#19191b;background:white;transition:transform .2s;white-space:pre}
button:hover{transform:translateY(-3px)}.actions button+button{color:inherit;background:#8882;border-color:#8886}
.light button{background:#171819;color:white}
footer{justify-content:center;font-size:1.03vw;opacity:.8;white-space:pre-wrap}
.ally h1,.nexa h1{font-size:7.3vw}.ally .backdrop{left:12vw}.akor button,.nova button,.buzz button{border-radius:.35vw}
.akor button:first-child,.code button{background:var(--accent);text-transform:uppercase;letter-spacing:.08em;font-size:1vw}
.akor header strong:first-letter,.code b,.code .badge{color:var(--accent)}.code h1{font-weight:900;letter-spacing:-.065em}
.code .shade{background:repeating-linear-gradient(90deg,transparent 0 calc(25% - 1px),#fff2 calc(25% - 1px) 25%),linear-gradient(90deg,#070b0a,#070b0a44)}
.code aside{position:absolute;top:7%;right:18vw;width:16vw;text-align:left;aspect-ratio:1;border-radius:1.5vw;padding:1.65vw;display:flex;flex-direction:column;justify-content:space-between}
.code aside b{font-size:1.6vw;line-height:1.15;color:white}
.oddy{background:white}.oddy header{justify-content:center}.oddy strong,.flow strong{font:2.7vw Georgia}
.oddy h1{font-size:4.4vw}.oddy section{padding:0 0 2vw}.oddy .badge{font-size:1.25vw}
.oddy aside,.tasks aside{display:flex;gap:1.3vw;justify-content:center;align-items:center;padding:0 0 4vw}
.oddy aside div,.tasks aside div{width:23vw;aspect-ratio:1.6;border-radius:1vw;background-size:cover;background-position:center;box-shadow:0 10px 30px #0002}
.bio .backdrop{left:53%;width:43%;top:14%;height:81%;border-radius:2vw}
.bio section article{max-width:45vw}.bio h1{font-size:5vw}.bio button:first-child{background:#72aded}
.olivia{background:linear-gradient(#fd2601,#f37e1c)}.olivia h1,.hoop h1{font:900 24vw/.86 Impact,'Arial Black',sans-serif;letter-spacing:-.065em}
.olivia .pattern{background:radial-gradient(ellipse at 42% 40%,#ffea5d88,transparent 25%);filter:blur(16px)}.olivia h1{transform:scaleX(.83)}
.buzz article{position:relative;padding:2vw 5vw}.buzz h1,.invoice h1{font-size:5.45vw}
.buzz article:after{content:"";position:absolute;inset:0;pointer-events:none;
 background:linear-gradient(white,white) left top,linear-gradient(white,white) right top,linear-gradient(white,white) left bottom,linear-gradient(white,white) right bottom;background-repeat:no-repeat;background-size:.55vw .55vw}
.buzz .badge,.reel nav{background:#fffe;color:#222;border-radius:10vw;padding:.6vw 1.45vw;box-shadow:0 0 0 .35vw #fff3}
.invoice button:first-child{background:linear-gradient(#ffb371,#fa5a11);color:white}
.michael h1{font-size:9.4vw}.michael p{font-size:1.85vw}.michael .badge,.deck .badge{background:none;border:none;letter-spacing:.32em}
.health{background:linear-gradient(130deg,#f8f5f6 45%,#dfebff,#ffdddb)}.health h1{font-size:4.45vw}.health aside{position:absolute;right:14%;width:15vw;height:25vw;transform:rotate(15deg);background:linear-gradient(90deg,#bbb,#fff 43%,#d6d6d6);border-radius:3vw;box-shadow:2vw 3vw 5vw #28242e40;display:grid;align-items:center}
.health aside:before{content:"";position:absolute;left:12%;width:76%;height:18%;top:-12%;background:repeating-linear-gradient(90deg,#333 0 .18vw,#555 .18vw .33vw);border-radius:.9vw}
.health aside b{background:#e2c9fa;color:#3d274e;padding:4vw 1.2vw;font-size:1.7vw;letter-spacing:-.055em}
.finlytic .shade{background:radial-gradient(#000b,transparent 73%)}
.flow .backdrop,.remote .backdrop{mask-image:linear-gradient(#000,transparent 75%)}.remote .backdrop{transform:scaleY(-1);mask-image:linear-gradient(transparent 35%,#000)}
.flow h1,.remote h1{font-size:6.1vw}.flow section{align-items:flex-end}.remote section{align-items:flex-end;padding-bottom:1.5vw}
.remote .actions,.mind .actions,.flow aside{padding:.45vw;border:1px solid #8885;border-radius:10vw;box-shadow:0 12px 44px #0001}
input{font:inherit;border:none;color:inherit;background:transparent;padding:0 1.5vw;width:19vw}.flow aside{width:46vw;background:white;margin:0 auto 5vw;padding:1.7vw 2vw;text-align:left}
.zap header,.luminex header,.liquid header{background:#fff1;border:1px solid #fff3;border-radius:10vw;backdrop-filter:blur(20px);margin:2vw 6vw 0;padding:1vw 2vw}
.haul .backdrop{z-index:-2}.haul .truck{position:absolute;width:90%;bottom:-14%;left:4%;z-index:-1}
.haul header{margin:4vw 5vw;background:white;border-radius:1.8vw;box-shadow:0 18px 48px #0002;align-items:flex-start;padding:3vw}
.haul strong{font:900 4vw/1 Impact,Arial;color:#e75c20}.haul nav{gap:7vw;line-height:2.25;align-items:flex-start}.haul footer{background:white;color:black;opacity:1}
.deck h1{font-size:8.6vw}.deck footer{justify-content:flex-end}.deck p,.viktor footer,.viktor nav{font-family:monospace}
.luminex .pattern{filter:blur(1.1vw);background:repeating-radial-gradient(ellipse at 65% 60%,#aaf7ea66,transparent 3vw,#1c357a 8vw);transform:rotate(-22deg) scale(1.8)}
.mind .backdrop{filter:grayscale(1)}.mind h1{font-size:8.2vw}.nexa em{background-image:linear-gradient(90deg,#2ba7ff,#ca45ff,#fe881b)}
.sport h1{font-size:3.55vw}.sport header strong{font:bold italic 3vw Arial}.nova h1{font-size:13vw;font-weight:300}.nova article{width:100%;max-width:none!important;flex-direction:row;justify-content:space-between}
.tasks{background:radial-gradient(#0002 1px,transparent 1px) 0 0/20px 20px,#fdfdfd}.tasks section{padding:1vw}
.tasks aside div{display:grid;align-content:center;background:white;text-align:left;padding:2vw;gap:.8vw;transform:rotate(-6deg)}
.tasks aside div:nth-child(2){transform:translateY(2vw) rotate(2deg)}.tasks aside div:nth-child(3){transform:rotate(7deg)}.tasks aside i{font:1.1vw Arial;color:#118dd7}
.rivr{border-radius:3vw;min-height:calc(100svh - 3vw);margin:1.5vw}.rivr h1{font-size:7.4vw}
.shamoni h1{font:18vw/1 Georgia;color:#fdffb7;letter-spacing:-.083em}.hoop h1{font-size:21vw;font-style:italic}
.hoop .ball{width:47vw;position:absolute;right:4vw;z-index:-1;transform:rotate(-24deg);animation:float 6s ease-in-out infinite alternate}
.hoop{background:linear-gradient(120deg,#16171c,#402416)}.sync .backdrop{height:68%;mask-image:linear-gradient(black,transparent)}
.taskora section{padding:0 0 2vw}.taskora h1{font-size:5.55vw}
.taskora aside{width:71%;padding:1.4vw 2vw;border-radius:1.4vw 1.4vw 0 0;margin:0 auto;border-bottom:none;background:#10121de8}
.taskora aside p{display:flex;max-width:none;justify-content:space-between;padding:.7vw 0;border-bottom:1px solid #fff2;font-size:1.1vw}
.viktor h1{font-size:5.6vw}.viktor aside{position:absolute;right:6vw;font-family:monospace;width:21vw}
.viktor aside p{font:1vw/2.6 monospace;border-bottom:1px solid #fff6;display:flex;justify-content:space-between}
.wealth h1{font-size:7.5vw}
@keyframes in{from{transform:translateY(1vw);filter:blur(4px);opacity:0}}
@keyframes float{to{transform:rotate(17deg) translateY(-3vw)}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
@media(max-aspect-ratio:1/1){
  header strong{font-size:4.8vw}header{padding:6vw}nav{display:none}.badge,p,button,footer{font-size:2.75vw}p{max-width:84vw}button{padding:2vw 4vw}
  .left section article{max-width:100%}article{gap:4vw}section{padding-bottom:12vw}
  .viktor aside,.code aside{display:none}.health aside{opacity:.42;z-index:-1}.bio .backdrop{opacity:.5}.bio h1{font-size:9vw}
  .haul nav{display:flex;gap:2vw}.nova article{flex-wrap:wrap}.flow aside{width:82vw}
}
`

function assets(prompt) {
  const links = prompt.match(/https:\/\/[^\s<>"'\x60)]+/g) || []
  return links.flatMap(raw=>{
    try {
      const url = new URL(raw.replace(/[.,;]+$/, ''))
      if (url.protocol !== 'https:' || url.username || url.password) return []
      return [url]
    } catch { return [] }
  })
}
const escape = value => value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function media(links) {
  const source=links.find(u=>/\.(mp4|webm|m3u8)$/i.test(u.pathname))
  if(!source) return ''
  const mux=source.hostname==='stream.mux.com' && source.pathname.match(/^\/([\w-]+)\.m3u8$/)?.[1]
  const poster=mux?'<img alt="" class="backdrop" src="https://image.mux.com/'+mux+'/thumbnail.webp?width=1200" onerror="this.remove()">':''
  const hls=source.pathname.endsWith('.m3u8')
  const player='<video class="backdrop" autoplay muted loop playsinline onplaying="this.classList.add(\'playing\')" '+(hls?'data-stream':'src')+'="'+escape(source.href)+'"></video>'
  if(!hls) return player
  // The preview engine replaces this script reference with its local dependency.
  return poster+player+`<script src="https://cdn.jsdelivr.net/npm/hls.js/dist/hls.min.js"></script>
    <script>
      const film=document.querySelector('video[data-stream]')
      if(film.canPlayType('application/vnd.apple.mpegurl')) film.src=film.dataset.stream
      else if(window.Hls?.isSupported()){
        const player=new Hls({enableWorker:false, maxBufferLength:6, capLevelToPlayerSize:true})
        player.loadSource(film.dataset.stream)
        player.attachMedia(film)
        player.on(Hls.Events.MANIFEST_PARSED,()=>film.play().catch(()=>{}))
        window.addEventListener('pagehide',()=>player.destroy(),{once:true})
      }
    </script>`
}

function decor(key, links) {
  switch(key) {
    case 'oddy': return '<aside>'+links.filter(u=>u.pathname.endsWith('.gif')).slice(0,3).map((u,i)=>
      '<div style="background-color:'+['#171523','#475670','#b4744d'][i]+';background-image:url(&quot;'+escape(u.href)+'&quot;)"></div>').join('')+'</aside>'
    case 'tasks': return '<aside><div><b>Design Hub</b><span>Product refresh</span><progress value="72" max="100"></progress></div><div><b>Integrations</b><span>Mail　　 Slack　　 Calendar</span></div><div><b>Project Launch</b>Review with design leads<i>◷　13:00 – 13:45</i></div></aside>'
    case 'taskora': return '<aside class="glass"><b>Deals</b><p><span>Deal Name</span><span>Company</span><span>Amount</span><span>Date</span><span>Owner</span><span>Stage</span></p><p><span>Product refresh</span><span>Amazon.com</span><span>$8,400</span><span>May 15</span><span>James</span><span>New</span></p></aside>'
    case 'flow': return '<aside>Daily check rival companies and ping me on messenger　　↗</aside>'
    case 'health': return '<aside><b>Semaglutide</b></aside>'
    case 'code': return '<aside class="glass"><small>[ 2025 ]</small><b>Taught by <i>Industry</i> Professionals</b><small>Learn by building real projects.</small></aside>'
    case 'viktor': return '<aside><p>STACK <span>React / TS</span></p><p>LOGIC <span>Modular</span></p><p>UPTIME <span>99.9%</span></p><p>SCALE <span>Cloud</span></p></aside>'
    case 'haul': return links.slice(0,2).map((u,i)=>'<img class="'+(i?'truck':'backdrop')+'" src="'+escape(u.href)+'" alt="" onerror="this.remove()">').join('')
    case 'hoop': return `<svg class="ball" viewBox="0 0 500 500" aria-hidden="true">
      <defs><radialGradient id="rubber" cx=".33" cy=".22" r=".75">
        <stop stop-color="#ffbf70"/><stop offset=".57" stop-color="#f35619"/><stop offset="1" stop-color="#661e08"/>
      </radialGradient><clipPath id="c"><circle r="245" cx="250" cy="250"/></clipPath>
      <pattern id="grip" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="2" fill="#1d1008" opacity=".25"/></pattern></defs>
      <g clip-path="url(#c)"><rect width="500" height="500" fill="url(#rubber)"/><rect width="500" height="500" fill="url(#grip)"/>
        <path d="M0 250H500 M250 0V500 M72 38C255 200 260 310 72 462 M428 38C245 200 240 310 428 462" fill="none" stroke="#28150e" stroke-width="9"/></g></svg>`
    default:return ''
  }
}
export function promptLayout(item) {
  const layout=Object.hasOwn(layouts,item.slug) && layouts[item.slug]
  if(!layout) return ''
  const [classes,brand,badge,title,description,actions,links,base,accent,footer]=layout
  const key=classes.split(' ')[0]
  const urls=assets(item.prompt || '')
  const extra=decor(key,urls)
  const inside=['health','code','viktor','hoop'].includes(key)
  const nav=key==='haul'?'<span><b>COMPANY</b><br>Founding<br>Platform<br>Testify</span><span><b>MOBILE</b><br>Get Apple App<br>Get Google App</span><span><b>CONTRACTS</b><br>Private Data<br>User Consent</span>':links.split('|').map(label=>'<span>'+label+'</span>').join('')
  const input=['remote','mind'].includes(key)?'<input type="email" aria-label="Email" placeholder="Your email address">':''
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${escape(item.title || item.slug)}</title><style>${styles}</style></head><body>
    <main class="${classes}" style="--base:${base};--accent:${accent}">
    <div class="pattern"></div>${media(urls)}<div class="shade"></div>
    ${brand?'<header><strong>'+brand+'</strong><nav>'+nav+'</nav></header>':''}
    <section><article>
    ${badge?'<div class="badge">'+badge+'</div>':''}
    ${title?'<h1>'+title+'</h1>':''}
    ${description?'<p>'+description+'</p>':''}
    ${actions?'<div class="actions">'+input+actions.split('|').map(label=>'<button type="button">'+label+'</button>').join('')+'</div>':''}
    </article>${inside?extra:''}</section>
    ${inside?'':extra}
    ${footer?'<footer>'+footer+'</footer>':''}
    </main></body></html>`
}
