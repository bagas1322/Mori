"use client";

import React, { useEffect, useRef, useState } from "react";
import { UAParser } from "ua-parser-js";
import {
  Laptop,
  Globe,
  Wifi,
  WifiOff,
  Check,
  Pencil,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { ensureLocalProfile, updateLocalProfile } from "@/lib/db";

interface NetworkInfoLike {
  effectiveType?: string;
  rtt?: number;
}

interface TelemetryState {
  device: string;
  browser: string;
  networkLabel: string;
  isOnline: boolean;
}

export function HomeTelemetryHero() {
  const t = useTranslations("home");

  const [telemetry, setTelemetry] = useState<TelemetryState>({
    device: "Detecting...",
    browser: "Detecting...",
    networkLabel: "Checking...",
    isOnline: true,
  });

  const [username, setUsername] = useState("mori.local");
  const [draftUsername, setDraftUsername] = useState("mori.local");
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    ensureLocalProfile()
      .then((profile) => {
        setUsername(profile.username);
        setDraftUsername(profile.username);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const parser = new UAParser(navigator.userAgent);
    const os = parser.getOS();
    const device = parser.getDevice();
    const browser = parser.getBrowser();

    const deviceParts = [
      device.vendor,
      device.model,
      os.name ? `${os.name}${os.version ? ` ${os.version}` : ""}` : "",
    ].filter(Boolean);

    const deviceLabel =
      deviceParts.length > 0 ? deviceParts.join(" · ") : "Desktop Workstation";
    const browserLabel = browser.name
      ? `${browser.name}${browser.version ? ` ${browser.version.split(".")[0]}` : ""}`
      : "Web Browser";

    const updateNetwork = async () => {
      const online = navigator.onLine;
      const nav = navigator as Navigator & {
        connection?: NetworkInfoLike;
        mozConnection?: NetworkInfoLike;
        webkitConnection?: NetworkInfoLike;
      };
      const conn =
        nav.connection ?? nav.mozConnection ?? nav.webkitConnection;

      if (!online) {
        setTelemetry({
          device: deviceLabel,
          browser: browserLabel,
          networkLabel: t("offline"),
          isOnline: false,
        });
        return;
      }

      if (conn?.effectiveType) {
        const typeStr = conn.effectiveType.toUpperCase();
        const rttStr = typeof conn.rtt === "number" ? ` · ${conn.rtt}ms` : "";
        setTelemetry({
          device: deviceLabel,
          browser: browserLabel,
          networkLabel: `${t("online")} (${typeStr}${rttStr})`,
          isOnline: true,
        });
        return;
      }

      const start = performance.now();
      try {
        await fetch("/api/presets", { method: "GET", cache: "no-store" });
        const ms = Math.max(1, Math.round(performance.now() - start));
        setTelemetry({
          device: deviceLabel,
          browser: browserLabel,
          networkLabel: `${t("online")} (~${ms}ms)`,
          isOnline: true,
        });
      } catch {
        setTelemetry({
          device: deviceLabel,
          browser: browserLabel,
          networkLabel: t("online"),
          isOnline: true,
        });
      }
    };

    updateNetwork();
    window.addEventListener("online", updateNetwork);
    window.addEventListener("offline", updateNetwork);
    return () => {
      window.removeEventListener("online", updateNetwork);
      window.removeEventListener("offline", updateNetwork);
    };
  }, [t]);

  const handleSaveUsername = async () => {
    const cleaned = draftUsername.trim().replace(/^@+/, "") || "mori.local";
    try {
      await updateLocalProfile({ username: cleaned });
      setUsername(cleaned);
      setDraftUsername(cleaned);
      setIsEditing(false);
      toast.success(`@${cleaned}`);
    } catch {
      toast.error("Could not save username locally.");
    }
  };

  return (
    <section aria-label="Mori showcase and client telemetry">
      <BrutalCard
        padding="none"
        className="grid grid-cols-1 lg:grid-cols-12 overflow-hidden"
      >
        {/* Left/Top Panel: Looping Showcase Video */}
        <div className="lg:col-span-5 flex flex-col border-b-2 lg:border-b-0 lg:border-r-2 border-[var(--border)] bg-[var(--surface-muted)]">
          <div className="relative w-full aspect-video max-h-[220px] lg:max-h-none lg:aspect-auto lg:flex-1 lg:min-h-[240px] bg-black overflow-hidden">
            <video
              src="/videos/hero-showcase.mp4"
              autoPlay
              loop
              muted
              playsInline
              controls={false}
              className="w-full h-full object-cover block pointer-events-none select-none"
            />
          </div>

          <div className="px-4 py-2.5 flex items-center justify-between gap-2 bg-[var(--surface)] border-t-2 border-[var(--border)]">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              {t("showcaseLabel")}
            </span>
            <span className="text-xs font-medium text-[var(--text)]">
              {t("showcaseCaption")}
            </span>
          </div>
        </div>

        {/* Right/Bottom Panel: Telemetry & Identity */}
        <div className="lg:col-span-7 p-4 sm:p-6 flex flex-col justify-between gap-5 bg-[var(--surface)]">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center px-2.5 py-1 rounded-md border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--text)]">
                {t("badge")}
              </span>
              <span className="text-xs font-mono text-[var(--text-muted)]">
                {t("telemetryTitle")}
              </span>
            </div>

            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
                {t("heroTitle")}
              </h1>
              <p className="mt-1.5 text-sm sm:text-base text-[var(--text-muted)] leading-relaxed">
                {t("heroSubtitle")}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
                  <Laptop className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t("device")}</span>
                </div>
                <p className="mt-1 text-sm font-semibold text-[var(--text)] break-words">
                  {telemetry.device}
                </p>
              </div>

              <div className="p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
                  <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t("browser")}</span>
                </div>
                <p className="mt-1 text-sm font-semibold text-[var(--text)] break-words">
                  {telemetry.browser}
                </p>
              </div>

              <div className="p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
                  {telemetry.isOnline ? (
                    <Wifi className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{t("network")}</span>
                </div>
                <p className="mt-1 text-sm font-semibold text-[var(--text)] break-words">
                  {telemetry.networkLabel}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface)]">
              <div className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-[var(--text-muted)]">
                  {t("usernameLabel")}
                </span>
                {isEditing ? (
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="text"
                      value={draftUsername}
                      onChange={(e) => setDraftUsername(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveUsername();
                        if (e.key === "Escape") {
                          setDraftUsername(username);
                          setIsEditing(false);
                        }
                      }}
                      aria-label={t("usernameLabel")}
                      className="w-full max-w-[220px] min-h-[38px] px-2.5 py-1 rounded-lg border-2 border-[var(--border)] bg-[var(--surface-muted)] text-sm font-semibold text-[var(--text)]"
                      autoFocus
                    />
                    <BrutalButton
                      size="sm"
                      onClick={handleSaveUsername}
                      aria-label={t("saveUsername")}
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>{t("saveUsername")}</span>
                    </BrutalButton>
                  </div>
                ) : (
                  <p className="mt-0.5 text-base font-bold font-mono text-[var(--text)]">
                    @{username}
                  </p>
                )}
              </div>
              {!isEditing ? (
                <BrutalButton
                  variant="secondary"
                  size="sm"
                  onClick={() => setIsEditing(true)}
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t("editUsername")}</span>
                </BrutalButton>
              ) : null}
            </div>
          </div>

          <div className="pt-3 border-t-2 border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[var(--text-muted)]">
              {t("builtBy")}{" "}
              <span className="text-[var(--text)]">@zaestraa</span>
            </span>
            <div className="flex items-center gap-2">
              <a
                href="https://github.com/rajibjugi02-ctrl"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-lg border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--text)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)] transition-colors"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-4 h-4 fill-current"
                  aria-hidden="true"
                >
                  <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
                </svg>
                <span>GitHub</span>
              </a>
              <a
                href="https://www.instagram.com/zaestraa/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-lg border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--text)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)] transition-colors"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-4 h-4 stroke-current fill-none"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                </svg>
                <span>Instagram</span>
              </a>
            </div>
          </div>
        </div>
      </BrutalCard>
    </section>
  );
}
