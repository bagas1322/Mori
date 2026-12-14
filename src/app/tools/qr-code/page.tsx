"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Upload, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type QRCodeStyling from "qr-code-styling";
import type { DotType, CornerSquareType } from "qr-code-styling";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { BrutalInput } from "@/components/ui/BrutalInput";
import { addHistoryItem } from "@/lib/db";

const DOT_STYLES: DotType[] = ["square", "rounded", "dots", "classy"];
const EYE_STYLES: CornerSquareType[] = ["square", "extra-rounded", "dot"];

const PALETTE_PRESETS = [
  { name: "Ink", fg: "#18181B", bg: "#FFFFFF" },
  { name: "Terracotta", fg: "#D97757", bg: "#F6F4EF" },
  { name: "Slate", fg: "#4E6E8B", bg: "#F0F4F8" },
  { name: "Matcha", fg: "#3F5944", bg: "#F2F5F1" },
];

export default function QrCodeGeneratorPage() {
  const t = useTranslations("qr");
  const td = useTranslations("downloader");

  const [url, setUrl] = useState("https://instagram.com/mori.studio");
  const [dotStyle, setDotStyle] = useState<DotType>("rounded");
  const [eyeStyle, setEyeStyle] = useState<CornerSquareType>("extra-rounded");
  const [fgColor, setFgColor] = useState("#18181B");
  const [bgColor, setBgColor] = useState("#FFFFFF");
  const [logoSrc, setLogoSrc] = useState<string | undefined>(undefined);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const qrRef = useRef<QRCodeStyling | null>(null);

  useEffect(() => {
    let mounted = true;
    import("qr-code-styling").then(({ default: QRCodeStylingCtor }) => {
      if (!mounted || !containerRef.current) return;

      if (!qrRef.current) {
        qrRef.current = new QRCodeStylingCtor({
          width: 280,
          height: 280,
          data: url || "https://mori.local",
          image: logoSrc,
          dotsOptions: {
            color: fgColor,
            type: dotStyle,
          },
          cornersSquareOptions: {
            color: fgColor,
            type: eyeStyle,
          },
          backgroundOptions: {
            color: bgColor,
          },
          imageOptions: {
            crossOrigin: "anonymous",
            margin: 6,
          },
        });
        containerRef.current.innerHTML = "";
        qrRef.current.append(containerRef.current);
      } else {
        qrRef.current.update({
          data: url || "https://mori.local",
          image: logoSrc,
          dotsOptions: {
            color: fgColor,
            type: dotStyle,
          },
          cornersSquareOptions: {
            color: fgColor,
            type: eyeStyle,
          },
          backgroundOptions: {
            color: bgColor,
          },
        });
      }
    });

    return () => {
      mounted = false;
    };
  }, [url, dotStyle, eyeStyle, fgColor, bgColor, logoSrc]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLogoSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDownload = async (ext: "png" | "svg") => {
    if (!qrRef.current) return;
    await qrRef.current.download({
      name: `mori-qr-${Date.now()}`,
      extension: ext,
    });

    try {
      const rawData = await qrRef.current.getRawData("png");
      let thumb: string | null = null;
      if (rawData instanceof Blob) {
        thumb = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.readAsDataURL(rawData);
        });
      }

      await addHistoryItem({
        type: "qr",
        title: `QR: ${url.replace(/^https?:\/\//, "").slice(0, 32)}`,
        sourceUrl: url,
        thumbnailDataUrl: thumb,
        coverBlob: rawData instanceof Blob ? rawData : null,
        mediaBlob: rawData instanceof Blob ? rawData : null,
        mediaType: "qr",
        mediaKind: "image",
        formatLabel: "PNG",
        aspectRatio: 1,
      });
    } catch {
      // History logging is non-blocking.
    }

    toast.success(`Downloaded QR code as ${ext.toUpperCase()}.`);
  };

  return (
    <PageTransition>
      <div className="space-y-6 py-4 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface)] text-sm font-semibold text-[var(--text)] brutal-interactive"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>{td("backHome")}</span>
          </Link>
          <span className="px-3 py-1 rounded-md border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-bold uppercase tracking-wider">
            PNG / SVG
          </span>
        </div>

        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {t("subtitle")}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <BrutalCard padding="lg" className="lg:col-span-7 space-y-5">
            <BrutalInput
              label={t("urlLabel")}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://instagram.com/username"
            />

            <div className="space-y-2">
              <span className="text-sm font-semibold text-[var(--text)]">
                {t("dotStyle")}
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {DOT_STYLES.map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => setDotStyle(style)}
                    className={[
                      "min-h-[44px] px-3 rounded-lg border-2 border-[var(--border)] text-xs font-bold capitalize cursor-pointer",
                      dotStyle === style
                        ? "bg-[var(--accent)] text-[var(--on-accent)]"
                        : "bg-[var(--surface-muted)] text-[var(--text)]",
                    ].join(" ")}
                  >
                    {style}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-sm font-semibold text-[var(--text)]">
                {t("eyeStyle")}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {EYE_STYLES.map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => setEyeStyle(style)}
                    className={[
                      "min-h-[44px] px-3 rounded-lg border-2 border-[var(--border)] text-xs font-bold capitalize cursor-pointer",
                      eyeStyle === style
                        ? "bg-[var(--accent)] text-[var(--on-accent)]"
                        : "bg-[var(--surface-muted)] text-[var(--text)]",
                    ].join(" ")}
                  >
                    {style}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-sm font-semibold text-[var(--text)]">
                Quick Palettes
              </span>
              <div className="flex flex-wrap gap-2">
                {PALETTE_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      setFgColor(preset.fg);
                      setBgColor(preset.bg);
                    }}
                    className="inline-flex items-center gap-2 px-3 min-h-[44px] rounded-lg border-2 border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--text)] cursor-pointer hover:bg-[var(--surface-muted)]"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-[var(--border)]"
                      style={{ backgroundColor: preset.fg }}
                    />
                    <span>{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                <span>{t("fgColor")}</span>
                <input
                  type="color"
                  value={fgColor}
                  onChange={(e) => setFgColor(e.target.value)}
                  className="w-full h-11 rounded-lg border-2 border-[var(--border)] bg-[var(--surface)] cursor-pointer p-1"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                <span>{t("bgColor")}</span>
                <input
                  type="color"
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  className="w-full h-11 rounded-lg border-2 border-[var(--border)] bg-[var(--surface)] cursor-pointer p-1"
                />
              </label>
            </div>

            <div className="space-y-2">
              <span className="text-sm font-semibold text-[var(--text)]">
                {t("centerLogo")}
              </span>
              <div className="flex flex-wrap gap-2">
                <label className="brutal-btn inline-flex items-center gap-2 px-4 bg-[var(--surface-muted)] text-[var(--text)] text-sm font-semibold cursor-pointer">
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>{t("uploadLogo")}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={handleLogoUpload}
                  />
                </label>

                {logoSrc ? (
                  <BrutalButton
                    variant="secondary"
                    size="sm"
                    onClick={() => setLogoSrc(undefined)}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>{t("removeLogo")}</span>
                  </BrutalButton>
                ) : null}
              </div>
            </div>
          </BrutalCard>

          <BrutalCard
            padding="lg"
            className="lg:col-span-5 flex flex-col items-center justify-between gap-5"
          >
            <div className="w-full flex items-center justify-center p-4 rounded-[12px] border-2 border-[var(--border)] bg-[var(--surface-muted)]">
              <div
                ref={containerRef}
                className="rounded-lg overflow-hidden border-2 border-[var(--border)] bg-white"
              />
            </div>

            <div className="w-full grid grid-cols-2 gap-3">
              <BrutalButton onClick={() => handleDownload("png")}>
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{t("exportPng")}</span>
              </BrutalButton>
              <BrutalButton
                variant="secondary"
                onClick={() => handleDownload("svg")}
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{t("exportSvg")}</span>
              </BrutalButton>
            </div>
          </BrutalCard>
        </div>
      </div>
    </PageTransition>
  );
}
