// Canvas2D needs the same transparent ink as the fragment shader. Build its
// material once per theme, never read the frame back during a drag.
export function material(image: HTMLImageElement, dark: boolean, sheet = document.createElement('canvas')) {
  sheet.width = 768
  sheet.height = 512
  const paint = sheet.getContext('2d')!
  paint.drawImage(image,0,0,768,512)
  const frame = paint.getImageData(0,0,768,512)
  const rgba = frame.data
  for (let i=0; i<rgba.length; i+=4) {
    const r = Math.min(255,rgba[i]*1.035)
    const g = Math.min(255,rgba[i+1]*1.035)
    const b = Math.min(255,rgba[i+2]*1.035)
    const floor = Math.min(r,g,b)
    if (floor >= 253) { rgba[i+3] = 0; continue }
    const luma = r*.213 + g*.715 + b*.072
    const ink = (channel:number) => dark ? 255-luma+(channel-luma)*.82 : channel-floor
    const alpha = dark ? Math.min(255,ink(Math.max(r,g,b))) : 255-floor
    rgba[i] = 255*ink(r)/alpha
    rgba[i+1] = 255*ink(g)/alpha
    rgba[i+2] = 255*ink(b)/alpha
    const x = (i/4) % sheet.width
    const y = Math.floor(i/4/sheet.width)
    rgba[i+3] = alpha * Math.min(1,x/35,(sheet.width-x-1)/35,y/8,(sheet.height-y-1)/28)
  }
  paint.putImageData(frame,0,0)
  return sheet
}
