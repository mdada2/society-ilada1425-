import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

interface VillagePickerInputProps {
  value: string;
  onChange: (val: string) => void;
  villages: string[];
  placeholder?: string;
  inputClassName?: string;
  showQuickChips?: boolean;
  disabled?: boolean;
}

const VillagePickerInput: React.FC<VillagePickerInputProps> = ({
  value,
  onChange,
  villages,
  placeholder = 'गावाचे नाव निवडा किंवा टाईप करा',
  inputClassName = 'w-full p-2 pr-8 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white',
  showQuickChips = false,
  disabled = false
}) => {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (ev: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const trimmedVal = value.trim();

  return (
    <div ref={wrapperRef} className="relative">
      <div className="relative flex items-center">
        <input
          type="text"
          list={disabled ? undefined : listId}
          value={value}
          onChange={e => !disabled && onChange(e.target.value)}
          placeholder={placeholder}
          readOnly={disabled}
          disabled={disabled}
          className={inputClassName}
        />
        {!disabled && villages.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen(prev => !prev)}
            title="गावांची यादी उघडा"
            className="absolute right-1 top-1/2 -translate-y-1/2 p-1 rounded text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700 transition"
          >
            <ChevronDown size={15} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>

      <datalist id={listId}>
        {villages.map(v => (
          <option key={v} value={v} />
        ))}
      </datalist>

      {!disabled && open && villages.length > 0 && (
        <div className="absolute left-0 top-full mt-1 z-50 w-full min-w-[170px] max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 shadow-xl py-1">
          <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase border-b dark:border-slate-700">
            गावांची यादी ({villages.length})
          </div>
          {villages.map(v => {
            const isSelected = trimmedVal === v;
            return (
              <button
                key={v}
                type="button"
                onClick={() => {
                  onChange(v);
                  setOpen(false);
                }}
                className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-blue-50 dark:hover:bg-blue-900/30 transition ${
                  isSelected
                    ? 'font-bold text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/30'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                <span>{v}</span>
                {isSelected && <Check size={13} />}
              </button>
            );
          })}
        </div>
      )}

      {!disabled && showQuickChips && villages.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-1.5">
          {villages.slice(0, 6).map(v => {
            const isSelected = trimmedVal === v;
            return (
              <button
                key={v}
                type="button"
                onClick={() => onChange(v)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition ${
                  isSelected
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                }`}
              >
                {v}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default VillagePickerInput;
