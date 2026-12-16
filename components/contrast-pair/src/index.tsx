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
  const previousActive =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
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

export function ContrastPair({
  title = '配色对照卡',
  foreground: controlledForeground,
  background: controlledBackground,
  defaultForeground = '#000000',
  defaultBackground = '#FFFFFF',
  onChange,
  presets = DEFAULT_PRESETS,
  onCopyColor,
  sampleHeading = '让关键信息在任何背景下都清晰可读',
  sampleBody = '正文 15px · 用于检查常规段落与辅助说明在当前前景和背景下的辨识度，避免因对比度不足造成阅读疲劳。',
  sampleAction = '主要操作按钮',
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
    setDraft(rawValue);

    const parsed = normalizeHex(rawValue);
    if (!parsed) {
      setError('请输入 3 位或 6 位不透明 HEX 色值，例如 #0F172A 或 #FFF');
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
    setAnnouncement(`已还原为默认配色：前景 ${initialFg}，背景 ${initialBg}`);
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

  const isDefault = activeFg === initialFg && activeBg === initialBg;

  const fgCopyState =
    copyStatus.foreground.hex === activeFg ? copyStatus.foreground.status : 'idle';
  const bgCopyState =
    copyStatus.background.hex === activeBg ? copyStatus.background.status : 'idle';

  const titleId = `${baseId}-title`;
  const fgInputId = `${baseId}-fg-input`;
  const fgPickerId = `${baseId}-fg-picker`;
  const fgErrorId = `${baseId}-fg-error`;
  const bgInputId = `${baseId}-bg-input`;
  const bgPickerId = `${baseId}-bg-picker`;
  const bgErrorId = `${baseId}-bg-error`;

  return (
    <section className="swan-contrast-pair" aria-labelledby={titleId}>
      <header className="swan-contrast-pair__header">
        <div className="swan-contrast-pair__heading-group">
          <h2 id={titleId} className="swan-contrast-pair__title">
            {title}
          </h2>
          <p className="swan-contrast-pair__subtitle">
            实时对比前景与背景在标题、正文和按钮中的可读性
          </p>
        </div>

        <div className="swan-contrast-pair__metrics" aria-label="对比度结果">
          <div className="swan-contrast-pair__ratio-box">
            <span className="swan-contrast-pair__ratio-label">对比度</span>
            <output className="swan-contrast-pair__ratio-value" aria-live="polite">
              {ratioText}
            </output>
          </div>

          <ul className="swan-contrast-pair__badges" aria-label="WCAG 达标情况">
            <li
              className={`swan-contrast-pair__badge ${
                passNormalAA ? 'is-pass' : 'is-fail'
              }`}
            >
              <span aria-hidden="true">{passNormalAA ? '✓' : '×'}</span>
              <span>正文 AA</span>
              <span className="swan-contrast-pair__sr-only">
                {passNormalAA ? '通过' : '未通过'}
              </span>
            </li>
            <li
              className={`swan-contrast-pair__badge ${
                passLargeAA ? 'is-pass' : 'is-fail'
              }`}
            >
              <span aria-hidden="true">{passLargeAA ? '✓' : '×'}</span>
              <span>大字 AA</span>
              <span className="swan-contrast-pair__sr-only">
                {passLargeAA ? '通过' : '未通过'}
              </span>
            </li>
            <li
              className={`swan-contrast-pair__badge ${
                passNormalAAA ? 'is-pass' : 'is-fail'
              }`}
            >
              <span aria-hidden="true">{passNormalAAA ? '✓' : '×'}</span>
              <span>增强 AAA</span>
              <span className="swan-contrast-pair__sr-only">
                {passNormalAAA ? '通过' : '未通过'}
              </span>
            </li>
          </ul>
        </div>
      </header>

      <div
        className="swan-contrast-pair__preview"
        style={{ color: activeFg, backgroundColor: activeBg }}
        aria-label={`配色预览：前景 ${activeFg}，背景 ${activeBg}`}
      >
        <div className="swan-contrast-pair__preview-meta">
          <span>前景 {activeFg}</span>
          <span aria-hidden="true">·</span>
          <span>背景 {activeBg}</span>
        </div>
        <h3 className="swan-contrast-pair__preview-heading">{sampleHeading}</h3>
        <p className="swan-contrast-pair__preview-body">{sampleBody}</p>
        <div className="swan-contrast-pair__preview-actions">
          <span
            className="swan-contrast-pair__preview-button"
            style={{ color: activeBg, backgroundColor: activeFg }}
          >
            {sampleAction}
          </span>
          <span
            className="swan-contrast-pair__preview-outline"
            style={{ color: activeFg, borderColor: activeFg }}
          >
            描边标签
          </span>
        </div>
      </div>

      <div className="swan-contrast-pair__controls">
        <div className="swan-contrast-pair__field">
          <div className="swan-contrast-pair__field-head">
            <label htmlFor={fgInputId} className="swan-contrast-pair__label">
              前景色（文字）
            </label>
            <button
              type="button"
              className={`swan-contrast-pair__copy-btn ${
                fgCopyState === 'error' ? 'is-error' : ''
              }`}
              onClick={() => void handleCopy('foreground')}
              aria-label={`复制前景色 ${activeFg}`}
            >
              {fgCopyState === 'copied'
                ? `✓ 已复制 ${copyStatus.foreground.hex}`
                : fgCopyState === 'error'
                  ? '× 复制失败，点此重试'
                  : `复制 ${activeFg}`}
            </button>
          </div>
          <div className="swan-contrast-pair__input-row">
            <input
              id={fgPickerId}
              type="color"
              className="swan-contrast-pair__swatch"
              value={activeFg}
              onChange={(e) => handlePickerChange('foreground', e.target.value)}
              aria-label="选择前景色"
            />
            <input
              id={fgInputId}
              type="text"
              inputMode="text"
              autoComplete="off"
              spellCheck={false}
              className={`swan-contrast-pair__text-input ${fgError ? 'is-invalid' : ''}`}
              value={fgDraft}
              onChange={(e) => handleDraftChange('foreground', e.target.value)}
              onBlur={() => handleDraftBlur('foreground')}
              aria-invalid={Boolean(fgError)}
              aria-describedby={fgError ? fgErrorId : undefined}
              placeholder="#000000"
            />
          </div>
          {fgError && (
            <p id={fgErrorId} className="swan-contrast-pair__error" role="alert">
              <span aria-hidden="true">!</span> {fgError}
            </p>
          )}
        </div>

        <div className="swan-contrast-pair__field">
          <div className="swan-contrast-pair__field-head">
            <label htmlFor={bgInputId} className="swan-contrast-pair__label">
              背景色（画布）
            </label>
            <button
              type="button"
              className={`swan-contrast-pair__copy-btn ${
                bgCopyState === 'error' ? 'is-error' : ''
              }`}
              onClick={() => void handleCopy('background')}
              aria-label={`复制背景色 ${activeBg}`}
            >
              {bgCopyState === 'copied'
                ? `✓ 已复制 ${copyStatus.background.hex}`
                : bgCopyState === 'error'
                  ? '× 复制失败，点此重试'
                  : `复制 ${activeBg}`}
            </button>
          </div>
          <div className="swan-contrast-pair__input-row">
            <input
              id={bgPickerId}
              type="color"
              className="swan-contrast-pair__swatch"
              value={activeBg}
              onChange={(e) => handlePickerChange('background', e.target.value)}
              aria-label="选择背景色"
            />
            <input
              id={bgInputId}
              type="text"
              inputMode="text"
              autoComplete="off"
              spellCheck={false}
              className={`swan-contrast-pair__text-input ${bgError ? 'is-invalid' : ''}`}
              value={bgDraft}
              onChange={(e) => handleDraftChange('background', e.target.value)}
              onBlur={() => handleDraftBlur('background')}
              aria-invalid={Boolean(bgError)}
              aria-describedby={bgError ? bgErrorId : undefined}
              placeholder="#FFFFFF"
            />
          </div>
          {bgError && (
            <p id={bgErrorId} className="swan-contrast-pair__error" role="alert">
              <span aria-hidden="true">!</span> {bgError}
            </p>
          )}
        </div>
      </div>

      <div className="swan-contrast-pair__toolbar">
        <button
          type="button"
          className="swan-contrast-pair__btn swan-contrast-pair__btn--primary"
          onClick={handleSwap}
        >
          ⇄ 交换前景与背景
        </button>
        <button
          type="button"
          className="swan-contrast-pair__btn"
          onClick={handleReset}
          disabled={isDefault && !fgError && !bgError}
        >
          ↺ 还原默认
        </button>
      </div>

      {presets.length > 0 && (
        <div className="swan-contrast-pair__presets" role="group" aria-label="配色预设">
          <span className="swan-contrast-pair__presets-label">快捷预设</span>
          <div className="swan-contrast-pair__presets-list">
            {presets.map((preset) => {
              const pFg = normalizeHex(preset.foreground);
              const pBg = normalizeHex(preset.background);
              const isSelected = pFg === activeFg && pBg === activeBg;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`swan-contrast-pair__preset-btn ${
                    isSelected ? 'is-selected' : ''
                  }`}
                  aria-pressed={isSelected}
                  onClick={() => handlePresetSelect(preset)}
                >
                  <span
                    className="swan-contrast-pair__preset-dot"
                    style={{
                      backgroundColor: pBg ?? '#FFFFFF',
                      color: pFg ?? '#000000',
                    }}
                    aria-hidden="true"
                  >
                    A
                  </span>
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="swan-contrast-pair__sr-only" aria-live="polite" role="status">
        {announcement}
      </div>
    </section>
  );
}

export default function Demo() {
  const [pair, setPair] = useState<ContrastPairValue>({
    foreground: '#000000',
    background: '#FFFFFF',
  });

  return (
    <div className="swan-contrast-pair-demo">
      <ContrastPair
        foreground={pair.foreground}
        background={pair.background}
        defaultForeground="#000000"
        defaultBackground="#FFFFFF"
        onChange={setPair}
      />
    </div>
  );
}
