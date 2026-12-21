'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';

export interface DateInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  value?: string | null;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export function isoToVNDisplay(val?: string | null): string {
  if (!val) return '';
  const s = String(val).trim();
  if (!s) return '';

  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }

  const dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const p1 = parseInt(dmyMatch[1], 10);
    const p2 = parseInt(dmyMatch[2], 10);
    const yyyy = dmyMatch[3];
    return `${String(p1).padStart(2, '0')}/${String(p2).padStart(2, '0')}/${yyyy}`;
  }

  return s;
}

export function vnDisplayToIso(text: string): string | null {
  const s = String(text || '').trim();
  if (!s) return '';

  const dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10);
    const year = parseInt(dmyMatch[3], 10);
    if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const dt = new Date(year, month - 1, day);
    if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
      return null;
    }
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    return s;
  }

  return null;
}

export function DateInput({
  value,
  onChange,
  className = '',
  disabled,
  readOnly,
  required,
  min,
  max,
  placeholder = 'dd/mm/yyyy',
  onBlur,
  onFocus,
  ...rest
}: DateInputProps) {
  const [displayValue, setDisplayValue] = useState<string>(() => isoToVNDisplay(value));
  const hiddenPickerRef = useRef<HTMLInputElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const cursorRef = useRef<number | null>(null);
  const isFocusedRef = useRef<boolean>(false);

  useEffect(() => {
    const formatted = isoToVNDisplay(value);
    if (isFocusedRef.current) {
      const currentIso = vnDisplayToIso(displayValue);
      if (currentIso && currentIso === (value || '')) {
        return;
      }
    }
    setDisplayValue(formatted);
  }, [value]);

  useLayoutEffect(() => {
    const el = textInputRef.current;
    if (cursorRef.current !== null && el && document.activeElement === el) {
      const pos = Math.max(0, Math.min(displayValue.length, cursorRef.current));
      try {
        el.setSelectionRange(pos, pos);
      } catch {}
      cursorRef.current = null;
    }
  }, [displayValue]);

  const emitChange = (nextIso: string) => {
    if (!onChange) return;
    const syntheticEvent = {
      target: { value: nextIso, name: rest.name || '' },
      currentTarget: { value: nextIso, name: rest.name || '' },
    } as unknown as React.ChangeEvent<HTMLInputElement>;
    onChange(syntheticEvent);
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const sel = e.target.selectionStart ?? raw.length;
    const prev = displayValue;

    if (!raw.trim()) {
      cursorRef.current = 0;
      setDisplayValue('');
      emitChange('');
      return;
    }

    // Hỗ trợ dán trực tiếp YYYY-MM-DD
    const pastedIso = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (pastedIso) {
      const vn = `${pastedIso[3]}/${pastedIso[2]}/${pastedIso[1]}`;
      cursorRef.current = vn.length;
      setDisplayValue(vn);
      emitChange(raw.trim());
      return;
    }

    // Nếu người dùng gõ dấu / sau 1 chữ số ngày hoặc tháng (VD: "5/" -> "05/", "05/6/" -> "05/06/")
    if (raw.length > prev.length && raw.endsWith('/')) {
      const singleDayMatch = raw.match(/^(\d)\/$/);
      if (singleDayMatch) {
        const next = `0${singleDayMatch[1]}/`;
        cursorRef.current = next.length;
        setDisplayValue(next);
        return;
      }
      const singleMonthMatch = raw.match(/^(\d{2})\/(\d)\/$/);
      if (singleMonthMatch) {
        const next = `${singleMonthMatch[1]}/0${singleMonthMatch[2]}/`;
        cursorRef.current = next.length;
        setDisplayValue(next);
        return;
      }
    }

    // Nếu đang xóa (Backspace/Delete), giữ nguyên chuỗi đang xóa và vị trí con trỏ
    if (raw.length < prev.length) {
      const cleaned = raw.replace(/[^\d\/]/g, '').slice(0, 10);
      cursorRef.current = sel;
      setDisplayValue(cleaned);
      if (/^\d{2}\/\d{2}\/\d{4}$/.test(cleaned)) {
        const parsed = vnDisplayToIso(cleaned);
        if (parsed) emitChange(parsed);
      }
      return;
    }

    // Nếu chuỗi đã có dấu "/" và người dùng đang sửa từng phần (ngày / tháng / năm) mà không vượt quá độ dài từng phần
    if (raw.includes('/')) {
      const parts = raw.split('/').slice(0, 3);
      const cleanParts = parts.map((p) => p.replace(/\D/g, ''));
      const fitsSegments =
        cleanParts.length >= 2 &&
        cleanParts[0].length <= 2 &&
        cleanParts[1].length <= 2 &&
        (cleanParts[2] === undefined || cleanParts[2].length <= 4);

      if (fitsSegments) {
        let nextDisplay = cleanParts.join('/');
        // Tự động thêm dấu "/" khi vừa gõ đủ 2 số ngày hoặc 2 số tháng ở cuối chuỗi
        if (cleanParts.length === 1 && cleanParts[0].length === 2 && sel === nextDisplay.length) {
          nextDisplay = `${cleanParts[0]}/`;
          cursorRef.current = nextDisplay.length;
        } else if (
          cleanParts.length === 2 &&
          cleanParts[0].length === 2 &&
          cleanParts[1].length === 2 &&
          sel === nextDisplay.length
        ) {
          nextDisplay = `${cleanParts[0]}/${cleanParts[1]}/`;
          cursorRef.current = nextDisplay.length;
        } else {
          cursorRef.current = sel;
        }

        setDisplayValue(nextDisplay);
        if (/^\d{2}\/\d{2}\/\d{4}$/.test(nextDisplay)) {
          const iso = vnDisplayToIso(nextDisplay);
          if (iso) {
            emitChange(iso);
          }
        }
        return;
      }
    }

    // Tự động chèn dấu "/" theo chuẩn dd/MM/yyyy khi gõ liền các chữ số
    const digits = raw.replace(/\D/g, '').slice(0, 8);
    const digitsBefore = raw.slice(0, sel).replace(/\D/g, '').length;
    let nextDisplay = '';
    if (digits.length <= 2) {
      nextDisplay = digits;
    } else if (digits.length <= 4) {
      nextDisplay = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    } else {
      nextDisplay = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
    }

    // Tính vị trí con trỏ tương ứng với số chữ số đã gõ
    let nextCursor = digitsBefore;
    if (digitsBefore > 2 && nextDisplay.length > 2) nextCursor += 1;
    if (digitsBefore > 4 && nextDisplay.length > 5) nextCursor += 1;
    cursorRef.current = Math.min(nextDisplay.length, nextCursor);

    setDisplayValue(nextDisplay);

    if (/^\d{2}\/\d{2}\/\d{4}$/.test(nextDisplay)) {
      const iso = vnDisplayToIso(nextDisplay);
      if (iso) {
        emitChange(iso);
      }
    }
  };

  const handleTextFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    isFocusedRef.current = true;
    if (onFocus) onFocus(e);
  };

  const handleTextBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    isFocusedRef.current = false;
    const trimmed = displayValue.trim();
    if (!trimmed) {
      emitChange('');
    } else {
      const iso = vnDisplayToIso(trimmed);
      if (iso) {
        setDisplayValue(isoToVNDisplay(iso));
        if (iso !== (value || '')) {
          emitChange(iso);
        }
      } else {
        setDisplayValue(isoToVNDisplay(value));
      }
    }
    if (onBlur) onBlur(e);
  };

  const handlePickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const iso = e.target.value;
    setDisplayValue(isoToVNDisplay(iso));
    emitChange(iso);
  };

  const openNativePicker = () => {
    if (disabled || readOnly) return;
    const picker = hiddenPickerRef.current;
    if (!picker) return;
    try {
      if (typeof (picker as any).showPicker === 'function') {
        (picker as any).showPicker();
      } else {
        picker.focus();
        picker.click();
      }
    } catch {
      picker.focus();
      picker.click();
    }
  };

  const currentIsoValue = (() => {
    const fromDisplay = vnDisplayToIso(displayValue);
    if (fromDisplay && /^\d{4}-\d{2}-\d{2}$/.test(fromDisplay)) return fromDisplay;
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(String(value))) return String(value);
    return '';
  })();

  const isFullWidth =
    className.includes('w-full') ||
    className.includes('flex-1') ||
    className.includes('nt-input');

  return (
    <div className={`relative inline-flex items-center min-w-0 ${isFullWidth ? 'w-full' : ''}`}>
      <input
        {...rest}
        ref={textInputRef}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        required={required}
        disabled={disabled}
        readOnly={readOnly}
        placeholder={placeholder}
        value={displayValue}
        onChange={handleTextChange}
        onFocus={handleTextFocus}
        onBlur={handleTextBlur}
        maxLength={10}
        className={`${className} min-w-0 ${!readOnly && !disabled ? 'pr-8' : ''} font-mono tabular-nums`}
      />
      {!readOnly && !disabled && (
        <>
          <button
            type="button"
            tabIndex={-1}
            onClick={openNativePicker}
            title="Chọn ngày từ lịch (dd/MM/yyyy)"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#2E7D32] transition-colors cursor-pointer p-0.5"
          >
            <Calendar className="w-4 h-4" />
          </button>
          <input
            ref={hiddenPickerRef}
            type="date"
            tabIndex={-1}
            aria-hidden="true"
            value={currentIsoValue}
            min={min as string | undefined}
            max={max as string | undefined}
            onChange={handlePickerChange}
            className="sr-only pointer-events-none absolute right-0 bottom-0 w-0 h-0 opacity-0"
          />
        </>
      )}
    </div>
  );
}

export default DateInput;
