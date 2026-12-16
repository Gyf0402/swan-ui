/*!
 * Adapted for Swan UI from https://github.com/ham7a311/Vitrine/tree/main/src/registry/auth/liquid-glass-sign-in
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

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from "react";

const copy = {
  zh: { mode: "登录方式", title: "登录", sub: "演示表单，请使用虚构信息。", password: "密码", link: "邮件链接", email: "电子邮箱", hint: "无需密码。演示不会发送邮件。", submit: "获取登录链接", busy: "处理中…", invalid: "请填写完整的邮箱地址。", short: "请至少输入 8 个字符。", error: "操作未完成，请重试。", success: "登录成功", sent: "请查看邮箱", demo: "演示完成，未提交任何信息。", back: "返回表单" },
  en: { mode: "Sign-in method", title: "Sign in", sub: "Use made-up details for this demo.", password: "Password", link: "Email link", email: "Email", hint: "No password needed. This demo sends no email.", submit: "Get sign-in link", busy: "Working…", invalid: "Enter a complete email address.", short: "Use at least 8 characters.", error: "Please try again.", success: "Welcome back", sent: "Check your inbox", demo: "Demo complete. No data was sent.", back: "Back to form" },
  ko: { mode: "로그인 방법", title: "로그인", sub: "데모용 가상 정보를 입력하세요.", password: "비밀번호", link: "이메일 링크", email: "이메일", hint: "비밀번호가 필요 없어요. 데모에서는 이메일이 발송되지 않습니다.", submit: "로그인 링크 받기", busy: "처리 중…", invalid: "이메일 주소를 확인하세요.", short: "8자 이상 입력하세요.", error: "다시 시도해 주세요.", success: "로그인 완료", sent: "이메일을 확인하세요", demo: "데모가 끝났습니다. 정보는 전송되지 않았습니다.", back: "돌아가기" },
  ja: { mode: "ログイン方法", title: "ログイン", sub: "デモでは架空の情報を入力してください。", password: "パスワード", link: "メールリンク", email: "メールアドレス", hint: "パスワードは不要です。デモでメールは送信されません。", submit: "ログインリンクを取得", busy: "処理中…", invalid: "メールアドレスをご確認ください。", short: "8文字以上入力してください。", error: "もう一度お試しください。", success: "ログインしました", sent: "メールをご確認ください", demo: "デモ完了。情報は送信されていません。", back: "フォームに戻る" },
  tr: { mode: "Giriş yöntemi", title: "Giriş yap", sub: "Demo için örnek bilgiler girin.", password: "Parola", link: "E-posta", email: "E-posta", hint: "Parola gerekmez. Bu demo e-posta göndermez.", submit: "Giriş bağlantısı al", busy: "İşleniyor…", invalid: "Geçerli bir e-posta adresi girin.", short: "En az 8 karakter girin.", error: "Lütfen tekrar deneyin.", success: "Hoş geldiniz", sent: "E-postanızı kontrol edin", demo: "Demo tamamlandı. Veri gönderilmedi.", back: "Forma dön" },
};


/**
 * Liquid Glass Sign-in
 * A sign-in panel made of thick glass over slow colour. Its rim bends what's
 * behind it (in Chromium; a frosted pane elsewhere) and catches the light on
 * the side nearest your pointer. A drop of the same glass slides between
 * Password and Magic link on a spring, the button's words roll over letter
 * by letter, and a successful sign-in squashes the panel like a drop
 * landing before it settles on the next step.
 */

type Mode = "password" | "link";

type Props = {
  locale?: keyof typeof copy;
  product?: string;
  /** Resolve to finish; reject with a message to show it. */
  onSubmit?: (v: { mode: Mode; email: string; password?: string }) => Promise<void>;
  variant?: "dusk" | "lagoon";
  motion?: "full" | "reduced";
  className?: string;
};

const BEZEL = 20;

/** Displacement map: neutral in the middle, ramping to full offsets at the rim. */
function lensMap(w: number, h: number) {
  const r = 30;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="x" x1="0" x2="1"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#000"/></linearGradient><linearGradient id="y" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#00f"/><stop offset="1" stop-color="#000"/></linearGradient><filter id="b"><feGaussianBlur stdDeviation="${BEZEL / 2.4}"/></filter></defs><rect width="${w}" height="${h}" fill="#000"/><rect width="${w}" height="${h}" rx="${r}" fill="url(#x)"/><rect width="${w}" height="${h}" rx="${r}" fill="url(#y)" style="mix-blend-mode:difference"/><rect x="${BEZEL}" y="${BEZEL}" width="${w - BEZEL * 2}" height="${h - BEZEL * 2}" rx="${r - 8}" fill="#808080" filter="url(#b)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Each letter is its own span, so a new label can roll in one letter after another. */
function Roll({ text }: { text: string }) {
  return (
    <span key={text} className="lgs__roll" aria-hidden="true">
      {text.split("").map((c, i) => (
        <span key={i} style={{ "--i": i } as CSSProperties}>{c === " " ? " " : c}</span>
      ))}
    </span>
  );
}

const demoSubmit = () => new Promise<void>((ok) => setTimeout(ok, 1100));

export function LiquidGlassSignIn({ locale = "zh", product = "Vitrine", onSubmit = demoSubmit, variant = "lagoon", motion = "full", className = "" }: Props) {
  const t = copy[locale];
  const uid = useId().replace(/:/g, "");
  const panel = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const drop = useRef<HTMLSpanElement>(null);
  const opts = useRef<(HTMLButtonElement | null)[]>([]);
  const spring = useRef({ x: 0, w: 0, vx: 0, tx: 0, tw: 0, raf: 0 });
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [refract, setRefract] = useState(false);
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [phase, setPhase] = useState<"idle" | "busy" | "done">("idle");
  const submitting = useRef(false);
  const [error, setError] = useState<{ field: "email" | "pw" | "form"; text: string } | null>(null);
  const [squish, setSquish] = useState(0);

  const reduced = () => motion === "reduced" || matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const chromium = /Chrome\//.test(navigator.userAgent) && !/Edg\/|OPR\//.test(navigator.userAgent);
    setRefract(chromium && CSS.supports("backdrop-filter", "url(#x) blur(1px)"));
  }, []);

  useLayoutEffect(() => {
    const el = panel.current!;
    const read = () => setBox({ w: el.offsetWidth, h: el.offsetHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The glass drop under the chosen mode: a spring on x, stretching with speed.
  const paint = () => {
    const s = spring.current, el = drop.current;
    if (!el) return;
    const v = Math.abs(s.vx);
    el.style.width = `${s.w}px`;
    el.style.transform = `translateX(${s.x}px) scale(${(1 + Math.min(0.22, v / 2600)).toFixed(3)}, ${(1 - Math.min(0.12, v / 4200)).toFixed(3)})`;
  };
  const stopSpring = () => {
    const s = spring.current;
    if (s.raf) cancelAnimationFrame(s.raf);
    s.raf = 0;
  };
  const aim = (i: number, jump = false) => {
    const b = opts.current[i], s = spring.current;
    if (!b) return;
    s.tx = b.offsetLeft; s.tw = b.offsetWidth;
    if (jump || reduced()) {
      stopSpring();
      s.x = s.tx; s.w = s.tw; s.vx = 0;
      paint();
      return;
    }
    if (s.raf) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      s.vx += (-(s.x - s.tx) * 480 - s.vx * 28) * dt;
      s.x += s.vx * dt;
      s.w += (s.tw - s.w) * Math.min(1, dt * 14);
      paint();
      if (Math.abs(s.x - s.tx) < 0.2 && Math.abs(s.vx) < 2) { s.x = s.tx; s.w = s.tw; s.vx = 0; paint(); s.raf = 0; return; }
      s.raf = requestAnimationFrame(tick);
    };
    s.raf = requestAnimationFrame(tick);
  };
  useLayoutEffect(() => {
    const t = track.current;
    if (!t) return;
    const m = () => aim(opts.current[1]?.getAttribute("aria-checked") === "true" ? 1 : 0, true);
    m();
    const ro = new ResizeObserver(m);
    ro.observe(t);
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    preference.addEventListener("change", m);
    return () => {
      ro.disconnect();
      preference.removeEventListener("change", m);
      stopSpring();
    };
  }, [phase, motion]);

  const pick = (m: Mode) => {
    setMode(m);
    setError(null);
    aim(m === "password" ? 0 : 1);
  };

  const light = (e: PointerEvent<HTMLDivElement>) => {
    const el = panel.current!, r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (phase !== "idle" || submitting.current) return;
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return setError({ field: "email", text: t.invalid });
    if (mode === "password" && pw.length < 8) return setError({ field: "pw", text: t.short });
    submitting.current = true;
    setError(null);
    setPhase("busy");
    try {
      await onSubmit({ mode, email: trimmed, password: mode === "password" ? pw : undefined });
      setPw("");
      setSquish((s) => s + 1);
      setPhase("done");
    } catch (err) {
      setPhase("idle");
      setError({ field: "form", text: err instanceof Error ? err.message : t.error });
    } finally {
      submitting.current = false;
    }
  };

  const lens = refract && box.w > 0;
  const label = phase === "busy" ? t.busy : mode === "password" ? t.title : t.submit;
  const err = (f: "email" | "pw") => (error?.field === f ? `${uid}-err` : undefined);

  return (
    <section className={`lgs lgs--${variant} ${className}`} data-motion={motion}>
      <style>{styles}</style>
      <div className="lgs__aurora" aria-hidden="true"><span /><span /><span /><span /></div>
      <div className="lgs__lines" aria-hidden="true" />

      <div
        ref={panel}
        className="lgs__panel"
        data-squish={squish ? (squish % 2 ? "a" : "b") : undefined}
        onPointerMove={light}
        style={lens ? ({ backdropFilter: `url(#${uid}-lens) blur(2px) saturate(1.6) brightness(1.04)` } as CSSProperties) : undefined}
      >
        {lens && (
          <svg width="0" height="0" className="lgs__defs" aria-hidden="true">
            <filter id={`${uid}-lens`} x="0" y="0" width={box.w} height={box.h} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
              <feImage href={lensMap(box.w, box.h)} x="0" y="0" width={box.w} height={box.h} result="map" />
              <feDisplacementMap in="SourceGraphic" in2="map" scale="-56" xChannelSelector="R" yChannelSelector="B" />
            </filter>
          </svg>
        )}
        <span className="lgs__rim" aria-hidden="true" />

        {phase === "done" ? (
          <div className="lgs__done" role="status">
            <span className="lgs__mark" aria-hidden="true">
              <svg viewBox="0 0 24 24">{mode === "link" ? <path d="M3.5 7.5h17v10h-17zM3.5 7.5l8.5 6 8.5-6" pathLength={1} /> : <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} />}</svg>
            </span>
            <h2 className="lgs__title">{onSubmit === demoSubmit ? t.demo : mode === "link" ? t.sent : t.success}</h2>
            <button type="button" className="lgs__ghost" onClick={() => { setPhase("idle"); setPw(""); }}>
              {t.back}
            </button>
          </div>
        ) : (
          <>
            <p className="lgs__brand"><span aria-hidden="true" className="lgs__logo" />{product}</p>
            <h2 className="lgs__title">{t.title}</h2>
            {onSubmit === demoSubmit && <p className="lgs__sub">{t.sub}</p>}

            <div ref={track} className="lgs__modes" role="radiogroup" aria-label={t.mode}>
              <span ref={drop} className="lgs__drop" aria-hidden="true" />
              {(["password", "link"] as const).map((m, i) => (
                <button
                  key={m}
                  ref={(el) => void (opts.current[i] = el)}
                  type="button"
                  disabled={phase === "busy"}
                  role="radio"
                  aria-checked={mode === m}
                  tabIndex={mode === m ? 0 : -1}
                  className="lgs__mode"
                  onClick={() => pick(m)}
                  onKeyDown={(e) => {
                    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
                    e.preventDefault();
                    const n = m === "password" ? "link" : "password";
                    pick(n);
                    opts.current[n === "password" ? 0 : 1]?.focus();
                  }}
                >
                  {m === "password" ? t.password : t.link}
                </button>
              ))}
            </div>

            <form className="lgs__form" onSubmit={submit} noValidate>
              <label className="lgs__field">
                <span className="lgs__label">{t.email}</span>
                <input className="lgs__input" type="email" autoComplete={onSubmit === demoSubmit ? "off" : "email"} inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={error?.field === "email" || undefined} aria-describedby={err("email")} placeholder="demo@example.com" disabled={phase === "busy"} />
              </label>
              <div className="lgs__more" data-open={mode === "password" || undefined}>
                <div>
                  <label className="lgs__field">
                    <span className="lgs__label">{t.password}</span>
                    <input className="lgs__input" type="password" placeholder="••••••••" autoComplete={onSubmit === demoSubmit ? "off" : "current-password"} value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={error?.field === "pw" || undefined} aria-describedby={err("pw")} tabIndex={mode === "password" ? 0 : -1} disabled={mode !== "password" || phase === "busy"} />
                  </label>
                </div>
              </div>
              {mode === "link" && onSubmit === demoSubmit && <p className="lgs__hint">{t.hint}</p>}
              {error && <p id={`${uid}-err`} className="lgs__error" role="alert">{error.text}</p>}
              <button type="submit" className="lgs__submit" disabled={phase === "busy"} aria-label={label}>
                <Roll text={label} />
              </button>
            </form>
          </>
        )}
      </div>
    </section>
  );
}


export default LiquidGlassSignIn;

const styles = `
/* Liquid Glass Sign-in — a thick glass panel over slow colour. */
.lgs, .lgs *, .lgs *::before, .lgs *::after { box-sizing: border-box; }
.lgs {
  --lgs-base: #120b1c;
  --lgs-a: #ff7a59;
  --lgs-b: #8b5cf6;
  --lgs-c: #f5c26b;
  --lgs-d: #e0457b;
  --lgs-err: #ffd2c8;
  position: relative;
  isolation: isolate;
  display: grid;
  place-items: center;
  overflow: hidden;
  width: 100%;
  min-height: 32rem;
  text-align: start;
  line-height: 1.35;
  container-type: inline-size;
  padding: 3rem 1rem;
  background: var(--lgs-base);
  color: #fff;
  font-family: "Geist", "Hanken Grotesk", ui-sans-serif, system-ui, sans-serif;
  -webkit-font-smoothing: antialiased;
}
.lgs--lagoon { --lgs-base: #06141c; --lgs-a: #14b8a6; --lgs-b: #3b82f6; --lgs-c: #a3e635; --lgs-d: #22d3ee; }

.lgs__aurora { position: absolute; z-index: -2; inset: 0; filter: blur(60px) saturate(1.2); }
.lgs__aurora span { position: absolute; width: 48%; aspect-ratio: 1; border-radius: 50%; opacity: 0.9; }
.lgs__aurora span:nth-child(1) { left: 4%; top: 6%; background: var(--lgs-a); animation: lgs-a 19s ease-in-out infinite alternate; }
.lgs__aurora span:nth-child(2) { right: 2%; top: 28%; background: var(--lgs-b); animation: lgs-b 23s ease-in-out infinite alternate; }
.lgs__aurora span:nth-child(3) { left: 32%; top: -22%; width: 36%; background: var(--lgs-c); animation: lgs-c 17s ease-in-out infinite alternate; }
.lgs__aurora span:nth-child(4) { left: 16%; bottom: -26%; width: 42%; background: var(--lgs-d); animation: lgs-b 27s ease-in-out infinite alternate-reverse; }
@keyframes lgs-a { to { transform: translate(18%, 22%) scale(1.15); } }
@keyframes lgs-b { to { transform: translate(-22%, -12%) scale(0.9); } }
@keyframes lgs-c { to { transform: translate(-10%, 30%) scale(1.2); } }
/* Fine lines and dots, so the bend at the rim has something to bend. */
.lgs__lines {
  position: absolute;
  z-index: -1;
  inset: 0;
  background-image:
    repeating-linear-gradient(90deg, rgb(255 255 255 / 0.1) 0 1px, transparent 1px 26px),
    radial-gradient(rgb(255 255 255 / 0.16) 1px, transparent 1.5px);
  background-size: auto, 26px 26px;
}

.lgs__panel {
  --mx: 30%;
  --my: 0%;
  position: relative;
  width: min(100%, 24rem);
  min-width: 0;
  padding: 2rem 1.75rem 1.5rem;
  border-radius: 30px;
  background: linear-gradient(rgb(255 255 255 / 0.1), rgb(255 255 255 / 0.04)), rgb(8 16 29 / 0.45);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  backdrop-filter: blur(18px) saturate(1.6);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.55),
    inset 0 -1px 1px rgb(255 255 255 / 0.15),
    inset 0 0 0 1px rgb(255 255 255 / 0.16),
    inset 0 -18px 30px -24px rgb(255 255 255 / 0.4),
    0 40px 80px -40px rgb(0 0 0 / 0.6);
  text-shadow: 0 1px 10px rgb(0 0 0 / 0.16);
  transform-origin: 50% 100%;
}
.lgs__panel[data-squish="a"] { animation: lgs-squish-a 760ms cubic-bezier(0.3, 0.7, 0.3, 1); }
.lgs__panel[data-squish="b"] { animation: lgs-squish-b 760ms cubic-bezier(0.3, 0.7, 0.3, 1); }
@keyframes lgs-squish-a { 18% { transform: scale(1.06, 0.9); } 42% { transform: scale(0.97, 1.04); } 66% { transform: scale(1.01, 0.99); } }
@keyframes lgs-squish-b { 18% { transform: scale(1.06, 0.9); } 42% { transform: scale(0.97, 1.04); } 66% { transform: scale(1.01, 0.99); } }
.lgs__defs { position: absolute; }
/* A highlight that runs round the rim toward the pointer. */
.lgs__rim {
  position: absolute;
  inset: 0;
  padding: 1.25px;
  border-radius: inherit;
  background: radial-gradient(45% 60% at var(--mx) var(--my), rgb(255 255 255 / 0.95), rgb(255 255 255 / 0.15) 55%, transparent 80%);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
  opacity: 0.6;
  pointer-events: none;
  transition: opacity 400ms ease;
}
.lgs__panel:hover .lgs__rim, .lgs__panel:focus-within .lgs__rim { opacity: 1; }

.lgs__brand { display: flex; align-items: center; gap: 0.5rem; margin: 0; font: 500 0.6875rem/1 "Geist Mono", "JetBrains Mono", ui-monospace, monospace; letter-spacing: 0.16em; text-transform: uppercase; color: rgb(255 255 255 / 0.8); }
.lgs__logo { width: 14px; height: 14px; border-radius: 50%; background: conic-gradient(var(--lgs-c), var(--lgs-a), var(--lgs-b), var(--lgs-c)); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.5); }
.lgs__title { margin: 1.1rem 0 0; font-size: 1.75rem; font-weight: 600; letter-spacing: -0.035em; }
.lgs__sub { margin: 0.4rem 0 0; font-size: 0.875rem; line-height: 1.5; color: rgb(255 255 255 / 0.8); }
.lgs__sub strong { color: #fff; }

/* The mode switch: a drop of glass on a spring. */
.lgs__modes { position: relative; display: grid; grid-template-columns: 1fr 1fr; margin-top: 1.4rem; padding: 4px; border-radius: 999px; background: rgb(0 0 0 / 0.16); box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.2), inset 0 0 0 1px rgb(255 255 255 / 0.08); }
.lgs__drop {
  position: absolute;
  top: 4px;
  bottom: 4px;
  left: 0;
  border-radius: 999px;
  background: linear-gradient(rgb(255 255 255 / 0.34), rgb(255 255 255 / 0.14));
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.7), inset 0 -1px 1px rgb(255 255 255 / 0.2), 0 6px 14px -6px rgb(0 0 0 / 0.4);
  -webkit-backdrop-filter: blur(4px) saturate(1.8);
  backdrop-filter: blur(4px) saturate(1.8);
  will-change: transform;
}
.lgs__mode { position: relative; height: 2.25rem; border: 0; border-radius: 999px; background: none; color: rgb(255 255 255 / 0.72); font: inherit; font-size: 0.8125rem; font-weight: 600; cursor: pointer; transition: color 260ms ease; }
.lgs__mode[aria-checked="true"] { color: #fff; }
.lgs__mode:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }

.lgs__form { display: grid; gap: 0.85rem; margin-top: 1.2rem; }
.lgs__field { display: grid; gap: 0.4rem; }
.lgs__label { font-size: 0.8125rem; font-weight: 500; color: rgb(255 255 255 / 0.88); }
.lgs__input {
  width: 100%;
  height: 2.9rem;
  padding: 0 1rem;
  border: 0;
  border-radius: 14px;
  background: rgb(0 0 0 / 0.18);
  box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.22), inset 0 0 0 1px rgb(255 255 255 / 0.14);
  color: #fff;
  font: inherit;
  font-size: 0.9375rem;
  outline: none;
  transition: box-shadow 200ms ease, background 200ms ease;
}
.lgs__input::placeholder { color: rgb(255 255 255 / 0.5); }
.lgs__input:focus-visible { background: rgb(0 0 0 / 0.24); box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / 0.85); }
.lgs__input[aria-invalid] { box-shadow: inset 0 0 0 1.5px var(--lgs-err); }
/* The password row opens and closes by height. */
.lgs__more { display: grid; grid-template-rows: 0fr; opacity: 0; transition: grid-template-rows 480ms cubic-bezier(0.65, 0, 0.35, 1), opacity 300ms ease; margin-top: -0.85rem; }
.lgs__more > div { min-height: 0; overflow: hidden; }
.lgs__more[data-open] { grid-template-rows: 1fr; opacity: 1; margin-top: 0; transition: grid-template-rows 480ms cubic-bezier(0.65, 0, 0.35, 1), opacity 300ms ease 120ms, margin-top 480ms cubic-bezier(0.65, 0, 0.35, 1); }
.lgs__more > div > .lgs__field { padding: 2px; margin: -2px; }
.lgs__hint { margin: 0; font-size: 0.8125rem; line-height: 1.45; color: rgb(255 255 255 / 0.78); animation: lgs-fade 400ms ease 200ms both; }
@keyframes lgs-fade { from { opacity: 0; transform: translateY(-4px); } }
.lgs__error { margin: 0; font-size: 0.8125rem; line-height: 1.45; color: var(--lgs-err); }

.lgs__submit {
  height: 3rem;
  margin-top: 0.2rem;
  border: 0;
  border-radius: 999px;
  background: #fff;
  color: #17111f;
  font: inherit;
  font-size: 0.9375rem;
  font-weight: 600;
  text-shadow: none;
  cursor: pointer;
  box-shadow: 0 12px 26px -14px rgb(0 0 0 / 0.6);
  transition: transform 160ms ease;
}
@media (prefers-reduced-motion: no-preference) { .lgs__submit:hover:not(:disabled) { transform: translateY(-1px); } }
.lgs__submit:active:not(:disabled) { transform: scale(0.98); }
.lgs__submit:disabled { cursor: progress; }
.lgs__submit:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
/* The label rolls over a letter at a time. */
.lgs__roll { display: inline-flex; overflow: hidden; line-height: 1.25; }
.lgs__roll span { display: inline-block; animation: lgs-roll 460ms cubic-bezier(0.2, 0.9, 0.3, 1.15) both; animation-delay: calc(var(--i) * 22ms); }
@keyframes lgs-roll { from { transform: translateY(110%); opacity: 0; } }


.lgs__done { display: grid; justify-items: center; text-align: center; padding: 0.5rem 0; }
.lgs__done .lgs__title { margin-top: 1rem; }
.lgs__mark { display: grid; place-items: center; width: 3.5rem; height: 3.5rem; border-radius: 50%; background: linear-gradient(rgb(255 255 255 / 0.3), rgb(255 255 255 / 0.1)); box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.7), inset 0 0 0 1px rgb(255 255 255 / 0.2); animation: lgs-pop 520ms cubic-bezier(0.2, 0.9, 0.3, 1.3) 200ms both; }
.lgs__mark svg { width: 1.6rem; height: 1.6rem; fill: none; stroke: #fff; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.lgs__mark path { stroke-dasharray: 1; stroke-dashoffset: 1; animation: lgs-draw 520ms ease 520ms forwards; }
@keyframes lgs-pop { from { transform: scale(0.4); opacity: 0; } }
@keyframes lgs-draw { to { stroke-dashoffset: 0; } }
.lgs__ghost { margin-top: 1.25rem; height: 2.5rem; padding: 0 1.1rem; border: 0; border-radius: 999px; background: rgb(255 255 255 / 0.12); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.2); color: #fff; font: inherit; font-size: 0.8125rem; font-weight: 600; cursor: pointer; }
.lgs__ghost:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }

@container (max-width: 360px) { .lgs__panel { padding: 1.6rem 1.2rem 1.3rem; border-radius: 26px; } }

.lgs[data-motion="reduced"] *, .lgs[data-motion="reduced"] { animation-duration: 1ms !important; animation-delay: 0ms !important; animation-iteration-count: 1 !important; transition-duration: 1ms !important; }
@media (prefers-reduced-motion: reduce) {
  .lgs *, .lgs { animation-duration: 1ms !important; animation-delay: 0ms !important; animation-iteration-count: 1 !important; transition-duration: 1ms !important; }
}
`
