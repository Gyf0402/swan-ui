const strokes = {
  pin: 'M8 4h8m-7 0v6l-3 3v2h12v-2l-3-3V4m-3 11v6',
  up: 'M12 19V5m-6 6 6-6 6 6',
  down: 'M12 5v14m-6-6 6 6 6-6',
  trash: 'M4 7h16m-13 0 1 13h8l1-13M9 7V4h6v3m-4 4v6m2-6v6',
  chevron: 'm8 10 4 4 4-4',
  download: 'M12 3v12m-5-5 5 5 5-5M4 18v2h16v-2',
  upload: 'M12 17V5m-5 5 5-5 5 5M4 18v2h16v-2',
  copy: 'M9 8h10q2 0 2 2v10q0 2-2 2H9q-2 0-2-2V10q0-2 2-2ZM16 5V4q0-2-2-2H5Q3 2 3 4v11q0 2 2 2',
  check: 'm4 12 5 5L20 6',
  close: 'M6 6l12 12M6 18 18 6',
  terminal: 'm4 6 6 6-6 6m9 0h7',
  code: 'm7 7-5 5 5 5m10 0 5-5-5-5M14 4l-4 16',
  refresh: 'M20 7v5h-5M4 17v-5h5m10-4A8 8 0 0 0 5 8m-1 9a8 8 0 0 0 14 4',
  alert: 'M12 3 2.5 20h19L12 3Zm0 6v5m0 3v.1',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm0 0v6h6M8 13h8m-8 4h5',
  shield: 'M12 3 4 6v6c0 4 3 7 8 9 5-2 8-5 8-9V6l-8-3Zm-3 9 2 2 4-5',
  folder: 'M3 7V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 3h18',
}

export type StudioIconName = keyof typeof strokes

export function StudioIcon({ name, size = 16 }: { name: StudioIconName; size?: number }) {
  return (
    <svg
      className="ais-icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={strokes[name]} />
    </svg>
  )
}
