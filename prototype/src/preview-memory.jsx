// Loaded only inside previews that otherwise request localStorage. The
// backing map is discarded with the iframe, even when the browser is online.
const values=new Map()
const memory={
  get length(){return values.size},
  getItem(key){return values.get(String(key))??null},
  setItem(key,value){
    const k=String(key),v=String(value)
    if(k.length>256 || v.length>65536 || values.size>=32&&!values.has(k))return
    values.set(k,v)
  },
  key(index){return [...values.keys()][index]??null},
  removeItem(key){values.delete(String(key))},
  clear(){values.clear()},
}
window.__swanMemory=Object.freeze(memory)
