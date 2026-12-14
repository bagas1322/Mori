"use client";

import React from "react";

interface BrutalCardProps extends React.HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  muted?: boolean;
  padding?: "none" | "sm" | "md" | "lg";
}

const PADDING_MAP = {
  none: "",
  sm: "p-3 sm:p-4",
  md: "p-4 sm:p-5",
  lg: "p-5 sm:p-6",
};

export function BrutalCard({
  children,
  interactive = false,
  muted = false,
  padding = "md",
  className = "",
  ...props
}: BrutalCardProps) {
  return (
    <div
      className={[
        "brutal-card",
        muted ? "bg-[var(--surface-muted)]" : "bg-[var(--surface)]",
        interactive ? "brutal-interactive cursor-pointer" : "",
        PADDING_MAP[padding],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </div>
  );
}
