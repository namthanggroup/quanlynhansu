'use client';

import React, { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';

export interface SearchBarProps {
  value: string;
  onSearch: (nextValue: string) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  buttonLabel?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
}

export function SearchBar({
  value,
  onSearch,
  placeholder = 'Nhập từ khóa tìm kiếm...',
  className = '',
  inputClassName = '',
  buttonLabel = 'Tìm kiếm',
  size = 'md',
  disabled = false,
}: SearchBarProps) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const handleSubmit = () => {
    onSearch(draft.trim());
  };

  const handleClear = () => {
    setDraft('');
    if (value !== '') {
      onSearch('');
    }
  };

  const isSmall = size === 'sm';

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div className="relative flex-1 min-w-0">
        <Search
          className={`w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none`}
        />
        <input
          type="text"
          value={draft}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            }
          }}
          placeholder={placeholder}
          className={`w-full pl-9 ${
            draft || value ? 'pr-8' : 'pr-3'
          } ${
            isSmall ? 'py-2 text-xs' : 'py-2 text-sm'
          } border border-slate-300 rounded-lg bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8BC34A] focus:border-[#8BC34A] transition ${inputClassName}`}
        />
        {(draft || value) && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            title="Xóa từ khóa tìm kiếm"
            aria-label="Xóa từ khóa tìm kiếm"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={handleSubmit}
        className={`shrink-0 inline-flex items-center justify-center gap-1.5 ${
          isSmall ? 'px-3 py-2 text-xs' : 'px-3.5 py-2 text-sm'
        } rounded-lg bg-[#8BC34A] hover:bg-[#7CB342] active:bg-[#689F38] text-[#0F1F0E] font-semibold border border-[#7CB342] shadow-2xs transition whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        <Search className="w-3.5 h-3.5" />
        <span>{buttonLabel}</span>
      </button>
    </div>
  );
}
