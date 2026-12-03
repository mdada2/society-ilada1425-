import { RefObject, useEffect, useRef } from 'react';
import { useNavigationType } from 'react-router-dom';

interface SavedScrollState {
  windowY: number;
  containerTop: number;
  containerLeft: number;
}

export const useScrollRestoration = (
  storageKey: string,
  containerRef?: RefObject<HTMLElement | null>,
  rebindKey?: string | number
) => {
  const navigationType = useNavigationType();
  const hasRestoredRef = useRef(false);
  const latestRef = useRef<SavedScrollState>({ windowY: 0, containerTop: 0, containerLeft: 0 });

  useEffect(() => {
    const el = containerRef?.current || null;

    if (navigationType === 'POP' && !hasRestoredRef.current) {
      hasRestoredRef.current = true;
      try {
        const raw = sessionStorage.getItem(storageKey);
        if (raw) {
          const parsed: Partial<SavedScrollState> = JSON.parse(raw);
          const applyScroll = () => {
            if (typeof parsed.windowY === 'number' && parsed.windowY > 0) {
              window.scrollTo({ top: parsed.windowY, behavior: 'auto' });
            }
            const targetEl = containerRef?.current;
            if (targetEl) {
              if (typeof parsed.containerTop === 'number' && parsed.containerTop > 0) {
                targetEl.scrollTop = parsed.containerTop;
              }
              if (typeof parsed.containerLeft === 'number' && parsed.containerLeft > 0) {
                targetEl.scrollLeft = parsed.containerLeft;
              }
            }
          };
          requestAnimationFrame(() => requestAnimationFrame(applyScroll));
        }
      } catch {
        // Ignore malformed sessionStorage state
      }
    }

    let timer: number | undefined;
    const snapshot = () => {
      const targetEl = containerRef?.current;
      latestRef.current = {
        windowY: window.scrollY || 0,
        containerTop: targetEl ? targetEl.scrollTop : 0,
        containerLeft: targetEl ? targetEl.scrollLeft : 0
      };
    };

    const persistNow = () => {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(latestRef.current));
      } catch {
        // Ignore storage quota errors
      }
    };

    const handleScroll = () => {
      snapshot();
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(persistNow, 80);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    if (el) el.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      persistNow();
      window.removeEventListener('scroll', handleScroll);
      if (el) el.removeEventListener('scroll', handleScroll);
    };
  }, [storageKey, navigationType, rebindKey]);
};
