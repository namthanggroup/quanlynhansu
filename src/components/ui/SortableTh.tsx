'use client';

import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { SortState } from '@/lib/table-sort';

export interface SortableThProps {
  label: string;
  sortKey: string;
  sort: SortState | null;
  onSort: (key: string) => void;
  className?: string;
  align?: 'left' | 'center' | 'right';
}

export function SortableTh({
  label,
  sortKey,
  sort,
  onSort,
  className = 'px-4 py-3',
  align = 'left',
}: SortableThProps) {
  const isActive = sort?.key === sortKey;
  const dir = isActive ? sort?.dir : null;

  const justifyClass =
    align === 'right'
      ? 'justify-end'
      : align === 'center'
      ? 'justify-center'
      : 'justify-start';

  const tooltip = !isActive
    ? `Sắp xếp "${label}" tăng dần (A → Z)`
    : dir === 'asc'
    ? `Đang sắp xếp A → Z. Bấm để đổi sang Z → A`
    : `Đang sắp xếp Z → A. Bấm để đổi sang A → Z`;

  return (
    <th className={`${className} whitespace-nowrap select-none`}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={tooltip}
        className={`group inline-flex items-center gap-1.5 w-full ${justifyClass} whitespace-nowrap uppercase tracking-wider font-inherit text-inherit hover:text-[#2E7D32] transition-colors cursor-pointer`}
      >
        <span className={isActive ? 'text-[#2E7D32]' : undefined}>{label}</span>
        {isActive && dir === 'asc' ? (
          <ArrowUp className="w-3.5 h-3.5 shrink-0 text-[#2E7D32]" />
        ) : isActive && dir === 'desc' ? (
          <ArrowDown className="w-3.5 h-3.5 shrink-0 text-[#2E7D32]" />
        ) : (
          <ArrowUpDown className="w-3.5 h-3.5 shrink-0 text-slate-400 opacity-65 group-hover:opacity-100 group-hover:text-[#2E7D32] transition-opacity" />
        )}
      </button>
    </th>
  );
}
