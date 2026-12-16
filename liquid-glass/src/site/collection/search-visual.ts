// A browser and a local Node indexing command share exactly the same descriptor.
// It compares the distribution of colour, coarse layout and edge contrast at
// six rows/columns; it does not identify subjects or read text.
export const sampleSize = 72
export const vectorSize = 114
export const visualVersion = 1

export function describePixels(pixels: ArrayLike<number>) {
  if (pixels.length !== sampleSize*sampleSize*4) throw new Error('sample')
  const sums = new Float64Array(vectorSize)
  const block = sampleSize/6
  for (let y=0; y<sampleSize; y++) {
    for (let x=0; x<sampleSize; x++) {
      const i=(y*sampleSize+x)*4
      const a=pixels[i+3]/255
      const r=pixels[i]*a+255*(1-a)
      const g=pixels[i+1]*a+255*(1-a)
      const b=pixels[i+2]*a+255*(1-a)
      const light=0.299*r+0.587*g+0.114*b
      const cell=Math.floor(y/block)*6+Math.floor(x/block)
      sums[cell]+=light
      sums[cell+36]+=light*light
      const large=72+(Math.floor(y/(block*2))*3+Math.floor(x/(block*2)))*3
      sums[large]+=r
      sums[large+1]+=g
      sums[large+2]+=b
      const max=Math.max(r,g,b), range=max-Math.min(r,g,b)
      if (range<24) sums[light<80?111:light<175?112:113]++
      else {
        const h = max===r ? (g-b)/range : max===g ? 2+(b-r)/range : 4+(r-g)/range
        sums[99+(Math.round(h*2)+12)%12]++
      }
    }
  }
  const result = new Uint8Array(vectorSize)
  const count=block*block
  for (let i=0; i<36; i++) {
    const avg=sums[i]/count
    result[i]=Math.round(avg)
    result[i+36]=Math.round(2*Math.sqrt(Math.max(0,sums[i+36]/count-avg*avg)))
  }
  for (let i=72; i<99; i++) result[i]=Math.round(sums[i]/(count*4))
  for (let i=99; i<vectorSize; i++) result[i]=Math.round(255*Math.sqrt(sums[i]/(sampleSize*sampleSize)))
  return result
}

export function visualScore(a: Uint8Array, b: Uint8Array) {
  let difference=0
  for (let i=0; i<vectorSize; i++) {
    const weight = i<36 ? 2 : i<72 ? 3 : i<99 ? 2 : 5
    difference+=Math.abs(a[i]-b[i])*weight
  }
  return 100000-difference
}
