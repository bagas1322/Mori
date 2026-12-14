"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowUpRight,
  Video,
  Camera,
  MessageSquare,
  Music,
  PlaySquare,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";

const PLATFORMS = [
  {
    id: "tiktok",
    name: "TikTok",
    description:
      "Download TikTok videos without watermarks, HD MP4 clips, or extract clean MP3 audio.",
    icon: Video,
  },
  {
    id: "instagram",
    name: "Instagram",
    description:
      "Save Reels, single photos, and multi-slide carousel posts in their original aspect ratio.",
    icon: Camera,
  },
  {
    id: "x",
    name: "X (Twitter)",
    description:
      "Extract video clips, animated GIFs, and high-resolution images directly from status links.",
    icon: MessageSquare,
  },
  {
    id: "youtube",
    name: "YouTube",
    description:
      "Download standard landscape videos, vertical Shorts, or extract MP3 audio tracks.",
    icon: PlaySquare,
  },
  {
    id: "spotify",
    name: "Spotify",
    description:
      "Download HD album cover art (640x640) and MP3 audio with offline History playback.",
    icon: Music,
  },
] as const;

export default function DownloaderHubPage() {
  const t = useTranslations("downloader");

  return (
    <PageTransition>
      <div className="space-y-6 py-4 sm:py-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface)] text-sm font-semibold text-[var(--text)] brutal-interactive"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>{t("backHome")}</span>
          </Link>
        </div>

        <motion.div layoutId="downloader-hub-card" className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
            {t("hubTitle")}
          </h1>
          <p className="text-sm sm:text-base text-[var(--text-muted)]">
            {t("hubSubtitle")}
          </p>
        </motion.div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {PLATFORMS.map((platform) => {
            const Icon = platform.icon;
            return (
              <Link
                key={platform.id}
                href={`/downloader/${platform.id}`}
                className="block h-full"
              >
                <motion.div
                  layoutId={`platform-card-${platform.id}`}
                  className="h-full"
                >
                  <BrutalCard
                    interactive
                    padding="lg"
                    className="h-full flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-3">
                      <div className="w-12 h-12 rounded-xl border-2 border-[var(--border)] bg-[var(--accent)] text-[var(--on-accent)] flex items-center justify-center">
                        <Icon className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div>
                        <h2 className="text-xl font-bold text-[var(--text)]">
                          {platform.name}
                        </h2>
                        <p className="mt-1.5 text-sm text-[var(--text-muted)] leading-relaxed">
                          {platform.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t-2 border-[var(--border)] text-sm font-semibold text-[var(--text)]">
                      <span>Open {platform.name}</span>
                      <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                    </div>
                  </BrutalCard>
                </motion.div>
              </Link>
            );
          })}
        </div>
      </div>
    </PageTransition>
  );
}
