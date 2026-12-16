import { useEffect, useId, useRef, useState } from 'react';
import './style.css';

export interface ContrastPairPreset {
  readonly id: string;
  readonly label: string;
  readonly foreground: string;
  readonly background: string;
}

export interface ContrastPairValue {
  readonly foreground: string;
  readonly background: string;
}

export interface ContrastPairProps {
  /** 卡片标题，同时作为区域的无障碍名称 */
  readonly title?: string;
  /** 受控前景色（不透明 3 位或 6 位 HEX，如 #111827） */
  readonly foreground?: string;
  /** 受控背景色（不透明 3 位或 6 位 HEX，如 #FFFFFF） */
  readonly background?: string;
  /** 非受控初始前景色，同时作为「还原」目标，默认 #000000 */
  readonly defaultForeground?: string;
  /** 非受控初始背景色，同时作为「还原」目标，默认 #FFFFFF */
  readonly defaultBackground?: string;
  /** 合法色值变更时触发 */
  readonly onChange?: (value: ContrastPairValue) => void;
  /** 可选内置预设列表，传空数组可隐藏预设区 */
  readonly presets?: readonly ContrastPairPreset[];
  /** 自定义复制实现（主要用于测试或宿主集成），默认通过临时只读文本框执行 document.execCommand('copy') 写入剪贴板 */
  readonly onCopyColor?: (hex: string) => Promise<void> | void;
  /** 预览区标题文案 */
  readonly sampleHeading?: string;
  /** 预览区正文文案 */
  readonly sampleBody?: string;
  /** 预览区按钮文案 */
  readonly sampleAction?: string;
}

export const DEFAULT_PRESETS: readonly ContrastPairPreset[] = [
  { id: 'ink-paper', label: '白底黑字', foreground: '#000000', background: '#FFFFFF' },
  { id: 'midnight', label: '深海夜航', foreground: '#F8FAFC', background: '#0F172A' },
  { id: 'jade-mist', label: '青瓷晨雾', foreground: '#134E4A', background: '#F0FDFA' },
  { id: 'terracotta', label: '暖砂陶红', foreground: '#FFF7ED', background: '#9A3412' },
];

type ColorRole = 'foreground' | 'background';
type CopyStatus =
  | { readonly status: 'idle'; readonly hex: null }
  | { readonly status: 'copied' | 'error'; readonly hex: string };

const IDLE_COPY_STATUS: CopyStatus = { status: 'idle', hex: null };

const HEX_PATTERN = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/**
 * 解析 3 位或 6 位不透明 HEX 字符串，返回标准大写 6 位 HEX（如 #000000）；无效时返回 null。
 */
export function normalizeHex(input: string): string | null {
  const trimmed = input.trim();
  const match = HEX_PATTERN.exec(trimmed);
  if (!match) return null;
  const raw = match[1].toUpperCase();
  if (raw.length === 3) {
    return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`;
  }
  return `#${raw}`;
}

function hexToRgb(hex: string): readonly [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * 按 WCAG 2.1 标准计算两种不透明 HEX 颜色的对比度（范围 1 ~ 21）。
 */
export function getContrastRatio(hexA: string, hexB: string): number {
  const lA = relativeLuminance(hexA);
  const lB = relativeLuminance(hexB);
  const lighter = Math.max(lA, lB);
  const darker = Math.min(lA, lB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * 格式化对比度文本：整数显示如 21:1、1:1，小数保留最多两位。
 */
export function formatContrastRatio(ratio: number): string {
  const rounded = Math.round(ratio * 100) / 100;
  if (Number.isInteger(rounded)) {
    return `${rounded}:1`;
  }
  return `${rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}:1`;
}

function copyTextToClipboard(text: string): void {
  if (typeof document === 'undefined') {
    throw new Error('Document unavailable');
  }
  const previousActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.setAttribute('aria-hidden', 'true');
  textarea.tabIndex = -1;
  textarea.style.position = 'fixed';
  textarea.style.insetBlockStart = '-9999px';
  textarea.style.insetInlineStart = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  try {
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    if (!ok) {
      throw new Error('Copy command rejected');
    }
  } finally {
    document.body.removeChild(textarea);
    if (previousActive?.isConnected) {
      previousActive.focus({ preventScroll: true });
    }
  }
}

function getSafeColor(value: string | undefined, fallback: string): string {
  return (value && normalizeHex(value)) || fallback;
}

// Original two-ink landscape. Each shape uses one of the two selected colors.
function Coast({ paper }: { paper: string }) {
  return (
    <svg className="cp-coast" viewBox="0 0 480 300" fill="currentColor" aria-hidden="true" focusable="false">
      {/* Low sun and a narrow break in the clouds */}
      <circle cx="353" cy="130" r="57" />
      <g fill={paper}>
        <path d="M280 143h49l39 2-88 1zm45 15 103-2v5zm-30 10 115-1v7l-86-2-50 1zm-8 10h140v14H287z" />
      </g>
      <g fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        <path d="M226 110q10 1 16 7 4-9 13-12M254 125q5-1 11 2 2-6 8-9M270 95q5 0 9 4 3-6 8-7" />
      </g>
      {/* Far headland, a sail and the sun on the water */}
      <path d="M480 124l-14 5-6 6-15 4-9 9-8 2-7 5-11 4-12 10-21 8-14 7h117Z" />
      <path fill={paper} d="M480 133l-19 7-10 8-18 6 17-3 12-7 18-6zm-39 23-28 10-6 6 15-7z" />
      <path d="M186 183h282v1H186zm62 32 13-2 12-2-3 5-10 2-9 1zm12-35-1 31-13 1q8-11 14-32zm2 7 10 22-10 2z" />
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        {Array.from({ length: 13 }, (_, i) => {
          const y = 188 + i * 4.9;
          const c = 353 - i * 1.6 + Math.sin(i * 11) * 6;
          const r = 20 - i * 0.8 + Math.cos(i * 4) * 7;
          return (
            <path
              key={i}
              d={`M${c - r} ${y}h${r * 2}m${(i % 3) * 4 + 6} 0h${(i % 2) * 4 + 3}M${c - r - 20} ${y}h${7 + (i % 3) * 2}`}
              strokeWidth={i % 3 === 0 ? 2.7 : 1.4}
            />
          );
        })}
        <path
          strokeWidth="1.4"
          d="M171 190h59m10 0h3m31 0h30m-100 8h35m38 0h11m-130 8h61m62 0h26m-109 8h22m-7 10h24m10 0h20m-11 5h4m15-5h14m1 9h11m-65 4h23m8 1h14m41 19h8m19-3h21m-44 7h8m-37-13h19m85-56h86m-95 8h35m-26 7h47m-77 11h23m-18 9h11"
        />
      </g>
      {/* Lighthouse on the near cape */}
      <path d="M0 113l27 14 21 9 20 14 19 4 14 8 26-1 17 5 9 7 21 2 11 8 17 1 15 11-40-2-6 8-17 1 34 8 23 12-46-2 12 10 27 2 10 8 24 7 36 13 28 2 11 10-35 3 39 6 4 19H0z" />
      <path d="M128 166l5-31h11l5 34zm2-35h17v4h-17zm2-10h13v10h-13zm-3-2 9-7 10 7z" />
      <path
        fill={paper}
        d="M134 122h9v7h-9zm2 16h4l2 23-8-1zm1 5h2v4h-2zM0 122l38 17 33 24 25 6 15 10-19-6-23-7-35-22-34-13zm0 21 35 13 16 12-36-15-15-3zm108 24 16-1 28 7 4 6-10-5-19-5zm21 18 47 5 14 2-41-1zm-129 0 54 16 22 12-34-11L0 194zm46 6 57 11 41 15 18 1-17 4-44-16zm60 28 35 10 24 2 9 6-42-7zm-62 12 61 9 31 17-40-14zm110 9 31 4 42 9 23 8-66-14zm-152 24 86 13 32 14-41-11z"
      />
      <path d="M480 174l-28 4-14 5-29 5 38 2-11 11-14 6-12 7-27 4 34 7-42 8-15 12 18 2-38 15-9 9-20 3-20 26h189Z" />
      <path
        fill={paper}
        d="M480 186l-28 3-11 9 9-3zm0 30-35 6-29 12-22 4 18 1 37-13zm-81 38 13-6 14-1-38 17-30 5zm81 14-59 8-34 14 39-9z"
      />
    </svg>
  );
}

const marks = {
  reset: 'M3.5 4v6h6 M4 10a8.4 8.4 0 1 1 .9 6.4',
  swap: 'M8 20V4m-4 4 4-4 4 4m4-4v16m-4-4 4 4 4-4',
  copy: 'M9 6V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-1 M5 9h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z',
  check: 'm5 12 4.5 4.5L19 7',
  close: 'm6 6 12 12M6 18 18 6',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
};

function Mark({ name }: { name: keyof typeof marks }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
    >
      <path d={marks[name]} />
    </svg>
  );
}

export function ContrastPair({
  title = '配色对照卡',
  foreground: controlledForeground,
  background: controlledBackground,
  defaultForeground = '#000000',
  defaultBackground = '#FFFFFF',
  onChange,
  presets = DEFAULT_PRESETS,
  onCopyColor,
  sampleHeading = '落日航线',
  sampleBody = '下一站，灯塔海岸。',
  sampleAction = '查看行程',
}: ContrastPairProps) {
  const baseId = useId();
  const initialFg = getSafeColor(defaultForeground, '#000000');
  const initialBg = getSafeColor(defaultBackground, '#FFFFFF');

  const isControlledFg = controlledForeground !== undefined;
  const isControlledBg = controlledBackground !== undefined;

  const [internalFg, setInternalFg] = useState<string>(initialFg);
  const [internalBg, setInternalBg] = useState<string>(initialBg);

  const activeFg = isControlledFg ? getSafeColor(controlledForeground, internalFg) : internalFg;
  const activeBg = isControlledBg ? getSafeColor(controlledBackground, internalBg) : internalBg;

  const [fgDraft, setFgDraft] = useState<string>(activeFg);
  const [bgDraft, setBgDraft] = useState<string>(activeBg);
  const [fgError, setFgError] = useState<string | null>(null);
  const [bgError, setBgError] = useState<string | null>(null);

  const [copyStatus, setCopyStatus] = useState<Record<ColorRole, CopyStatus>>({
    foreground: IDLE_COPY_STATUS,
    background: IDLE_COPY_STATUS,
  });
  const [announcement, setAnnouncement] = useState<string>('');

  const fgDraftRef = useRef<string>(fgDraft);
  fgDraftRef.current = fgDraft;
  const bgDraftRef = useRef<string>(bgDraft);
  bgDraftRef.current = bgDraft;

  const activeHexRef = useRef<Record<ColorRole, string>>({
    foreground: activeFg,
    background: activeBg,
  });
  activeHexRef.current = {
    foreground: activeFg,
    background: activeBg,
  };

  const copySeqRef = useRef<Record<ColorRole, number>>({
    foreground: 0,
    background: 0,
  });
  const isMountedRef = useRef<boolean>(true);

  const copyTimersRef = useRef<Record<ColorRole, ReturnType<typeof setTimeout> | null>>({
    foreground: null,
    background: null,
  });

  // 外部受控值变化时同步输入框草稿；若草稿已对应当前色值（例如逐字输入 #123 途中）则保留用户草稿，失焦再规范化
  useEffect(() => {
    if (normalizeHex(fgDraftRef.current) !== activeFg) {
      setFgDraft(activeFg);
      setFgError(null);
    }
  }, [activeFg]);

  useEffect(() => {
    if (normalizeHex(bgDraftRef.current) !== activeBg) {
      setBgDraft(activeBg);
      setBgError(null);
    }
  }, [activeBg]);

  // 卸载时标记并清理所有计时器，忽略未完成的异步回调
  useEffect(() => {
    isMountedRef.current = true;
    const timers = copyTimersRef.current;
    return () => {
      isMountedRef.current = false;
      if (timers.foreground) clearTimeout(timers.foreground);
      if (timers.background) clearTimeout(timers.background);
    };
  }, []);

  const commitColors = (nextFg: string, nextBg: string) => {
    if (!isControlledFg) setInternalFg(nextFg);
    if (!isControlledBg) setInternalBg(nextBg);
    onChange?.({ foreground: nextFg, background: nextBg });
  };

  const handleDraftChange = (role: ColorRole, rawValue: string) => {
    const setDraft = role === 'foreground' ? setFgDraft : setBgDraft;
    const setError = role === 'foreground' ? setFgError : setBgError;
    clearCopyState(role);
    setDraft(rawValue);

    const parsed = normalizeHex(rawValue);
    if (!parsed) {
      setError('请输入三位或六位 HEX 色值');
      return;
    }

    setError(null);
    if (role === 'foreground') {
      commitColors(parsed, activeBg);
    } else {
      commitColors(activeFg, parsed);
    }
  };

  const handleDraftBlur = (role: ColorRole) => {
    const draft = role === 'foreground' ? fgDraft : bgDraft;
    const setDraft = role === 'foreground' ? setFgDraft : setBgDraft;
    const parsed = normalizeHex(draft);
    if (parsed) {
      setDraft(parsed);
    }
  };

  const handlePickerChange = (role: ColorRole, hexValue: string) => {
    const parsed = normalizeHex(hexValue);
    if (!parsed) return;
    clearCopyState(role);
    if (role === 'foreground') {
      setFgDraft(parsed);
      setFgError(null);
      commitColors(parsed, activeBg);
    } else {
      setBgDraft(parsed);
      setBgError(null);
      commitColors(activeFg, parsed);
    }
  };

  const clearCopyState = (role?: ColorRole) => {
    const roles: ColorRole[] = role ? [role] : ['foreground', 'background'];
    for (const r of roles) {
      copySeqRef.current[r] += 1;
      if (copyTimersRef.current[r]) {
        clearTimeout(copyTimersRef.current[r]!);
        copyTimersRef.current[r] = null;
      }
    }
    setCopyStatus((prev) => ({
      foreground: roles.includes('foreground') ? IDLE_COPY_STATUS : prev.foreground,
      background: roles.includes('background') ? IDLE_COPY_STATUS : prev.background,
    }));
  };

  const handleSwap = () => {
    const nextFg = activeBg;
    const nextBg = activeFg;
    setFgDraft(nextFg);
    setBgDraft(nextBg);
    setFgError(null);
    setBgError(null);
    clearCopyState();
    commitColors(nextFg, nextBg);
    setAnnouncement(`已交换前景 ${nextFg} 与背景 ${nextBg}`);
  };

  const handleReset = () => {
    setFgDraft(initialFg);
    setBgDraft(initialBg);
    setFgError(null);
    setBgError(null);
    clearCopyState();
    commitColors(initialFg, initialBg);
    setAnnouncement(`已还原默认配色，前景 ${initialFg}，背景 ${initialBg}`);
  };

  const handlePresetSelect = (preset: ContrastPairPreset) => {
    const nextFg = normalizeHex(preset.foreground);
    const nextBg = normalizeHex(preset.background);
    if (!nextFg || !nextBg) return;
    setFgDraft(nextFg);
    setBgDraft(nextBg);
    setFgError(null);
    setBgError(null);
    clearCopyState();
    commitColors(nextFg, nextBg);
    setAnnouncement(`已应用预设「${preset.label}」`);
  };

  const handleCopy = async (role: ColorRole) => {
    const hex = role === 'foreground' ? activeFg : activeBg;
    const label = role === 'foreground' ? '前景色' : '背景色';
    const seq = ++copySeqRef.current[role];

    if (copyTimersRef.current[role]) {
      clearTimeout(copyTimersRef.current[role]!);
      copyTimersRef.current[role] = null;
    }

    try {
      if (onCopyColor) {
        await onCopyColor(hex);
      } else {
        copyTextToClipboard(hex);
      }

      if (!isMountedRef.current || copySeqRef.current[role] !== seq || activeHexRef.current[role] !== hex) {
        return;
      }

      setCopyStatus((prev) => ({ ...prev, [role]: { status: 'copied', hex } }));
      setAnnouncement(`已复制${label} ${hex}`);
      copyTimersRef.current[role] = setTimeout(() => {
        if (!isMountedRef.current || copySeqRef.current[role] !== seq) return;
        setCopyStatus((prev) => ({ ...prev, [role]: IDLE_COPY_STATUS }));
        copyTimersRef.current[role] = null;
      }, 2200);
    } catch {
      if (!isMountedRef.current || copySeqRef.current[role] !== seq || activeHexRef.current[role] !== hex) {
        return;
      }
      setCopyStatus((prev) => ({ ...prev, [role]: { status: 'error', hex } }));
      setAnnouncement(`复制${label} ${hex} 失败，请重试`);
    }
  };

  const ratio = getContrastRatio(activeFg, activeBg);
  const ratioText = formatContrastRatio(ratio);
  const passLargeAA = ratio >= 3;
  const passNormalAA = ratio >= 4.5;
  const passNormalAAA = ratio >= 7;

  const isDefault =
    activeFg === initialFg && activeBg === initialBg && fgDraft === initialFg && bgDraft === initialBg;
  const entries = [
    { role: 'foreground', name: '前景色', hex: activeFg, value: fgDraft, error: fgError },
    { role: 'background', name: '背景色', hex: activeBg, value: bgDraft, error: bgError },
  ] as const;
  const grades = [
    { name: '正文 AA', pass: passNormalAA, minimum: 4.5 },
    { name: '大字 AA', pass: passLargeAA, minimum: 3 },
    { name: '正文 AAA', pass: passNormalAAA, minimum: 7 },
  ];

  return (
    <section className="swan-contrast-pair" aria-labelledby={baseId + '-title'}>
      <div className="cp-layout">
        <div
          className="cp-poster"
          role="group"
          aria-label={`配色预览，前景 ${activeFg}，背景 ${activeBg}`}
          style={{ backgroundColor: activeBg, color: activeFg }}
        >
          <div className="cp-sample">
            <h3>{sampleHeading}</h3>
            <p>{sampleBody}</p>
            <span style={{ backgroundColor: activeFg, color: activeBg }}>
              {sampleAction}
              <Mark name="arrow" />
            </span>
          </div>
          <Coast paper={activeBg} />
        </div>
        <div className="cp-controls">
          <header>
            <h2 id={baseId + '-title'}>{title}</h2>
            <button
              type="button"
              aria-label="还原默认配色"
              title="还原默认配色"
              onClick={handleReset}
              disabled={isDefault}
            >
              <Mark name="reset" />
            </button>
          </header>
          <div className="cp-stats">
            <div>
              <div className="cp-caption" id={baseId + '-ratio'}>
                对比度
              </div>
              <output aria-labelledby={baseId + '-ratio'} aria-live="polite" aria-atomic="true">
                <b>{ratioText.split(':')[0]}</b>
                <span className="cp-unit">:1</span>
              </output>
            </div>
            <ul aria-label="WCAG 达标情况">
              {grades.map((g) => (
                <li key={g.name} data-pass={g.pass} title={g.name + ' 最低 ' + g.minimum + ':1'}>
                  <span className="cp-grade">
                    <Mark name={g.pass ? 'check' : 'close'} />
                  </span>
                  {g.name}
                  <span className="cp-sr">{g.pass ? '通过' : '未通过'}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="cp-pair">
            <div className="cp-fields">
              {entries.map(({ role, name, hex, value, error }) => {
                const state = copyStatus[role].hex === hex ? copyStatus[role].status : 'idle';
                const id = baseId + '-' + role;
                const hint = state === 'error' ? '复制失败，重试' : state === 'copied' ? '已复制' : name;
                return (
                  <div key={role} className="cp-field" data-error={!!error}>
                    <div className="cp-line">
                      <label className="cp-picker" title={'选择' + name}>
                        <span style={{ background: hex }} />
                        <input
                          type="color"
                          value={hex}
                          aria-label={'选择' + name}
                          onChange={(e) => handlePickerChange(role, e.target.value)}
                        />
                      </label>
                      <div className="cp-hex">
                        <label htmlFor={id} data-status={state}>
                          {state === 'error' ? '点击重试' : hint}
                        </label>
                        <input
                          type="text"
                          id={id}
                          inputMode="text"
                          autoComplete="off"
                          spellCheck={false}
                          aria-label={name}
                          aria-invalid={!!error}
                          aria-describedby={error ? id + '-error' : undefined}
                          placeholder={role === 'foreground' ? '#000000' : '#FFFFFF'}
                          value={value}
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => handleDraftChange(role, e.target.value)}
                          onBlur={() => handleDraftBlur(role)}
                        />
                      </div>
                      <button
                        type="button"
                        data-status={state}
                        aria-label={`${state === 'error' ? '重试' : ''}复制${name} ${hex}`}
                        title={state === 'idle' ? '复制' + name : hint}
                        onClick={() => void handleCopy(role)}
                      >
                        <Mark name={state === 'error' ? 'reset' : state === 'copied' ? 'check' : 'copy'} />
                      </button>
                    </div>
                    {error && (
                      <p id={id + '-error'} className="cp-error" role="alert">
                        {error}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              className="cp-swap"
              aria-label="交换前景和背景"
              title="交换前景和背景"
              onClick={handleSwap}
            >
              <Mark name="swap" />
            </button>
          </div>
          {!!presets.length && (
            <div className="cp-presets" role="group" aria-label="配色预设">
              {presets.map((p) => {
                const fg = normalizeHex(p.foreground);
                const bg = normalizeHex(p.background);
                if (!fg || !bg) return null;
                const selected = fg === activeFg && bg === activeBg;
                return (
                  <button
                    type="button"
                    aria-label={p.label}
                    title={p.label}
                    aria-pressed={selected}
                    onClick={() => handlePresetSelect(p)}
                    key={p.id}
                  >
                    <span className="cp-chip" style={{ backgroundColor: bg, color: fg }} aria-hidden="true">
                      <span />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
      <div className="cp-sr" role="status" aria-live="polite">
        {announcement}
      </div>
    </section>
  );
}

const sea = { id: 'ultramarine', label: '海岸蓝', foreground: '#F5F9FF', background: '#1646BD' };
const demoPresets = [sea, ...DEFAULT_PRESETS];

export default function Demo() {
  const [pair, setPair] = useState<ContrastPairValue>({
    foreground: sea.foreground,
    background: sea.background,
  });
  return (
    <div className="swan-contrast-pair-demo">
      <ContrastPair
        foreground={pair.foreground}
        background={pair.background}
        defaultForeground={sea.foreground}
        defaultBackground={sea.background}
        presets={demoPresets}
        onChange={setPair}
      />
    </div>
  );
}
