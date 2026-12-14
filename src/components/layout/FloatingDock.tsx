"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import {
  Home,
  Clock,
  Images,
  User,
  SlidersHorizontal,
} from "lucide-react";
import { useTranslations } from "next-intl";

const NAV_ITEMS = [
  { id: "home", route: "/", icon: Home },
  { id: "history", route: "/history", icon: Clock },
  { id: "gallery", route: "/gallery", icon: Images },
  { id: "profile", route: "/profile", icon: User },
  { id: "settings", route: "/settings", icon: SlidersHorizontal },
] as const;

export function FloatingDock() {
  const pathname = usePathname();
  const t = useTranslations("nav");

  const isRouteActive = (route: string) => {
    if (route === "/") return pathname === "/";
    return pathname === route || pathname.startsWith(`${route}/`);
  };

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-3 left-1/2 -translate-x-1/2 z-50 w-[calc(100vw-20px)] max-w-[430px] md:w-fit md:max-w-none md:top-4 md:bottom-auto"
      style={{
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      <div className="brutal-card grid grid-cols-5 gap-0.5 p-1.5 rounded-2xl md:rounded-full md:flex md:items-center md:gap-1.5 md:px-3 md:py-2">
        {NAV_ITEMS.map((item) => {
          const active = isRouteActive(item.route);
          const Icon = item.icon;
          const label = t(item.id);

          return (
            <Link
              key={item.id}
              href={item.route}
              aria-current={active ? "page" : undefined}
              className={[
                "relative flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 py-2 px-0.5 md:px-3.5 md:py-2 min-h-[50px] md:min-h-[42px] rounded-xl md:rounded-full whitespace-nowrap transition-colors select-none",
                active
                  ? "text-[var(--on-accent)]"
                  : "text-[var(--text)] hover:bg-[var(--surface-muted)]",
              ].join(" ")}
            >
              {active ? (
                <motion.span
                  layoutId="floating-nav-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-xl md:rounded-full bg-[var(--accent)] border-2 border-[var(--border)] -z-10"
                />
              ) : null}
              <Icon
                className="w-[17px] h-[17px] md:w-4 md:h-4 shrink-0"
                aria-hidden="true"
              />
              <span className="text-[10px] md:text-sm font-semibold leading-none tracking-tight whitespace-nowrap">
                {label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
