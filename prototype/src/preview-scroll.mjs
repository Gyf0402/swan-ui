// Opaque previews don't inherit the host stylesheet. Keep these rules confined
// to scroll chrome so a saved design's layout, code and interactions stay intact.
export const previewScroll = '<style data-swan-scroll>'+[
  '@media(forced-colors:none){',
  '::-webkit-scrollbar{width:10px;height:10px;background:transparent}',
  '::-webkit-scrollbar-button{display:none;width:0;height:0}',
  '::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent}',
  '::-webkit-scrollbar-thumb{border:3px solid transparent;border-radius:99px;background:rgb(127 136 153/.55) padding-box;min-height:30px;min-width:30px}',
  '::-webkit-scrollbar-thumb:hover{border-width:2px;background-color:rgb(65 133 244/.8)}',
  '::-webkit-scrollbar-thumb:active{background-color:rgb(49 114 235)}',
  '@supports not selector(::-webkit-scrollbar){:where(*){scrollbar-color:rgb(127 136 153/.6) transparent;scrollbar-width:thin}}',
  '}'
].join('')+'</style>'
