import type { Target } from './handoff'
const strokes={
  copy:'M9 8h10q2 0 2 2v10q0 2-2 2H9q-2 0-2-2V10q0-2 2-2ZM16 5V4q0-2-2-2H5Q3 2 3 4v11q0 2 2 2',
  code:'m7 7-5 5 5 5m10 0 5-5-5-5M14 4l-4 16',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  photo:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm-2 14 4-4 4 3 5-6 5 5M8 7v.1',
  cli:'m4 6 6 6-6 6m9 0h7',
  arrow:'m9 6 6 6-6 6',
  back:'m15 6-6 6 6 6',
  close:'M6 6l12 12M6 18 18 6',
  go:'M5 19 19 5m-11 0h11v11',
  check:'m4 12 5 5L20 6',
  enter:'M20 5v8a2 2 0 0 1-2 2H4m5-5-5 5 5 5',
  retry:'M4 10a8 8 0 1 1 1 7m-1-7V4m0 6h6',
  file:'M14 2H6a2 2 0 0 0-2 2v16q0 2 2 2h12q2 0 2-2V8l-6-6Zm0 0v6h6M8 13h8m-8 4h6',
  save:'M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z M12 7v6m-3-3h6',
}
export function Glyph({name,size=17}:{name:keyof typeof strokes;size?:number}) {
  return <svg viewBox="0 0 24 24" width={size} height={size} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden>
    <path d={strokes[name]}/>
  </svg>
}

// Solid, small-size variants shared by the prompt menu and setup guide.
const marks = {
  claude: <path fill="#dc7852" d="M10.9 9.3 9.1 2.2l1.8-.7 1.4 7.6L15.8 1l2 .9-4.2 8L20 4.6l1.2 1.7-6.9 4.4 8.4-1.3.2 2.1-8.2.7 8.2 2.5-.9 2.1-7.3-3.2 5.7 5.6-1.6 1.2-5.5-6.3 2.2 8.4-2.1.4-1.5-8.1-2.3 8-2.1-.8 3-7.6-6.1 6.3L3 19.1l6.6-5.6-8 2.4-.5-2 8.2-1.7L1 10.9l.4-2.1L9.6 11 2.7 5.6l1.4-1.5L10.3 10 6.4 2.9l1.8-.8z"/>,
  codex: <>
    <path fill="#3983ec" d="M6.4 20.5A6.1 6.1 0 0 1 4.7 8.6a7.6 7.6 0 0 1 14.8 1.1 5.6 5.6 0 0 1-1.2 10.8Z"/>
    <path d="m7.1 10.1 3.5 3-3.5 3m5.9-.2h4" stroke="white" fill="none" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"/>
  </>,
  cursor: <>
    <path d="m12 1 9.6 5.5v11L12 23l-9.6-5.5v-11z" opacity=".24"/>
    <path d="m12 1 9.6 5.5L12 12 2.4 6.5z" opacity=".45"/>
    <path d="M2.4 6.5h19.2v11L12 23V12z"/>
    <path d="m12 12 9.6-5.5L12 23z" fill="var(--surface)"/>
  </>,
  replit: <g fill="#fa641b">
    <rect x="2.5" y="2" width="9.5" height="6.7" rx="1.6"/>
    <rect x="12" y="8.65" width="9.5" height="6.7" rx="1.6"/>
    <rect x="2.5" y="15.3" width="9.5" height="6.7" rx="1.6"/>
  </g>,
  lovable: <>
    <path fill="#ff7451" d="M2.2 22V7a5.3 5.3 0 0 1 10.6 0v.4a5.2 5.2 0 0 1 7.7 7L13 22Z"/>
    <path fill="#f34c92" d="M2.2 11.6c3-1.7 6.3.3 10.6-4.2a5.2 5.2 0 0 1 7.7 7L13 22H2.2Z"/>
    <path fill="#9266ed" d="M2.2 16.5c4.3-2.6 9.5-3.4 15.6.6L13 22H2.2Z"/>
  </>,
  bolt: <path fill="#418cff" d="M14.5 1h5.1l-6.3 8.3h8.2L8.1 23H6.9l4-10H3.1L11.3 1Z"/>,
  v0: <path d="M.5 6.5H3l5.6 6V6.5h2.3v11H9.1L.5 8.4Zm16.8 0h1.2a5 5 0 0 1 5 5v1a5 5 0 0 1-5 5h-1.2a5 5 0 0 1-5-5v-1a5 5 0 0 1 5-5Zm2.6 2.6a3 3 0 0 0-1.4-.4h-1.2a2.8 2.8 0 0 0-2.8 2.8v1q0 .7.3 1.3Zm-4 5.8q.6.4 1.4.4h1.2a2.8 2.8 0 0 0 2.8-2.8v-1q0-.7-.3-1.3Z" fillRule="evenodd"/>,
}

export function Mark({tool}:{tool:Target}) {
  return <span className="ah-mark" data-tool={tool} aria-hidden>
    <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor">{marks[tool]}</svg>
  </span>
}
