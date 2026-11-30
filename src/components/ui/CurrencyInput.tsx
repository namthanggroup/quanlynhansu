"use client";

import React, { useState, useEffect, useLayoutEffect, useRef } from "react";

export interface CurrencyInputProps {
  value: number | string | null | undefined;
  onChange: (numericValue: number) => void;
  placeholder?: string;
  disabled?: boolean;
  allowNegative?: boolean;
  suffix?: string;
  size?: "sm" | "md";
  align?: "right" | "left";
  className?: string;
  id?: string;
}

export interface MoneyInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> {
  value: string | number | null | undefined;
  onValueChange: (rawDigits: string, numericValue: number) => void;
}

function countDigits(str: string): number {
  let count = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    if (ch >= 48 && ch <= 57) count++;
  }
  return count;
}

function findCursorPosAfterDigits(formatted: string, targetDigits: number): number {
  if (targetDigits <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    const ch = formatted.charCodeAt(i);
    if (ch >= 48 && ch <= 57) {
      seen++;
      if (seen === targetDigits) {
        return i + 1;
      }
    }
  }
  return formatted.length;
}

export function formatDigitsWithDots(val: number | string | null | undefined): string {
  if (val === null || val === undefined || val === "") return "";
  const digits = String(val).replace(/\D/g, "").slice(0, 15);
  if (!digits) return "";
  const normalized = digits.replace(/^0+(?=\d)/, "");
  return normalized.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function formatThousandDots(val: number | string | null | undefined, allowNegative = false): string {
  if (val === null || val === undefined || val === "") return "";
  const rawStr = String(val).trim();
  const isNeg = allowNegative && rawStr.startsWith("-");
  const formatted = formatDigitsWithDots(rawStr);
  if (!formatted) return isNeg ? "-" : "";
  return isNeg ? `-${formatted}` : formatted;
}

export function parseThousandDots(displayStr: string, allowNegative = false): number {
  if (!displayStr) return 0;
  const isNeg = allowNegative && displayStr.trim().startsWith("-");
  const digits = displayStr.replace(/\D/g, "");
  if (!digits) return 0;
  const num = Number(digits);
  return isNeg ? -num : num;
}

export function MoneyInput({
  value,
  onValueChange,
  className = "",
  disabled,
  readOnly,
  onKeyDown,
  ...rest
}: MoneyInputProps) {
  const [displayValue, setDisplayValue] = useState<string>(() => formatDigitsWithDots(value));
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cursorRef = useRef<number | null>(null);

  useEffect(() => {
    const formatted = formatDigitsWithDots(value);
    setDisplayValue((prev) => (prev === formatted ? prev : formatted));
  }, [value]);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (cursorRef.current !== null && el && document.activeElement === el) {
      const pos = Math.max(0, Math.min(displayValue.length, cursorRef.current));
      try {
        el.setSelectionRange(pos, pos);
      } catch {}
      cursorRef.current = null;
    }
  }, [displayValue]);

  const applyRawChange = (rawStr: string, digitsBeforeCursor: number) => {
    const digits = rawStr.replace(/\D/g, "").slice(0, 15);
    if (!digits) {
      cursorRef.current = 0;
      setDisplayValue("");
      onValueChange("", 0);
      return;
    }
    const normalized = digits.replace(/^0+(?=\d)/, "");
    const leadingZerosRemoved = digits.length - normalized.length;
    const adjustedDigitsBefore = Math.max(
      0,
      Math.min(normalized.length, digitsBeforeCursor - leadingZerosRemoved)
    );
    const formatted = normalized.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    cursorRef.current = findCursorPosAfterDigits(formatted, adjustedDigitsBefore);
    setDisplayValue(formatted);
    onValueChange(normalized, Number(normalized) || 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!disabled && !readOnly && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const el = e.currentTarget;
      const selStart = el.selectionStart ?? 0;
      const selEnd = el.selectionEnd ?? 0;
      if (selStart === selEnd) {
        if (e.key === "Backspace" && selStart >= 2 && displayValue[selStart - 1] === ".") {
          e.preventDefault();
          const nextRaw = displayValue.slice(0, selStart - 2) + displayValue.slice(selStart);
          const digitsBefore = countDigits(displayValue.slice(0, selStart - 2));
          applyRawChange(nextRaw, digitsBefore);
          return;
        }
        if (e.key === "Delete" && selStart < displayValue.length && displayValue[selStart] === ".") {
          e.preventDefault();
          const nextRaw = displayValue.slice(0, selStart) + displayValue.slice(selStart + 2);
          const digitsBefore = countDigits(displayValue.slice(0, selStart));
          applyRawChange(nextRaw, digitsBefore);
          return;
        }
      }
    }
    if (onKeyDown) onKeyDown(e);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const sel = e.target.selectionStart ?? raw.length;
    const prevDigits = displayValue.replace(/\D/g, "");
    const rawDigits = raw.replace(/\D/g, "");

    // Nếu người dùng bấm xóa trên bàn phím ảo đúng vào dấu chấm phân cách hàng nghìn
    if (rawDigits && rawDigits === prevDigits && raw.length === displayValue.length - 1) {
      const digitsBefore = countDigits(raw.slice(0, sel));
      const removeIdx = Math.max(0, digitsBefore - 1);
      const reducedDigits = rawDigits.slice(0, removeIdx) + rawDigits.slice(removeIdx + 1);
      applyRawChange(reducedDigits, removeIdx);
      return;
    }

    const digitsBefore = countDigits(raw.slice(0, sel));
    applyRawChange(raw, digitsBefore);
  };

  return (
    <input
      {...rest}
      ref={inputRef}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      spellCheck={false}
      disabled={disabled}
      readOnly={readOnly}
      value={displayValue}
      onKeyDown={handleKeyDown}
      onChange={handleChange}
      className={`${className} tabular-nums`}
    />
  );
}

export function CurrencyInput({
  value,
  onChange,
  placeholder = "0",
  disabled = false,
  allowNegative = false,
  suffix = "đ",
  size = "md",
  align = "right",
  className = "",
  id,
}: CurrencyInputProps) {
  const heightClass = size === "sm" ? "h-8 text-xs" : "h-9 text-sm";
  const alignClass = align === "right" ? "text-right" : "text-left";

  return (
    <div className={`relative flex items-center w-full ${className}`}>
      <MoneyInput
        id={id}
        disabled={disabled}
        value={value === 0 ? "0" : value}
        placeholder={placeholder}
        onValueChange={(_raw, num) => onChange(allowNegative ? num : Math.abs(num))}
        className={`w-full ${heightClass} ${
          suffix ? "pr-7 pl-3" : "px-3"
        } ${alignClass} font-mono font-semibold rounded-md border transition-all ${
          disabled
            ? "bg-[#F1F5F9] text-[#94A3B8] border-[#E2E8F0] cursor-not-allowed"
            : "bg-white text-[#0F172A] border-[#CBD5E1] focus:outline-none focus:border-[#8BC34A] focus:ring-2 focus:ring-[#8BC34A]/30"
        }`}
      />
      {suffix && (
        <span className="absolute right-2.5 text-xs font-mono text-[#64748B] pointer-events-none select-none">
          {suffix}
        </span>
      )}
    </div>
  );
}

export default CurrencyInput;
