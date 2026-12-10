import React, { useEffect, useRef, useState } from 'react';

interface FitPreviewBoxProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Automatically scales wide A4/poster sheets down visually so all columns remain visible
 * inside narrower desktop panes or mobile screens, while keeping the inner DOM node at its
 * true unscaled width (with single-line `nowrap` cells) for PDF/JPG/Print capture.
 */
const FitPreviewBox: React.FC<FitPreviewBoxProps> = ({ children, className = '' }) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [scaledHeight, setScaledHeight] = useState<number | undefined>(undefined);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const recalc = () => {
      const availWidth = outer.clientWidth;
      const contentWidth = inner.scrollWidth;
      const contentHeight = inner.scrollHeight;
      if (availWidth > 0 && contentWidth > availWidth) {
        const nextScale = availWidth / contentWidth;
        setScale(nextScale);
        setScaledHeight(Math.ceil(contentHeight * nextScale) + 2);
      } else {
        setScale(1);
        setScaledHeight(undefined);
      }
    };

    recalc();
    const ro = new ResizeObserver(() => recalc());
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [children]);

  return (
    <div
      ref={outerRef}
      className={`w-full overflow-hidden ${className}`}
      style={{ height: scaledHeight ? `${scaledHeight}px` : undefined }}
    >
      <div
        ref={innerRef}
        style={{
          width: 'max-content',
          minWidth: '100%',
          transform: scale < 1 ? `scale(${scale})` : undefined,
          transformOrigin: 'top left'
        }}
      >
        {children}
      </div>
    </div>
  );
};

export default FitPreviewBox;
