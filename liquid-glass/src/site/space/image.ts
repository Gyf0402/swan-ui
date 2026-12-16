export async function imageData(file:File,square=false) {
  if (file.size>8*1024*1024||!['image/png','image/webp','image/jpeg'].includes(file.type))throw Error()
  const bitmap=await createImageBitmap(file)
  try{
    if (!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>40000000)throw Error()
    const canvas=document.createElement('canvas')
    canvas.width=square?384:960;canvas.height=square?384:600
    const scale=(square?Math.max:Math.min)(canvas.width/bitmap.width,canvas.height/bitmap.height)
    const width=bitmap.width*scale,height=bitmap.height*scale
    const g=canvas.getContext('2d')!
    g.imageSmoothingQuality='high'
    g.fillStyle='#f3f4f6'
    g.fillRect(0,0,canvas.width,canvas.height)
    g.drawImage(bitmap,(canvas.width-width)/2,(canvas.height-height)/2,width,height)
    return canvas.toDataURL('image/png')
  } finally {bitmap.close()}
}
