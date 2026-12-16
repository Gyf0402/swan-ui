import { readFile } from 'node:fs/promises'

// Only the published feature and two bundled brand assets may enter a card.
// No uploaded images, remote URLs or private collection thumbnails are loaded.
const palette={
  sea:['#1452df','#89cafb','#ecf3ff'],
  iris:['#6433cf','#cbacfc','#f1ebff'],
  citrus:['#b64e13','#feb07b','#fff1da'],
  ink:['#212e48','#91a5cd','#ebeff5'],
}
const labels={
  zh:['本期专题','件精选作品'],en:['In focus','curated works'],ja:['今回の特集','件のピックアップ'],
  ko:['이달의 특집','개의 추천 작품'],tr:['Özel seçki','seçili çalışma'],
}
const font=(weight,size,locale)=>weight+' '+size+'px "DejaVu Sans", "Arial", '+
  (locale==='ko'?'"Malgun Gothic", "Noto Sans CJK KR", ':locale==='ja'?'"Yu Gothic", "Noto Sans CJK JP", ':'')+
  '"Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif'
const sanitize=s=>s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\s]+/gu,' ').trim()
function lines(ctx,text,width,max){
  const glyphs=new Intl.Segmenter('und',{granularity:'grapheme'})
  const tokens=new Intl.Segmenter('und',{granularity:'word'}).segment(sanitize(text))
  const parts=[]
  for(const {segment} of tokens){
    if(parts.length&&/^[，。…！？，、）」』”.,!?:;)]$/u.test(segment))parts[parts.length-1]+=segment
    else if(ctx.measureText(segment).width>width||/[\u3040-\u9fff]/u.test(segment)){
      parts.push(...[...glyphs.segment(segment)].map(p=>p.segment))
    }else parts.push(segment)
  }
  const result=[]
  let row=''
  for(const p of parts){
    if(row&&ctx.measureText(row+p).width>width){
      if(result.length>=max-1){
        const letters=[...glyphs.segment(row.trimEnd())].map(p=>p.segment)
        while(letters.length&&ctx.measureText(letters.join('')+'…').width>width)letters.pop()
        return [...result,letters.join('')+'…']
      }
      result.push(row.trimEnd());row=''
    }
    if(p!==' '||row)row+=p
  }
  return row?[...result,row]:result
}

async function artwork(){
  // Same lazy native dependency as uploads. Public HTML and health checks
  // should boot even in a restricted process that cannot load native addons.
  const {createCanvas,loadImage}=await import('@napi-rs/canvas')
  const dir=new URL('../../liquid-glass/src/',import.meta.url)
  const [crystal,logo]=await Promise.all([readFile(new URL('site/swan-crystal.png',dir)),readFile(new URL('swan.svg',dir),'utf8')])
  const [swan,mark]=await Promise.all([loadImage(crystal),loadImage(Buffer.from(logo.replace('<svg ','<svg width="128" height="128" ')))])
  return {swan,mark,createCanvas}
}
async function draw(feature,locale,{swan,mark,createCanvas}){
  const canvas=createCanvas(1200,630),g=canvas.getContext('2d')
  const [accent,glow,base]=palette[feature.tone]||palette.sea
  const [label,count]=labels[locale]
  const page=g.createLinearGradient(0,0,1150,630)
  page.addColorStop(0,'#ffffff');page.addColorStop(.55,'#f9faff');page.addColorStop(1,base)
  g.fillStyle=page;g.fillRect(0,0,1200,630)
  const halo=g.createRadialGradient(980,350,3,980,350,395)
  halo.addColorStop(0,glow+'82');halo.addColorStop(1,glow+'00')
  g.fillStyle=halo;g.fillRect(0,0,1200,630)
  g.save()
  g.translate(952,309)
  for(let i=0;i<12;i++){
    g.beginPath();g.ellipse(0,0,267+i*6,236+i*8,-.47,0,Math.PI*2)
    g.strokeStyle=accent+(i%4===0?'21':'0d');g.lineWidth=i%4===0?1.5:1;g.stroke()
  }
  g.restore()
  g.save()
  g.globalCompositeOperation='multiply'
  g.drawImage(swan,600,108,623,623*2/3)
  g.restore()
  g.drawImage(mark,62,51,55,55)
  g.font=font(700,32,locale);g.fillStyle='#101114'
  g.fillText(locale==='zh'?'天鹅 UI':'Swan UI',128,91)
  const date=new Date(feature.starts+28800000).toISOString().slice(0,10).replaceAll('-','.')
  g.fillStyle=accent;g.font=font(600,23,locale);g.fillText(label,68,190)
  const x=68+g.measureText(label).width
  g.fillStyle=accent+'70';g.fillRect(x+22,181,48,2)
  g.fillStyle='#56667e';g.font=font(400,22,locale);g.fillText(date,x+92,190)
  let title,size
  for(size=76;size>=36;size-=4){
    g.font=font(700,size,locale)
    title=lines(g,feature.title,551,3)
    if(!title.at(-1)?.endsWith('…')&&title.length*size*1.22<=170)break
  }
  size=Math.max(size,36)
  const summary=feature.summary?sanitize(feature.summary):''
  g.fillStyle='#0d1222'
  let y=345-title.length*size*.61+(summary?0:22)
  for(const line of title){g.fillText(line,64,y+size*.9,558);y+=size*1.22}
  if(summary){
    g.font=font(400,24,locale);g.fillStyle='#4f6078';y+=39
    for(const line of lines(g,summary,522,2)){g.fillText(line,69,y,524);y+=36}
  }
  g.fillStyle=accent;g.font=font(700,23,locale)
  g.beginPath();g.arc(75,553,7,0,Math.PI*2);g.fill()
  g.fillText(feature.items.length+(['zh','ja','ko'].includes(locale)?'':' ')+count,97,562)
  return canvas.encode('jpeg',92)
}

// Single edition, at most one memoized render per language. Every request
// checks visibility before using this in-process cache, including after edits.
export function createCovers(){
  let key='',assets
  const cache=new Map()
  return async(feature,locale)=>{
    const next=JSON.stringify(feature)
    if(key!==next){cache.clear();key=next}
    if(!cache.has(locale)){
      assets??=artwork().catch(e=>{assets=undefined;throw e})
      const render=assets.then(images=>draw(feature,locale,images))
      cache.set(locale,render)
      render.catch(()=>{if(cache.get(locale)===render)cache.delete(locale)})
    }
    return cache.get(locale)
  }
}
