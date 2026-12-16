/*!
 * Adapted for Swan UI from https://github.com/ham7a311/Vitrine/tree/main/src/registry/sections/quickstart-checklist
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
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

const copy = {
  zh: { title: "设置工作区", done: "已完成", mark: "标记为完成", undo: "撤销完成", all: "全部完成", setup: "设置进度", tasks: [
    ["创建项目", "从空白画布开始，给第一个项目取一个方便查找的名字。"],
    ["邀请成员", "在成员设置中填写同事的邮箱，选择编辑或只读权限。"],
    ["分享成果", "选中已完成的画面，生成预览链接并发给团队。"],
  ] },
  en: { title: "Set up your space", done: "Done", mark: "Mark as done", undo: "Undo", all: "All done", setup: "Setup progress", tasks: [
    ["Create a project", "Start with a blank canvas. Give your first project a name you can find later."],
    ["Invite teammates", "Enter a teammate’s email in Members and choose edit or view access."],
    ["Share your work", "Select your finished frames and share a preview link with the team."],
  ] },
  ko: { title: "작업 공간 설정", done: "완료", mark: "완료로 표시", undo: "완료 취소", all: "모두 완료", setup: "설정 진행 상황", tasks: [
    ["프로젝트 만들기", "빈 캔버스에서 시작하고 찾기 쉬운 이름을 붙이세요."],
    ["팀원 초대", "멤버 설정에서 동료 이메일을 입력하고 편집 또는 보기 권한을 선택하세요."],
    ["작업 공유", "완성한 화면을 선택해 미리보기 링크를 팀원에게 공유하세요."],
  ] },
  ja: { title: "ワークスペース設定", done: "完了", mark: "完了にする", undo: "完了を取り消す", all: "すべて完了", setup: "設定の進捗", tasks: [
    ["プロジェクトを作成", "白紙のキャンバスから始めて、見つけやすい名前を付けましょう。"],
    ["メンバーを招待", "メンバー設定でメールアドレスを入力し、編集または閲覧の権限を選びます。"],
    ["成果を共有", "完成した画面を選んでプレビューリンクをチームに共有します。"],
  ] },
  tr: { title: "Alanını hazırla", done: "Bitti", mark: "Tamamla", undo: "Geri al", all: "Hepsi bitti", setup: "Kurulum ilerlemesi", tasks: [
    ["Bir proje oluştur", "Boş bir tuvalden başla. Projene kolayca bulabileceğin bir ad ver."],
    ["Ekibini davet et", "Üyeler bölümüne e-posta adresini gir ve düzenleme veya görüntüleme iznini seç."],
    ["Çalışmanı paylaş", "Biten ekranları seç ve önizleme bağlantısını ekibinle paylaş."],
  ] },
};

const defaultSteps = Object.fromEntries(Object.entries(copy).map(([locale, t]) => [
  locale, t.tasks.map(([title, body], i) => ({ id: String(i), title, body })),
])) as Record<keyof typeof copy, QuickstartStep[]>;


export type QuickstartStep = {
  id: string;
  title: string;
  body: ReactNode;
  /** A primary action for this step, e.g. opening a dialog. */
  action?: { label: string; onClick: () => void };
};
export type QuickstartChecklistProps = {
  title?: string;
  locale?: keyof typeof copy;
  steps?: QuickstartStep[];
  /** Remember finished steps across visits under this key. */
  storageKey?: string;
  onComplete?: () => void;
  theme?: "light" | "dark";
  className?: string;
};

/**
 * Quickstart Checklist
 * Onboarding as a short stack of numbered cards. The next unfinished step is
 * open; marking it done stamps it, folds it away and opens the one after.
 * A segmented bar keeps count.
 */
export function QuickstartChecklist({ locale = "zh", title = copy[locale].title, steps = defaultSteps[locale], storageKey, onComplete, theme = "light", className = "" }: QuickstartChecklistProps) {
  const t = copy[locale];
  const id = useId();
  const [done, setDone] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(steps[0]?.id ?? null);
  const heads = useRef(new Map<string, HTMLButtonElement>());
  const reported = useRef(false);

  useEffect(() => {
    if (!storageKey) return;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (Array.isArray(saved)) {
        const valid = steps.filter((s) => saved.includes(s.id)).map((s) => s.id);
        setDone(valid);
        setOpen(steps.find((s) => !valid.includes(s.id))?.id ?? null);
        reported.current = valid.length === steps.length;
      }
    } catch { /* storage unavailable or corrupt */ }
  }, [storageKey, steps]);

  const save = (next: string[]) => {
    setDone(next);
    if (storageKey) try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* storage unavailable */ }
    if (next.length === steps.length && !reported.current) { reported.current = true; onComplete?.(); }
    if (next.length < steps.length) reported.current = false;
  };
  const finish = (stepId: string) => {
    const next = [...done.filter((d) => d !== stepId), stepId];
    save(next);
    const following = steps.find((s) => !next.includes(s.id));
    setOpen(following?.id ?? null);
    requestAnimationFrame(() => heads.current.get(following?.id ?? stepId)?.focus());
  };
  const undo = (stepId: string) => { save(done.filter((d) => d !== stepId)); setOpen(stepId); };

  const count = done.length;
  return (
    <section className={`qstart qstart--${theme} ${className}`} aria-labelledby={`${id}-title`}>
      <style>{styles}</style>
      <header className="qstart__head">
        <h3 id={`${id}-title`} className="qstart__title">{title}</h3>
        <p className="qstart__count" aria-live="polite">{count === steps.length ? t.all : `${count} / ${steps.length}`}</p>
      </header>
      <div className="qstart__bar" role="progressbar" aria-label={t.setup} aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={count} style={{ "--n": steps.length } as CSSProperties}>
        {steps.map((s) => <span key={s.id} data-done={done.includes(s.id) || undefined} />)}
      </div>
      <ol className="qstart__steps">
        {steps.map((step, i) => {
          const isDone = done.includes(step.id);
          const isOpen = open === step.id;
          return (
            <li key={step.id} className="qstart__step" data-done={isDone || undefined} data-open={isOpen || undefined}>
              <h4 className="qstart__step-head">
                <button
                  ref={(el) => { if (el) heads.current.set(step.id, el); else heads.current.delete(step.id); }}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`${id}-${step.id}`}
                  onClick={() => setOpen(isOpen ? null : step.id)}
                >
                  <span className="qstart__num" aria-hidden="true">{isDone ? "✓" : String(i + 1).padStart(2, "0")}</span>
                  <span className="qstart__name">{step.title}</span>
                  {isDone && <span className="qstart__stamp">{t.done}</span>}
                  <svg className="qstart__chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
                </button>
              </h4>
              <div id={`${id}-${step.id}`} className="qstart__body" hidden={!isOpen}>
                <div className="qstart__copy">{step.body}</div>
                <div className="qstart__actions">
                  {step.action && <button type="button" className="qstart__btn qstart__btn--primary" onClick={step.action.onClick}>{step.action.label}</button>}
                  {isDone
                    ? <button type="button" className="qstart__btn" onClick={() => undo(step.id)}>{t.undo}</button>
                    : <button type="button" className="qstart__btn qstart__btn--primary" onClick={() => finish(step.id)}>{t.mark}</button>}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}


export default QuickstartChecklist;

const styles = `
/* Quickstart Checklist — numbered onboarding cards with a segmented bar. */
.qstart {
  --qs-page: #f4efea;
  --qs-paper: #ffffff;
  --qs-ink: #383838;
  --qs-muted: #6f6a64;
  --qs-faint: #a39e97;
  --qs-line: #383838;
  --qs-shadow: #383838;
  --qs-yellow: #ffde00;
  --qs-sky: #6fc2ff;
  --qs-teal: #128272;
  --qs-done-bg: #eaf6f3;
  box-sizing: border-box;
  container-type: inline-size;
  width: min(100%, 34rem);
  margin-inline: auto;
  color: var(--qs-ink);
  font: 400 15px/1.55 "Inter", ui-sans-serif, system-ui, sans-serif;
}
.qstart--dark {
  --qs-page: #1f1f1f;
  --qs-paper: #2a2927;
  --qs-ink: #f4efea;
  --qs-muted: #b9b2a9;
  --qs-faint: #7d776f;
  --qs-line: #f4efea;
  --qs-shadow: #000000;
  --qs-teal: #51c4b4;
  --qs-done-bg: #23332f;
}
.qstart *, .qstart *::before, .qstart *::after { box-sizing: border-box; }

.qstart__head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
.qstart__title { margin: 0; font: 500 clamp(22px, 5cqi, 28px)/1.15 "DM Mono", "JetBrains Mono", ui-monospace, monospace; text-transform: uppercase; letter-spacing: -0.01em; }
.qstart__count { margin: 0; font: 500 12px "DM Mono", ui-monospace, monospace; text-transform: uppercase; letter-spacing: 0.04em; color: var(--qs-muted); }
.qstart__bar { display: grid; grid-template-columns: repeat(var(--n), 1fr); gap: 6px; margin-bottom: 20px; }
.qstart__bar span { height: 12px; border: 2px solid var(--qs-line); background: var(--qs-paper); transition: background-color 260ms cubic-bezier(.2,.8,.2,1); }
.qstart__bar span[data-done] { background: var(--qs-teal); }

.qstart__steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.qstart__step { border: 2px solid var(--qs-line); border-radius: 2px; background: var(--qs-paper); transition: box-shadow 160ms cubic-bezier(.2,.8,.2,1), transform 160ms cubic-bezier(.2,.8,.2,1); }
.qstart__step[data-open] { box-shadow: 4px 4px 0 var(--qs-shadow); transform: translate(-2px, -2px); }
.qstart__step[data-done]:not([data-open]) { background: var(--qs-done-bg); }
.qstart__step-head { margin: 0; }
.qstart__step-head button {
  display: flex; align-items: center; gap: 12px; width: 100%; min-height: 56px; padding: 10px 14px;
  border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.qstart__num { display: grid; place-items: center; flex: none; width: 34px; height: 30px; border: 2px solid var(--qs-line); background: var(--qs-yellow); color: #383838; font: 500 13px/1 "DM Mono", ui-monospace, monospace; }
.qstart__step[data-done] .qstart__num { background: var(--qs-teal); color: #fff; }
.qstart__name { flex: 1; min-width: 0; font-size: 16px; font-weight: 500; }
.qstart__step[data-done] .qstart__name { color: var(--qs-muted); text-decoration: line-through; text-decoration-thickness: 1.5px; }
.qstart__stamp {
  padding: 2px 6px; border: 2px solid var(--qs-teal); color: var(--qs-teal); transform: rotate(-4deg);
  font: 500 11px/1.2 "DM Mono", ui-monospace, monospace; letter-spacing: 0.1em; text-transform: uppercase;
  animation: qstart-stamp 320ms cubic-bezier(.34,1.56,.64,1);
}
.qstart__chev { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transition: transform 160ms cubic-bezier(.2,.8,.2,1); }
.qstart__step[data-open] .qstart__chev { transform: rotate(180deg); }
.qstart__body { padding: 0 14px 16px 60px; }
.qstart__body[hidden] { display: none; }
.qstart__copy { color: var(--qs-muted); }
.qstart__copy p { margin: 0 0 8px; }
.qstart__copy code { padding: 1px 5px; border: 1.5px solid var(--qs-faint); font: 13px "DM Mono", ui-monospace, monospace; color: var(--qs-ink); }
.qstart__actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.qstart__btn {
  min-height: 38px; padding: 0 14px; border: 2px solid var(--qs-line); border-radius: 2px; background: var(--qs-paper); color: var(--qs-ink); cursor: pointer;
  font: 500 12px/1 "DM Mono", ui-monospace, monospace; letter-spacing: 0.03em; text-transform: uppercase;
  transition: transform 120ms cubic-bezier(.2,.8,.2,1), box-shadow 120ms cubic-bezier(.2,.8,.2,1);
}
.qstart__btn--primary { background: var(--qs-sky); color: #383838; }
.qstart__btn:hover { transform: translate(-2px, -2px); box-shadow: 2px 2px 0 var(--qs-shadow); }
.qstart__btn:active { transform: none; box-shadow: none; }
.qstart button:focus-visible { outline: 2px solid var(--qs-sky); outline-offset: 2px; }

@container (max-width: 28rem) { .qstart__body { padding-left: 14px; } .qstart__step-head button { gap: 8px; padding: 8px; } .qstart__name { font-size: 14px; } }
@keyframes qstart-stamp { from { opacity: 0; transform: rotate(-4deg) scale(1.6); } }
@media (prefers-reduced-motion: reduce) {
  .qstart__step, .qstart__chev, .qstart__btn, .qstart__bar span { transition: none; }
  .qstart__step[data-open], .qstart__btn:hover { transform: none; }
  .qstart__stamp { animation: none; }
}
`
