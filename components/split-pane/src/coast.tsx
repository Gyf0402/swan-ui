import { useId } from 'react'

// A local illustration. Each copy owns its paint servers, including in Studio.
export function Coast() {
  const uid = useId()
  const paint = (name: string) => 'url(#' + uid + name + ')'
  return <div className="swp-coast">
    <svg role="img" aria-label="暮色中的白塔立在礁石上，海鸥掠过远处的帆船"
      viewBox="0 0 640 640" preserveAspectRatio="xMidYMid slice" width="100%" height="100%">
      <defs>
        <linearGradient id={uid + 'sky'} x2="0" y2="1">
          <stop stopColor="var(--sky)"/><stop offset=".68" stopColor="var(--mist)"/>
          <stop offset="1" stopColor="var(--dusk)"/>
        </linearGradient>
        <linearGradient id={uid + 'sea'} x2=".4" y2="1">
          <stop stopColor="var(--surf)"/><stop offset=".58" stopColor="var(--sea)"/>
          <stop offset="1" stopColor="var(--deep)"/>
        </linearGradient>
        <linearGradient id={uid + 'path'} x2="0" y2="1">
          <stop stopColor="#fff4c4" stopOpacity=".94"/><stop offset="1" stopColor="#ffcf96" stopOpacity="0"/>
        </linearGradient>
      </defs>
      <path fill={paint('sky')} d="M0 0h640v376H0z"/>
      <circle cx="418" cy="274" r="94" fill="#fff6c0" opacity=".11"/>
      <circle cx="418" cy="274" r="68" fill="var(--sun)"/>
      <g fill="var(--sun)" opacity=".63">
        <path d="M-10 137h211l-53-8-35-1-27-8-40 2-56-12zM133 151h94l-19-4-46-1z"/>
        <path d="M650 195H475l59-9 37 1 60-12h19zM412 206h135l-44-4-63 1zM364 322h206l-89-6-51 2z"/>
      </g>
      <g fill="none" stroke="var(--bird)" strokeLinecap="round">
        <path d="M320 159q14-4 21 6 4-13 23-17M372 130q9-2 15 3 2-8 13-10" strokeWidth="3.8"/>
        <path d="M357 186q8-2 13 4 3-8 12-9M132 220q9 0 13 5 4-7 13-7" strokeWidth="3"/>
      </g>
      <path d="M0 310 39 292l43 4 79 35 37 6 58 21 71 12H0zM640 277l-46 6-24 10-23 2-51 38-42 12-60 19-42 2-16 10h304z" fill="var(--far)"/>
      <path d="m640 315-64-3-23 16-34 7-55 22-44 5-27 14h247zM0 332l54-10 52 12 29-4 77 39H0z" fill="var(--sea)" opacity=".64"/>
      <path d="M0 369h640v271H0z" fill={paint('sea')}/>
      <path fill={paint('path')} d="M370 369h95l-24 6 35 5-42 4 65 8-98-1 69 10-34 6 49 9-63 6 50 5-79 3 61 6-30 8 48 10-66 8-18 20 10 32-77-5 49-26-28-8 28-10-22-11 47-9-41-6 35-8-21-7 22-7-46-9 53-4-51-7 40-6-33-4 47-4z"/>
      <g fill="none" stroke="#fff8dc" opacity=".58" strokeLinecap="round">
        {Array.from({ length: 29 }, (_, i) =>
          <path key={i} strokeWidth={1 + i % 3} d={'M' + (285 + i * 97 % 334) + ' ' + (375 + i * 31 % 201) + 'h' + (13 + i * 19 % 81)}/>
        )}
      </g>
      <g transform="translate(504 424)">
        <path d="M0 0h47l-10 8H9z" fill="var(--rock)"/>
        <path d="M23-55v51H2z" fill="#fff7e0"/><path d="M27-40v36h17z" fill="#ffc597"/>
        <path d="M6 12h27l-15 5z" fill="var(--deep)" opacity=".55"/>
      </g>
      <path d="M0 349q49-7 93 9l45-9 46 7 47-7 73 12 16 23 39 14 10 24 25 12-5 9-37 4-43 39-69 25L98 568 0 551z" fill="var(--rock)"/>
      <path d="m0 358 67-9 93 11 38-17 68 1 47 13 11 24-48-9-42 26-33-17-15 13-42-6-26-11-76 9-42-7z" fill="var(--grass)"/>
      <path d="m193 397 29 3-23 44-44 19zM245 408l35-29 29 7-34 21-17 47-39 23zM296 444l11-41 29-14 23 14-33-1zM46 395l76-10-34 57-42 35 20-60z" fill="var(--stone)"/>
      {/* Keeper's cottage and striped tower */}
      <path d="M147 313h63v37h-63z" fill="#e8d1b5"/><path d="m202 314 20-22 21 22v35h-41z" fill="#fff1d4"/>
      <path d="m132 315 22-25h70l22 25h-7l-18-18-17 18z" fill="#c84332"/>
      <path d="M163 323h8v13h-8zm20 0h8v13h-8zm32-1h11v27h-11z" fill="#1c3441"/>
      <g transform="translate(267 210)">
        <path d="M-17 27h34l13 118h-60z" fill="#fff8dc"/>
        <path d="M-20 54h40l3 28h-46zM-27 113h54l1 12h-56z" fill="#eb5436"/>
        <path d="M-17 27H2l-7 118h-25z" fill="#253b57" opacity=".26"/>
        <path d="M-20 21h40l-3 9h-34zM-15-5h30v26h-30zM-21-4 0-22 21-4z" fill="#172f3c"/>
        <path d="M-11 0h9v15h-9zM2 0h9v15H2z" fill="#ffcf66"/>
        <path d="M-4 37h6v10h-6zM-4 91h6v11h-6zM-6 145v-12q6-8 12 0v12z" fill="#183443"/>
        <path d="M0-34v15m-23 40V10h46v11m-49 1h52" fill="none" stroke="#142d3d" strokeWidth="3"/>
        <path d="m9 4 247-42v87L9 14z" fill="#fff3aa" opacity="var(--beam)"/>
      </g>
      <path d="M0 460q90-73 167-22l45 23-88 44 146-6 44-46 31-11 31 4-54 28-22 37-130 67L0 585z" fill="var(--deep)"/>
      <path d="M42 570q86-44 170-34l88-26 27-24 62-33M250 557q53-4 91-46l27-9" stroke="#fff9d6" strokeWidth="4" opacity=".68" fill="none"/>
      <path d="m501 574 22-43 43-14 23 4 25-20 26-6v145H0V501l51 10 19 28 51 1 90 54 73 4 66 31 61-6z" fill="var(--ink)"/>
      <g fill="var(--ink)">
        {Array.from({ length: 20 }, (_, i) =>
          <path key={i} transform={'translate(' + (i < 10 ? i*17 : i*15+345) + ' ' + (i < 10 ? 522+i*6 : 620-i*5) + ') rotate(' + (i*17%52-22) + ')'}
            d="M0 0Q-24-55-9-85Q-2-64 0-19Q2-65 17-73Q14-28 0 0"/>
        )}
      </g>
    </svg>
  </div>
}

export function Journal() {
  return <article className="swp-journal">
    <div className="swp-issue"><span>海岸手记</span><span>第 03 篇</span></div>
    <h3>等白塔亮灯</h3>
    <p>我们上岛的时候，退潮才刚开始。船老大把一圈湿漉漉的缆绳抛上岸，指了指山脊上的白塔。</p>
    <blockquote>“天黑前，坐到那块平石头上去。”</blockquote>
    <p>平石头朝西。坐下来，鞋尖正好挡住半个港口。潮水在下面翻动石子，哗啦一声，停一会儿，再哗啦一声。</p>
    <p>五点四十二分，一艘白帆船慢慢驶进太阳落在海上的那条小路。我低头找铅笔，再抬头，桅杆上已经挂满了金光。</p>
    <p>塔灯亮起来时，身后有人轻轻拍了两下手。转过身才发现，船老大也坐在这里，手里捧着一只冒热气的搪瓷杯。</p>
    <p>回程的船上，我把最后一笔橘红留给了杯沿。</p>
    <div className="swp-end" aria-hidden="true">✦</div>
  </article>
}
