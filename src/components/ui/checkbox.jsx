import React from "react";
import { cn } from "../../lib/utils";

export function Checkbox({ checked, onCheckedChange, className }) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={() => onCheckedChange?.(!checked)}
      className={cn(
        "flex h-5 w-5 items-center justify-center rounded border border-white/20",
        checked ? "bg-emerald-500 border-emerald-400" : "bg-black/20",
        className
      )}
    >
      {checked ? <span className="text-xs text-white">✓</span> : null}
    </button>
  );
}