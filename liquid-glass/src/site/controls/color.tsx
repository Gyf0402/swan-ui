import { ColorPicker, ColorPickerArea, ColorPickerAreaThumb, ColorPickerInput, ColorPickerSlider, ColorPickerSliderThumb, ColorPickerSwatch } from '@ui-sdk/react/color-picker'
import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/react/popover'
import './color.css'

type Props = { label:string; value:string; onChange:(value:string)=>void; className?:string }

export function SwanColor({label,value,onChange,className}:Props){
  return <Popover>
    <PopoverTrigger type="button" className={'swan-color '+(className??'')} aria-label={label+' · '+value}>
      <span aria-hidden style={{backgroundColor:value}} />
    </PopoverTrigger>
    <PopoverContent className="swan-color-box" data-glass-skip="" aria-label={label} sideOffset={8} collisionPadding={12}>
      <ColorPicker aria-label={label} value={value} format="hex" onValueChange={next=>onChange(next.slice(0,7))}>
        <ColorPickerArea className="swan-color-area">
          <ColorPickerAreaThumb className="swan-color-target" />
        </ColorPickerArea>
        <ColorPickerSlider channel="hue" className="swan-color-hue">
          <ColorPickerSliderThumb className="swan-color-target" />
        </ColorPickerSlider>
        <div className="swan-color-entry">
          <ColorPickerSwatch className="swan-color-sample" />
          <ColorPickerInput aria-label="HEX" spellCheck={false} />
          <span>HEX</span>
        </div>
      </ColorPicker>
    </PopoverContent>
  </Popover>
}
