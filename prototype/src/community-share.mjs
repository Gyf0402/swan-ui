// Only approved, currently visible public summaries are passed to these helpers.
// Do not embed draft code, private user data, or third-party media in the page.
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#39;')
const query = work => '?item='+encodeURIComponent(work.id)
const featureLink=feature=>'?tab=picks&feature='+encodeURIComponent(feature.id)
const languages=['','/en','/ja','/ko','/tr']
const brand=path=>path==='/community'?'天鹅 UI':'Swan UI'
const local=path=>path==='/community'?'zh':path.split('/')[1]

export function sharingHead(html, work, origin, path) {
  return headFor(html,origin,path,query(work),work.title+' · '+work.credit,work.description,
    work.picture?'/api/showcase/'+work.id+'/cover?v='+work.published:'')
}

export function featureHead(html,feature,origin,path){
  const locale=local(path)
  const label={zh:'本期专题',en:'In focus',tr:'Özel seçki',ja:'今回の特集',ko:'이달의 특집'}[locale]
  const image='/api/features/'+feature.id+'/'+locale+'.jpg?v='+feature.revision+'-'+feature.items.length
  return headFor(html,origin,path,featureLink(feature),feature.title,feature.summary||label+' · '+feature.title,image,true)
}

export function profileHead(html,profile,albumId,origin,path){
  const album=albumId?profile.albums.find(a=>a.id===albumId):null
  if(albumId&&!album)return html
  return headFor(html,origin,path,'?author='+encodeURIComponent(profile.handle)+(album?'&album='+encodeURIComponent(album.id):''),
    album?album.title+' · '+profile.nickname:profile.nickname,album?.blurb||profile.bio||profile.nickname,profile.avatar)
}

function headFor(html,origin,path,suffix,name,summary,image,poster=false){
  const end = html.indexOf('</head>')
  if (end < 0) return html
  const title=escape(name+' · '+brand(path))
  const description=escape([...summary.replace(/\s+/g,' ').trim()].slice(0,180).join(''))
  const url = escape(origin+path+suffix)
  let head = html.slice(0,end)
    .replace(/<title>[^<]*<\/title>/i, () => '<title>'+title+'</title>')
    .replace(/<meta name="description" content="[^"]*"/i, () => '<meta name="description" content="'+description+'"')
    .replace(/<meta property="og:url" content="[^"]*"/i, () => '<meta property="og:url" content="'+url+'"')
    .replace(/<link rel="canonical" href="[^"]*"/i, () => '<link rel="canonical" href="'+url+'"')
    .replace(/(<link rel="alternate" hreflang="[^"]*" href=")[^"]*?(\/(?:en\/|ja\/|tr\/|ko\/)?community)"/gi, (_,start,route)=>start+escape(origin+route+suffix)+'"')
  head += '<meta property="og:title" content="'+title+'"/><meta property="og:description" content="'+description+'"/>'
  if (image) {
    const cover=escape(origin+image)
    if(poster)head+='<meta property="og:image:type" content="image/jpeg"/><meta property="og:image:width" content="1200"/><meta property="og:image:height" content="630"/>'
    if(!image.startsWith('/api/avatar/'))head=head.replace('name="twitter:card" content="summary"','name="twitter:card" content="summary_large_image"')
    head+='<meta property="og:image" content="'+cover+'"/><meta property="og:image:alt" content="'+title+'"/>'
  }
  return head+html.slice(end)
}

export function withCommunityLinks(xml, works, origin, feature=null) {
  if(!works.length&&!feature) return xml
  const entries=[]
  if(feature)for(const prefix of languages){
    const link=escape(origin+prefix+'/community'+featureLink(feature))
    entries.push('  <url><loc>'+link+'</loc></url>\n')
  }
  for (const work of works) {
    const date=new Date(work.published).toISOString()
    for(const prefix of languages) {
      const link=escape(origin+prefix+'/community'+query(work))
      entries.push('  <url><loc>'+link+'</loc><lastmod>'+date+'</lastmod></url>\n')
    }
  }
  return xml.replace('</urlset>',()=>entries.join('')+'</urlset>')
}
