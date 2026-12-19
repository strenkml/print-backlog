"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";

/**
 * Integer input that lets you clear the field while typing: it only reports valid values,
 * and snaps back to the last valid value on blur.
 */
export function NumberCell({
  value,
  onCommit,
  min,
  max,
  label,
  className,
  inputProps,
}: {
  value: number;
  onCommit: (n: number) => void;
  min: number;
  max: number;
  label: string;
  className?: string;
  /** Extra attributes for the input (data-* hooks, key handlers). */
  inputProps?: React.ComponentProps<"input">;
}) {
  const [text, setText] = useState(String(value));
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (Number(text) !== value) setText(String(value));
  }
  return (
    <Input
      {...inputProps}
      type="number"
      inputMode="numeric"
      aria-label={label}
      className={className}
      min={min}
      max={max}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value.trim() !== "" && Number.isInteger(n) && n >= min && n <= max) onCommit(n);
      }}
      onBlur={() => setText(String(value))}
    />
  );
}
