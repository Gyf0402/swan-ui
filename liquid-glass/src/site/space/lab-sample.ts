import type { Project } from './lab-project'

export const orbit:Project={
  entry:'App.tsx',
  files:[
    {path:'App.tsx',content:`import { useState } from 'react'
import './orbit.css'

export default function Orbit() {
  const [count, set] = useState<number>(28)
  return (
    <section className="orbit">
      <button
        onClick={() => set(count + 1)}
        aria-label="Like"
      >
        <svg viewBox="0 0 24 24" width="26">
          <path d="M12 21 3.6 13A6.1 6.1 0 0 1 12 4.2 6.1 6.1 0 0 1 20.4 13Z"/>
        </svg>
        <span key={count}>{count}</span>
      </button>
    </section>
  )
}
`},
    {path:'orbit.css',content:`.orbit {
  min-height: 100vh;
  width: 100%;
  display: grid;
  place-items: center;
  background:
    radial-gradient(50% 65% at 66% 98%, #faaaff, transparent),
    radial-gradient(60% 80% at 26% 0%, #7afcff, transparent),
    linear-gradient(119deg, #214dee, #797dff 53%, #2425d5);
}
.orbit button {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 17px 36px;
  color: white;
  font: 600 26px system-ui;
  background: linear-gradient(155deg, #ffffff40, #ffffff12);
  border: 1px solid #ffffff80;
  border-radius: 64px;
  box-shadow: 0 16px 32px #00177447, inset 0 2px 5px #ffffff80;
  cursor: pointer;
  transition: transform .22s, background .22s;
}
.orbit button:hover { transform: translateY(-3px); background: #ffffff37; }
.orbit button:active { transform: scale(.92); }
.orbit svg { fill: currentColor; }
.orbit span { animation: rise .38s both; }
@keyframes rise {
  from { transform: translateY(5px); opacity: .34; }
  to { transform: translateY(0); opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .orbit button, .orbit span { transition: none; animation: none; }
}
`},
  ],
}
