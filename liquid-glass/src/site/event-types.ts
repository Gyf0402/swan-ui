// The public client and Node application share one closed vocabulary.
// No arbitrary strings, resource IDs, URLs or search terms are accepted.
const search=['found','empty'] as const
const related=['related_view','related_open','fresh_view','fresh_open'] as const
const clips=['copy','prompt'] as const
export const actions={
  components:[...search,'open',...clips,...related,'recommend'],
  inspiration:[...search,'open',...clips,...related,'recommend'],
  sites:[...search,'open',...clips,...related,'recommend'],
  community:[...search,'open',...clips,...related,'recommend','feature','share'],
  home:['open','feature','recommend'],
  docs:['copy','setup','recommend'],
} as const
export type Area=keyof typeof actions
export type EventName=typeof actions[Area][number]
