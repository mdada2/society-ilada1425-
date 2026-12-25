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
  threshold = 10
}) => {
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > threshold);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [threshold]);

  return (
    <div
      className={`sticky top-16 md:top-0 z-30 transition-all duration-200 no-print ${
        isScrolled ? scrolledClassName : defaultClassName
      } ${className}`}
    >
      {children}
    </div>
  );
};

export default StickyPageHeader;
