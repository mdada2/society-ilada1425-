import React, { useEffect, useState } from 'react';

interface StickyPageHeaderProps {
  children: React.ReactNode;
  className?: string;
  /** Classes applied when page is NOT scrolled (`scrollY <= threshold`). */
  defaultClassName?: string;
  /** Classes applied when page IS scrolled (`scrollY > threshold`). */
  scrolledClassName?: string;
  /** Scroll offset in pixels to trigger the frosted blur effect. Defaults to 10. */
  threshold?: number;
  /** Whether the header remains sticky on mobile viewports (< md). Defaults to true. */
  stickyOnMobile?: boolean;
}

/**
 * Reusable sticky header bar that automatically activates a frosted-glass blur
 * (`backdrop-blur-lg` + subtle border & shadow) when the user scrolls down.
 * Positioned below the fixed mobile top bar (`top-16`) on small screens and at `top-0` on desktop.
 */
const StickyPageHeader: React.FC<StickyPageHeaderProps> = ({
  children,
  className = '',
  defaultClassName = 'bg-transparent border-b border-transparent',
  scrolledClassName = 'bg-slate-50/75 dark:bg-slate-900/75 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-700/80 shadow-md',
  threshold = 10,
  stickyOnMobile = true
}) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > threshold);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [threshold]);

  useEffect(() => {
    if (stickyOnMobile || typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const handleChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, [stickyOnMobile]);

  const shouldApplyScrolled = isScrolled && (stickyOnMobile || isDesktop);
  const stickyPositionClass = stickyOnMobile ? 'sticky top-16 md:top-0' : 'relative md:sticky md:top-0';

  return (
    <div
      className={`${stickyPositionClass} z-30 transition-all duration-200 no-print ${
        shouldApplyScrolled ? scrolledClassName : defaultClassName
      } ${className}`}
    >
      {children}
    </div>
  );
};

export default StickyPageHeader;
