import React from "react";
import { cn } from "../../lib/utils";

export function Button({
  className,
  variant = "default",
  size = "default",
  type = "button",
  ...props
}) {
  const variants = {
    default: "bg-white text-slate-900 hover:bg-slate-200",
    secondary: "bg-white/10 text-white hover:bg-white/15",
    ghost: "bg-transparent text-white hover:bg-white/10",
    destructive: "bg-red-500 text-white hover:bg-red-400",
  };

  const sizes = {
    default: "h-10 px-4 py-2",
    sm: "h-9 px-3",
    lg: "h-11 px-6",
    icon: "h-10 w-10",
  };

  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl text-sm font-medium transition disabled:pointer-events-none disabled:opacity-50",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}