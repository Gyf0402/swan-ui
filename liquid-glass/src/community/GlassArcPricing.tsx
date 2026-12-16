/*!
 * Adapted for Swan UI from https://github.com/ham7a311/Vitrine/tree/main/src/registry/pricing/glass-arc-pricing
 *
 * MIT License
 * 
 * Copyright (c) 2026 Hamza Al-Bulushi
 * 
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * 
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * 
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
"use client";

import { useId, useState, type CSSProperties } from "react";

const copy = {
  zh: { free: "基础版", pro: "专业版", team: "团队版", label: "选择", chosen: "已选择", annual: "按年付费", per: "/月", a: "个人试用", b: "适合个人创作者", c: "适合多人协作", designs: "份设计稿", backups: "天历史记录", exports: "导出", total: "每年合计", month: "每月合计" },
  en: { free: "Free", pro: "Pro", team: "Team", label: "Select", chosen: "Selected", annual: "Bill yearly", per: "/mo", a: "Try it out", b: "For solo creators", c: "For shared projects", designs: "designs", backups: "days of history", exports: "exports", total: "Annual total", month: "Monthly total" },
  ko: { free: "기본", pro: "프로", team: "팀", label: "선택", chosen: "선택됨", annual: "연간 결제", per: "/월", a: "개인 체험용", b: "개인 창작자용", c: "공동 프로젝트용", designs: "개 디자인", backups: "일 기록", exports: "내보내기", total: "연간 합계", month: "월 합계" },
  ja: { free: "無料", pro: "プロ", team: "チーム", label: "選択", chosen: "選択中", annual: "年払い", per: "/月", a: "個人のお試しに", b: "クリエイター向け", c: "共同制作向け", designs: "件のデザイン", backups: "日間の履歴", exports: "書き出し", total: "年額", month: "月額" },
  tr: { free: "Ücretsiz", pro: "Pro", team: "Ekip", label: "Seç", chosen: "Seçildi", annual: "Yıllık ödeme", per: "/ay", a: "Denemek için", b: "Tek kişilik işler", c: "Ortak projeler", designs: "tasarım", backups: "gün geçmiş", exports: "çıktı", total: "Yıllık toplam", month: "Aylık toplam" },
};


/**
 * Glass Arc Pricing
 * Three plans as dark glass cards on black, standing in front of one enormous word and a twisting ribbon of
 * blue light. The light rises behind the word, folds into a white streak behind the cards, and falls away
 * below them; through the glass it shows as a soft blur. The plan to choose has a glowing teal rim.
 */

export type ArcPlan = {
  id: string;
  name: string;
  /** Price per month when billed monthly; 0 for a free plan. */
  monthly: number;
  /** Price per month when billed yearly. Defaults to the monthly price. */
  yearly?: number;
  blurb: string;
  features: string[];
  /** The plan to steer people to: it gets the glowing rim. */
  featured?: boolean;
  cta?: string;
};

type Props = {
  plans?: ArcPlan[];
  locale?: keyof typeof copy;
  /** The word behind the cards. */
  word?: string;
  /** How a price is written. Defaults to "$12.99". */
  formatPrice?: (amount: number) => string;
  /** How a free plan's price is written, before "/m". Defaults to "$0". */
  zero?: string;
  defaultYearly?: boolean;
  onChoose?: (plan: ArcPlan, billing: "monthly" | "yearly") => void;
  className?: string;
  style?: CSSProperties;
};

const dollars = (n: number) => "$" + Number(n.toFixed(2));
const TICK = <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" /><path d="m6 10.4 2.7 2.6 5.4-5.6" /></svg>;

/** The light, drawn in the reference's own pixel space (735 × 523); the stylesheet scales it with the cards. */
function Light() {
  const uid = useId();
  return (
    <svg className="garc__light" viewBox="0 0 735 600" aria-hidden="true" focusable="false">
      <defs>
        <filter id={`${uid}-b3`} filterUnits="userSpaceOnUse" x="-100" y="-100" width="935" height="800"><feGaussianBlur stdDeviation="3" /></filter>
        <filter id={`${uid}-b6`} filterUnits="userSpaceOnUse" x="-100" y="-100" width="935" height="800"><feGaussianBlur stdDeviation="6" /></filter>
        <filter id={`${uid}-b11`} filterUnits="userSpaceOnUse" x="-100" y="-100" width="935" height="800"><feGaussianBlur stdDeviation="11" /></filter>
        <filter id={`${uid}-b20`} filterUnits="userSpaceOnUse" x="-100" y="-100" width="935" height="800"><feGaussianBlur stdDeviation="20" /></filter>
        <radialGradient id={`${uid}-glow`}>
          <stop offset="0" stopColor="#0a3f9a" />
          <stop offset=".6" stopColor="#05286f" stopOpacity=".7" />
          <stop offset="1" stopColor="#05286f" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="garc__sway">
        {/* A dark royal glow behind the right of the word. */}
        <ellipse cx="478" cy="62" rx="112" ry="110" fill={`url(#${uid}-glow)`} filter={`url(#${uid}-b20)`} />
        {/* The ribbon's upper reach: wide and bright where it rises behind the word, narrowing as it falls. */}
        <path d="M408 98C440 70 548 70 564 112C566 172 526 232 516 302L474 312C466 232 434 160 408 98Z" fill="#0e64b4" filter={`url(#${uid}-b20)`} opacity=".95" />
        <path d="M450 108C480 92 528 100 536 130C532 182 512 240 504 300L484 304C482 240 470 170 450 108Z" fill="#3a9fd2" filter={`url(#${uid}-b11)`} />
        <path d="M478 112C504 106 520 120 518 142C514 192 504 240 500 296L492 298C492 240 488 170 478 112Z" fill="#a8dcee" filter={`url(#${uid}-b6)`} opacity=".95" />
        {/* The fold: a warm white streak running down to the left, behind the cards. */}
        <path d="M506 306C470 326 330 362 228 420" stroke="#d9dacf" strokeWidth="24" fill="none" strokeLinecap="round" filter={`url(#${uid}-b11)`} opacity=".4" />
        <path d="M502 309C468 327 330 362 230 418" stroke="#f1f0e4" strokeWidth="5" fill="none" strokeLinecap="round" filter={`url(#${uid}-b3)`} />
        {/* The lower reach, falling away below the cards: a bright cyan edge with deep blue to its right. */}
        <path d="M200 440C194 480 192 520 194 600" stroke="#0d3f7a" strokeWidth="30" fill="none" filter={`url(#${uid}-b11)`} opacity=".8" />
        <path d="M296 410C294 460 294 520 298 600" stroke="#062a6a" strokeWidth="52" fill="none" filter={`url(#${uid}-b11)`} opacity=".9" />
        <path d="M262 404C256 452 256 512 260 600" stroke="#1a8fc6" strokeWidth="64" fill="none" filter={`url(#${uid}-b11)`} />
        <path d="M240 410C230 454 228 512 230 600" stroke="#92d0e3" strokeWidth="26" fill="none" strokeLinecap="round" filter={`url(#${uid}-b6)`} />
      </g>
    </svg>
  );
}

export function GlassArcPricing({ plans, locale = "zh", word, formatPrice = dollars, zero = "$0", defaultYearly = true, onChoose, className = "", style }: Props) {
  const t = copy[locale];
  const features = (designs: number, days: number, format: string) => [
    `${designs} ${t.designs}`, `${days} ${t.backups}`, `${format} ${t.exports}`,
  ];
  const options: ArcPlan[] = plans ?? [
    { id: "free", name: t.free, monthly: 0, blurb: t.a, features: features(3, 7, "PNG") },
    { id: "pro", name: t.pro, monthly: 15, yearly: 12, blurb: t.b, features: features(50, 30, "SVG"), featured: true },
    { id: "team", name: t.team, monthly: 35, yearly: 28, blurb: t.c, features: features(300, 90, "PDF") },
  ];
  const [selected, setSelected] = useState<string>();
  const [yearly, setYearly] = useState(defaultYearly);
  const id = useId();
  const chosen = options.find((plan) => plan.id === selected) ?? options.find((plan) => plan.featured) ?? options[0];
  const total = chosen ? (yearly ? (chosen.yearly ?? chosen.monthly) * 12 : chosen.monthly) : 0;
  return (
    <section className={`garc ${className}`} style={style} aria-labelledby={`${id}-word`}>
      <style>{styles}</style>
      <div className="garc__stage">
        <Light />
        <div className="garc__grain" aria-hidden="true" />
        <h2 id={`${id}-word`} className="garc__word">{word ?? ({zh:"定价方案", en:"Pricing", ja:"料金プラン", ko:"요금제", tr:"Planlar"})[locale]}</h2>
        <ul className="garc__plans">
          {options.map((plan) => {
            const price = yearly ? plan.yearly ?? plan.monthly : plan.monthly;
            return (
              <li key={plan.id} className="garc__card" data-featured={chosen === plan ? "" : undefined}>
                <h3 className="garc__name">{plan.name}</h3>
                <p className="garc__price">{price === 0 ? zero : formatPrice(price)}{t.per}</p>
                <p className="garc__blurb">{plan.blurb}</p>
                <ul className="garc__list">{plan.features.map((f) => <li key={f}>{TICK}<span>{f}</span></li>)}</ul>
                <button type="button" className="garc__choose"
                  onClick={() => { setSelected(plan.id); onChoose?.(plan, yearly ? "yearly" : "monthly"); }}
                  aria-pressed={chosen === plan}
                  aria-label={`${plan.name} · ${chosen === plan ? t.chosen : plan.cta ?? t.label}`}>
                  {chosen === plan ? t.chosen : plan.cta ?? t.label}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="garc__billing">
          <label className="garc__billing-toggle">
            <button type="button" role="switch" aria-checked={yearly} className="garc__switch" onClick={() => setYearly((y) => !y)} aria-labelledby={`${id}-yearly`}><i /></button>
            <span id={`${id}-yearly`}>{t.annual}</span>
          </label>
          {chosen && <span className="garc__amount" role="status">{chosen.name} · {yearly ? t.total : t.month} {total === 0 ? zero : formatPrice(total)}</span>}
        </div>
      </div>
    </section>
  );
}

export default GlassArcPricing;

const styles = `
/* Everything is measured in --u: one pixel of the 735px-wide design, scaled so the three cards fill the
   width (596u) up to a 1.74px cap. On narrow screens the cards stack and one card fills the width (188u). */
.garc {
  container-type: inline-size;
  box-sizing: border-box;
  position: relative;
  isolation: isolate;
  width: 100%;
  overflow: hidden;
  background: #000000;
  color: #ffffff;
  font-family: "Geist", "Inter", "Helvetica Neue", Arial, sans-serif;
}
.garc *, .garc *::before, .garc *::after { box-sizing: border-box; }
.garc__amount { margin-inline-start: auto; font-variant-numeric: tabular-nums; }
.garc__stage {
  --u: min(1.74px, calc((100cqi - 32px) / 596));
  position: relative;
  width: calc(596 * var(--u));
  margin: 0 auto;
  padding: calc(38 * var(--u)) 0 calc(36 * var(--u));
}

/* The light lives in the design's own coordinates: the stage's left edge is x = 77 and its top is y = 0. */
.garc__light {
  position: absolute;
  left: calc(-77 * var(--u));
  top: 0;
  width: calc(735 * var(--u));
  height: calc(600 * var(--u));
  overflow: visible;
  pointer-events: none;
}
.garc__sway { transform-box: view-box; transform-origin: 370px 300px; animation: garc-sway 18s ease-in-out infinite alternate; }
@keyframes garc-sway { from { transform: rotate(-1.2deg) translateX(-3px); } to { transform: rotate(1.2deg) translateX(3px); } }
/* Grain on its own layer, blending with what lies beneath: invisible on black, spray on the light. */
.garc__grain {
  position: absolute;
  inset: 0 calc(-200 * var(--u));
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.95' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0'/%3E%3C/filter%3E%3Crect width='180' height='180' filter='url(%23n)'/%3E%3C/svg%3E");
  mix-blend-mode: overlay;
  opacity: 0.55;
  pointer-events: none;
}

/* The word: very large, navy on the left, lit to pale cyan on the right where the light rises behind it. */
.garc__word {
  position: relative;
  margin: 0;
  text-align: center;
  font-size: calc(102 * var(--u));
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.03em;
  color: transparent;
  background:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.1' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .5 0'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)'/%3E%3C/svg%3E"),
    linear-gradient(90deg, #0c1a33 14%, #0b2448 28%, #0d3a6a 40%, #17639a 52%, #3f93c6 62%, #92cde4 70%, #8cc7df 80%, #4c9fcd 90%, #2a7fbb 100%);
  background-blend-mode: overlay, normal;
  -webkit-background-clip: text;
  background-clip: text;
  user-select: none;
}

.garc__plans {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, calc(188 * var(--u)));
  justify-content: space-between;
  margin: calc(-21 * var(--u)) 0 0;
  padding: 0;
  list-style: none;
}
.garc__card {
  display: flex;
  flex-direction: column;
  min-height: calc(272 * var(--u));
  padding: calc(19 * var(--u)) calc(20 * var(--u)) calc(19 * var(--u));
  border: 1px solid rgb(255 255 255 / 0.25);
  border-radius: calc(22 * var(--u));
  background: rgb(13 13 13 / 0.68);
  -webkit-backdrop-filter: blur(calc(9 * var(--u)));
  backdrop-filter: blur(calc(9 * var(--u)));
  transition: border-color 220ms ease;
}
.garc__card:hover { border-color: rgb(255 255 255 / 0.42); }
/* The plan to choose: a glowing teal rim, inside and out. */
.garc__card[data-featured] {
  border: calc(1.2 * var(--u)) solid #8fb4ba;
  background: rgb(10 14 16 / 0.6);
  box-shadow:
    0 0 calc(7 * var(--u)) rgb(122 188 200 / 0.55),
    inset 0 0 calc(2 * var(--u)) rgb(205 236 241 / 0.7),
    inset 0 0 calc(9 * var(--u)) rgb(132 196 208 / 0.55);
}
.garc__card[data-featured]:hover { box-shadow: 0 0 calc(10 * var(--u)) rgb(122 188 200 / 0.7), inset 0 0 calc(2 * var(--u)) rgb(205 236 241 / 0.8), inset 0 0 calc(11 * var(--u)) rgb(132 196 208 / 0.65); }

.garc__name { margin: 0; font-size: calc(14 * var(--u)); font-weight: 400; line-height: 1.1; letter-spacing: -0.01em; color: #ececec; }
.garc__price { margin: 0; font-size: calc(25 * var(--u)); font-weight: 400; line-height: 1.1; letter-spacing: -0.02em; color: #f2f2f2; font-variant-numeric: tabular-nums; }
/* Always two lines tall, so the feature lists line up across the cards. */
.garc__blurb { min-height: 2.76em; margin: calc(11 * var(--u)) 0 0; max-width: calc(152 * var(--u)); font-size: max(12px, calc(6.2 * var(--u))); line-height: 1.38; color: #cdcdcd; }
.garc__list { display: grid; gap: calc(10 * var(--u)); margin: calc(10.6 * var(--u)) 0 0; padding: 0; list-style: none; }
.garc__list li { display: flex; align-items: center; gap: calc(9 * var(--u)); font-size: max(12px, calc(6.4 * var(--u))); line-height: 1.2; color: #dcdcdc; }
.garc__list svg { flex: none; width: calc(13 * var(--u)); height: calc(13 * var(--u)); }
/* The ticks take the light's colour: a deep blue disc with a pale cyan mark. */
.garc__list circle { fill: #14508a; }
.garc__list path { fill: none; stroke: #a8dcee; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.garc__choose {
  align-self: center;
  width: calc(90 * var(--u));
  min-width: max-content;
  height: calc(21 * var(--u));
  min-height: 34px;
  margin-top: auto;
  padding: 0 calc(10 * var(--u));
  border: 0;
  border-radius: 999px;
  background: #ffffff;
  color: #111111;
  font: inherit;
  font-size: max(12px, calc(7.4 * var(--u)));
  font-weight: 500;
  cursor: pointer;
  transition: transform 160ms ease, box-shadow 200ms ease;
}
.garc__card > .garc__list { margin-bottom: calc(25.4 * var(--u)); }
.garc__choose:hover { box-shadow: 0 0 0 calc(2.5 * var(--u)) rgb(255 255 255 / 0.18); }
.garc__choose:active { transform: scale(0.97); }
.garc :focus-visible { outline: 2px solid #a8dcee; outline-offset: 3px; }

.garc__billing { position: relative; display: flex; align-items: center; gap: calc(7 * var(--u)); margin-top: calc(20 * var(--u)); font-size: calc(12.5 * var(--u)); color: #dadada; }
.garc__billing-toggle { display: inline-flex; align-items: center; gap: calc(7 * var(--u)); min-height: 44px; cursor: pointer; user-select: none; }
.garc__switch { position: relative; flex: none; width: calc(31.5 * var(--u)); height: calc(16 * var(--u)); padding: 0; border: 0; border-radius: 999px; background: #f4f4f4; cursor: pointer; }
.garc__switch::after { content: ""; position: absolute; inset: -14px -8px; }
.garc__switch i { position: absolute; top: calc(1.4 * var(--u)); left: calc(1.4 * var(--u)); width: calc(13.2 * var(--u)); height: calc(13.2 * var(--u)); border-radius: 50%; background: #050505; box-shadow: 0 0 0 calc(0.6 * var(--u)) #ffffff; transition: transform 240ms cubic-bezier(0.3, 1.3, 0.5, 1); }
.garc__switch[aria-checked="true"] i { transform: translateX(calc(15.5 * var(--u))); }
.garc__switch[aria-checked="false"] { background: #6b6b6b; }

/* One column: one card fills the width, and the word is fitted to it. */
@container (max-width: 700px) {
  .garc__stage { display: flex; flex-direction: column; --u: min(1.74px, calc((100cqi - 32px) / 188)); width: calc(188 * var(--u)); padding-top: calc(40 * var(--u)); }
  .garc__light { left: calc((188 - 735) / 2 * var(--u) + 60 * var(--u)); }
  .garc__word { font-size: calc(188 * var(--u) * 92 / 460); margin-inline: calc(-10 * var(--u)); }
  .garc__plans { grid-template-columns: minmax(0, 1fr); gap: calc(14 * var(--u)); margin-top: calc(-12 * var(--u)); }
  .garc__card { min-height: 0; padding: 20px; }
  .garc__blurb { min-height: 0; margin-top: 6px; }
  .garc__card > .garc__list { margin-bottom: 18px; gap: 8px; }
  .garc__name { font-size: calc(12 * var(--u)); }
  .garc__price { font-size: calc(20 * var(--u)); }
  .garc__blurb, .garc__list li { font-size: max(12px, calc(5.6 * var(--u))); }
  .garc__billing { order: -1; margin: 0 0 24px; font-size: max(12px, calc(9 * var(--u))); flex-wrap: wrap; }
  .garc__switch { width: calc(24 * var(--u)); height: calc(12 * var(--u)); }
  .garc__switch i { width: calc(10 * var(--u)); height: calc(10 * var(--u)); top: calc(1 * var(--u)); left: calc(1 * var(--u)); }
  .garc__switch[aria-checked="true"] i { transform: translateX(calc(12 * var(--u))); }
}
@media (prefers-reduced-motion: reduce) {
  .garc__sway { animation: none; }
  .garc__card, .garc__choose, .garc__switch i { transition: none; }
}
@media (forced-colors: active) {
  .garc__light, .garc__grain { display: none; }
  .garc__card { border-color: CanvasText; }
  .garc__word { color: CanvasText; background: none; }
}
`
