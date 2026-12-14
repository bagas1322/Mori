"use client";

import React from "react";

interface BrutalInputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  rightElement?: React.ReactNode;
}

export function BrutalInput({
  label,
  error,
  helperText,
  rightElement,
  className = "",
  id,
  ...props
}: BrutalInputProps) {
  const generatedId = React.useId();
  const inputId = id ?? generatedId;

  return (
    <div className="flex flex-col gap-1.5 w-full min-w-0">
      {label ? (
        <label
          htmlFor={inputId}
          className="text-sm font-semibold text-[var(--text)]"
        >
          {label}
        </label>
      ) : null}
      <div className="relative flex items-center w-full min-w-0">
        <input
          id={inputId}
          className={[
            "w-full min-w-0 min-h-[44px] px-3.5 py-2.5 rounded-[10px] border-2 bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--text-muted)] text-base",
            error ? "border-[var(--danger)]" : "border-[var(--border)]",
            "shadow-[2px_2px_0px_var(--shadow)] transition-shadow focus:shadow-[3px_3px_0px_var(--shadow)]",
            rightElement ? "pr-12" : "",
            className,
          ]
            .filter(Boolean)
            .join(" ")}
          aria-invalid={Boolean(error)}
          aria-describedby={
            error
              ? `${inputId}-error`
              : helperText
                ? `${inputId}-helper`
                : undefined
          }
          {...props}
        />
        {rightElement ? (
          <div className="absolute right-2 flex items-center">{rightElement}</div>
        ) : null}
      </div>
      {error ? (
        <p
          id={`${inputId}-error`}
          role="alert"
          className="text-xs font-medium text-[var(--danger)]"
        >
          {error}
        </p>
      ) : helperText ? (
        <p
          id={`${inputId}-helper`}
          className="text-xs text-[var(--text-muted)]"
        >
          {helperText}
        </p>
      ) : null}
    </div>
  );
}
