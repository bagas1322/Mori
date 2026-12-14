"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Download,
  Link2,
  QrCode,
  BookOpen,
  Tv,
  Film,
  ArrowUpRight,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { PageTransition } from "@/components/layout/PageTransition";
import { HomeTelemetryHero } from "@/components/home/HomeTelemetryHero";
import { ExpandableSearchBar } from "@/components/home/ExpandableSearchBar";
import { BrutalCard } from "@/components/ui/BrutalCard";

export default function HomePage() {
  const t = useTranslations("home");

  const featureCards = [
    {
      id: "downloader",
      route: "/downloader",
      icon: Download,
      title: t("cards.downloader.title"),
      desc: t("cards.downloader.desc"),
      layoutId: "downloader-hub-card",
    },
    {
      id: "alightMotion",
      route: "/tools/alight-motion",
      icon: Link2,
      title: t("cards.alightMotion.title"),
      desc: t("cards.alightMotion.desc"),
    },
    {
      id: "qr",
      route: "/tools/qr-code",
      icon: QrCode,
      title: t("cards.qr.title"),
      desc: t("cards.qr.desc"),
    },
    {
      id: "manga",
      route: "/tools/manga",
      icon: BookOpen,
      title: "Komik & Manga",
      desc: "Cari komik populer, jelajahi daftar chapter ID & EN, dan baca langsung di dalam Mori.",
    },
    {
      id: "anime",
      route: "/tools/anime",
      icon: Tv,
      title: "Anime Explorer",
      desc: "Temukan anime musiman, sinopsis lengkap, seiyuu utama, dan tonton trailer resminya.",
    },
    {
      id: "movies",
      route: "/tools/movies",
      icon: Film,
      title: "Film & Bioskop",
      desc: "Cari film favorit, lihat sutradara dan sinopsis, lengkap dengan pemutar trailer YouTube.",
    },
  ];

  return (
    <PageTransition>
      <div className="space-y-6 sm:space-y-8 py-4 sm:py-6">
        <HomeTelemetryHero />

        <ExpandableSearchBar />

        <section aria-labelledby="creative-workspace-heading" className="space-y-4">
          <div>
            <h2
              id="creative-workspace-heading"
              className="text-xl sm:text-2xl font-bold text-[var(--text)]"
            >
              {t("hubTitle")}
            </h2>
            <p className="text-sm text-[var(--text-muted)]">
              {t("hubSubtitle")}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {featureCards.map((card) => {
              const Icon = card.icon;
              return (
                <Link key={card.id} href={card.route} className="block h-full">
                  <motion.div
                    layoutId={card.layoutId}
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
                        <div className="space-y-1.5">
                          <h3 className="text-lg sm:text-xl font-bold text-[var(--text)]">
                            {card.title}
                          </h3>
                          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                            {card.desc}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t-2 border-[var(--border)] text-sm font-semibold text-[var(--text)]">
                        <span>{t("openTool")}</span>
                        <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                      </div>
                    </BrutalCard>
                  </motion.div>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </PageTransition>
  );
}
