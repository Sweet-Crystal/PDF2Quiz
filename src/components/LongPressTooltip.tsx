import { useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';

const LONG_PRESS_MS = 450;
const MOVE_CANCEL_PX = 12;

/**
 * 全局按键长按说明组件：
 * 在 App 内长按任意带有 data-tip / title / aria-label 的按钮超过 450ms，
 * 会弹出清晰的中文功能说明，并拦截此次松手触发的误点 click。
 */
export function LongPressTooltip() {
  const [tip, setTip] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    const clearHold = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      startPosRef.current = null;
    };

    const getTargetButton = (el: EventTarget | null): HTMLElement | null => {
      if (!(el instanceof Element)) return null;
      return el.closest('button, [role="button"], [data-tip]') as HTMLElement | null;
    };

    const resolveTipText = (btn: HTMLElement): string | null => {
      const explicit =
        btn.getAttribute('data-tip') ||
        btn.getAttribute('title') ||
        btn.getAttribute('aria-label');
      if (explicit && explicit.trim()) return explicit.trim();
      const text = (btn.innerText || '').replace(/\s+/g, ' ').trim();
      if (text && text.length <= 24) return `按钮：${text}`;
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const btn = getTargetButton(e.target);
      if (!btn) return;
      const text = resolveTipText(btn);
      if (!text) return;

      clearHold();
      startPosRef.current = { x: e.clientX, y: e.clientY };
      timerRef.current = window.setTimeout(() => {
        suppressClickRef.current = true;
        setTip(text);
        if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = window.setTimeout(() => setTip(null), 2600);
        if (navigator.vibrate) {
          try {
            navigator.vibrate(15);
          } catch {
            // ignore
          }
        }
      }, LONG_PRESS_MS);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!startPosRef.current) return;
      const dx = Math.abs(e.clientX - startPosRef.current.x);
      const dy = Math.abs(e.clientY - startPosRef.current.y);
      if (dx > MOVE_CANCEL_PX || dy > MOVE_CANCEL_PX) {
        clearHold();
      }
    };

    const onPointerUpOrCancel = () => {
      clearHold();
    };

    const onClickCapture = (e: MouseEvent) => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      const btn = getTargetButton(e.target);
      if (btn && resolveTipText(btn)) {
        e.preventDefault();
      }
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointermove', onPointerMove, true);
    document.addEventListener('pointerup', onPointerUpOrCancel, true);
    document.addEventListener('pointercancel', onPointerUpOrCancel, true);
    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('contextmenu', onContextMenu, true);

    return () => {
      clearHold();
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointermove', onPointerMove, true);
      document.removeEventListener('pointerup', onPointerUpOrCancel, true);
      document.removeEventListener('pointercancel', onPointerUpOrCancel, true);
      document.removeEventListener('click', onClickCapture, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
    };
  }, []);

  if (!tip) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex justify-center px-5">
      <div className="flex max-w-sm items-center gap-2 rounded-2xl bg-ink-900/95 px-4 py-2.5 text-center text-xs font-medium text-white shadow-xl backdrop-blur">
        <Info className="h-4 w-4 shrink-0 text-emerald-300" />
        <span>{tip}</span>
      </div>
    </div>
  );
}
