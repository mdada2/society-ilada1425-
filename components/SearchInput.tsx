import React, { useRef } from 'react';
import { Search, X } from 'lucide-react';

export interface SearchInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: string;
  onChangeValue: (value: string) => void;
  onClear?: () => void;
  containerClassName?: string;
  inputClassName?: string;
  leftIconSize?: number;
  leftIconClassName?: string;
  hideLeftIcon?: boolean;
  clearIconSize?: number;
  rightSlot?: React.ReactNode;
  clearRightOffsetClass?: string;
}

/**
 * Reusable search input that renders a left search icon and automatically reveals
 * an inline clear (`X`) button as soon as `value` is non-empty.
 */
const SearchInput: React.FC<SearchInputProps> = ({
  value,
  onChangeValue,
  onClear,
  containerClassName = '',
  inputClassName = 'w-full pl-8 pr-8 py-1.5 text-xs border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500',
  leftIconSize = 14,
  leftIconClassName = 'absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none',
  hideLeftIcon = false,
  clearIconSize = 14,
  rightSlot,
  clearRightOffsetClass,
  disabled,
  ...rest
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleClear = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (onClear) {
      onClear();
    } else {
      onChangeValue('');
    }
    inputRef.current?.focus();
  };

  const rightPosClass = clearRightOffsetClass || (rightSlot ? 'right-8' : 'right-2');
  const resolvedInputClassName = [
    !/\bw-/.test(inputClassName) ? 'w-full' : '',
    !hideLeftIcon && !/\bpl-/.test(inputClassName) ? 'pl-9' : '',
    !/\bpr-/.test(inputClassName) ? 'pr-8' : '',
    inputClassName
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={`relative ${containerClassName}`}>
      {!hideLeftIcon && <Search size={leftIconSize} className={leftIconClassName} />}
      <input
        ref={inputRef}
        type="text"
        value={value}
        disabled={disabled}
        onChange={(e) => onChangeValue(e.target.value)}
        className={resolvedInputClassName}
        {...rest}
      />
      {value.length > 0 && !disabled && (
        <button
          type="button"
          onClick={handleClear}
          aria-label="शोध साफ करा (Clear search)"
          title="साफ करा (Clear)"
          className={`absolute ${rightPosClass} top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/80 dark:hover:text-white dark:hover:bg-slate-700 transition`}
        >
          <X size={clearIconSize} />
        </button>
      )}
      {rightSlot}
    </div>
  );
};

export default SearchInput;
