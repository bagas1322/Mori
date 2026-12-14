"use client";

import React from "react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

interface BrutalButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  fullWidth?: boolean;
  size?: "sm" | "md" | "lg";
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--accent)] text-[var(--on-accent)] hover:brightness-95",
  secondary:
    "bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-muted)]",
  ghost:
    "bg-transparent text-[var(--text)] border-transparent shadow-none hover:bg-[var(--surface-muted)] hover:border-[var(--border)]",
  danger:
    "bg-[var(--danger)] text-[var(--on-danger)] hover:brightness-95",
};

const SIZE_CLASSES = {
  sm: "px-3 py-1.5 text-sm min-h-[44px]",
  md: "px-4 py-2.5 text-sm sm:text-base min-h-[44px]",
  lg: "px-5 py-3 text-base min-h-[48px]",
};

export function BrutalButton({
  children,
  variant = "primary",
  fullWidth = false,
  size = "md",
  className = "",
  type = "button",
  ...props
}: BrutalButtonProps) {
  return (
    <button
      type={type}
      className={[
        "brutal-btn inline-flex items-center justify-center gap-2 font-semibold cursor-pointer select-none",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth ? "w-full" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </button>
  );
}
