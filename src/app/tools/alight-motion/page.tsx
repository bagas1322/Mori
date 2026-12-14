"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ChevronDown,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Link2,
  MessageCircle,
  Search,
  Sparkles,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { BrutalInput } from "@/components/ui/BrutalInput";
import { addHistoryItem } from "@/lib/db";
import type {
  AlightMotionHuntResult,
  HuntedPresetLink,
} from "@/app/api/alight-motion/route";

const MANUAL_LOOSE_REGEX =
  /(?:https?:\/\/)?(?:www\.)?(?:whatsapp\.com\/channel\/[a-zA-Z0-9_-]+|chat\.whatsapp\.com\/[a-zA-Z0-9_-]+|alight\.link\/[a-zA-Z0-9_-]+|alightcreative\.com\/[^\s<>"')\]}]+|drive\.google\.com\/[^\s<>"')\]}]+|mediafire\.com\/[^\s<>"')\]}]+|mega\.nz\/[^\s<>"')\]}]+|linktr\.ee\/[a-zA-Z0-9_.-]+|beacons\.ai\/[a-zA-Z0-9_.-]+|bit\.ly\/[a-zA-Z0-9_-]+|s\.id\/[a-zA-Z0-9_-]+)/gi;

function extractManualLinks(rawText: string): HuntedPresetLink[] {
  const matches = rawText.match(MANUAL_LOOSE_REGEX) ?? [];
  const unique = Array.from(new Set(matches));

  return unique.map((raw) => {
    const clean = raw.trim().replace(/[.,;!?]+$/, "");
    const url = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
    let host = "preset";
    try {
      host = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      // Keep fallback host label.
    }
    const lower = url.toLowerCase();
    const kind: HuntedPresetLink["kind"] =
      lower.includes("whatsapp.com/channel/") ||
      lower.includes("chat.whatsapp.com/")
        ? "WA_CHANNEL"
        : lower.includes("alight.link/") ||
            lower.includes("alightcreative.com/")
          ? "5MB"
          : lower.includes("drive.google.com/") ||
              lower.includes("mediafire.com/") ||
              lower.includes("mega.nz/") ||
              lower.endsWith(".xml")
            ? "XML"
            : "BIO_HUB";

    return {
      url,
      host,
      kind,
      source: "Dari Caption",
    };
  });
}

export default function AlightMotionPage() {
  const t = useTranslations("alightMotion");
  const td = useTranslations("downloader");

  const [tiktokUrl, setTiktokUrl] = useState("");
  const [isHunting, setIsHunting] = useState(false);
  const [huntError, setHuntError] = useState<string | null>(null);
  const [huntResult, setHuntResult] = useState<AlightMotionHuntResult | null>(
    null
  );

  // Secondary collapsible: Manual Text Extractor Fallback
  const [showManual, setShowManual] = useState(false);
  const [rawInput, setRawInput] = useState("");
  const [manualLinks, setManualLinks] = useState<HuntedPresetLink[]>([]);

  const handlePasteTikTok = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setTiktokUrl(text.trim());
        setHuntError(null);
      }
    } catch {
      toast.error("Izin clipboard ditolak. Tempel tautan secara manual.");
    }
  };

  const handleHuntPresets = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tiktokUrl.trim();
    if (!cleaned || !/^https?:\/\/.*tiktok\.com/i.test(cleaned)) {
      setHuntError(
        "Masukkan tautan video TikTok yang valid (tiktok.com / vt.tiktok.com)."
      );
      return;
    }

    setHuntError(null);
    setHuntResult(null);
    setIsHunting(true);

    try {
      const res = await fetch("/api/alight-motion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: cleaned }),
      });

      const data = (await res.json()) as AlightMotionHuntResult & {
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || "Gagal memindai video TikTok.");
      }

      setHuntResult(data);
      if (data.links.length === 0) {
        toast.info(
          `Memindai caption, ${data.scannedComments} komentar${
            data.bioScanned ? ", dan bio kreator" : ""
          }, tetapi belum ada link preset langsung.`
        );
      } else {
        toast.success(
          `Ditemukan ${data.links.length} tautan preset / saluran!`
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal memindai preset TikTok.";
      setHuntError(msg);
      toast.error(msg);
    } finally {
      setIsHunting(false);
    }
  };

  const handleLogAndCopy = async (title: string, url: string, kind: string) => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard may fail in non-HTTPS contexts.
    }

    try {
      await addHistoryItem({
        type: "preset",
        title: `${title} (${kind})`,
        sourceUrl: url,
        mediaType: "preset",
        meta: { presetType: kind },
      });
      toast.success(t("copiedToast"));
    } catch {
      toast.success("Copied link.");
    }
  };

  const categoryBadge = (kind: HuntedPresetLink["kind"]) => {
    if (kind === "WA_CHANNEL") return "SALURAN WHATSAPP";
    if (kind === "5MB") return "PRESET 5MB";
    if (kind === "XML") return "PRESET XML";
    return "BIO LINK HUB";
  };

  const renderGroup = (
    groupTitle: string,
    items: HuntedPresetLink[],
    highlight = false
  ) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
          {groupTitle} ({items.length})
        </h3>
        <div className="space-y-2.5">
          {items.map((item) => (
            <div
              key={`${item.url}-${item.source}`}
              className={[
                "flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-[12px] border-2 border-[var(--border)]",
                highlight
                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                  : "bg-[var(--surface)] text-[var(--text)]",
              ].join(" ")}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={[
                      "px-2 py-0.5 rounded border border-[var(--border)] text-xs font-bold inline-flex items-center gap-1",
                      highlight
                        ? "bg-[var(--surface)] text-[var(--text)]"
                        : "bg-[var(--accent)] text-[var(--on-accent)]",
                    ].join(" ")}
                  >
                    {item.kind === "WA_CHANNEL" ? (
                      <MessageCircle className="w-3 h-3" aria-hidden="true" />
                    ) : null}
                    {categoryBadge(item.kind)}
                  </span>
                  <span className="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-muted)] text-[11px] font-semibold text-[var(--text)]">
                    {item.source}
                  </span>
                </div>
                <p className="mt-1.5 text-xs sm:text-sm font-mono truncate">
                  {item.url}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <BrutalButton
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    handleLogAndCopy(
                      `${huntResult?.author ?? "TikTok"} ${categoryBadge(item.kind)}`,
                      item.url,
                      categoryBadge(item.kind)
                    )
                  }
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Salin Link</span>
                </BrutalButton>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    addHistoryItem({
                      type: "preset",
                      title: `Opened ${item.host} (${categoryBadge(item.kind)})`,
                      sourceUrl: item.url,
                      mediaType: "preset",
                    }).catch(() => {})
                  }
                  className="brutal-btn inline-flex items-center gap-1.5 px-3.5 text-sm font-semibold bg-[var(--surface)] text-[var(--text)]"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {item.kind === "WA_CHANNEL"
                      ? "Buka Saluran WA"
                      : t("openLink")}
                  </span>
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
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
            4-Layer Preset Hunter
          </span>
        </div>

        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Tempel tautan video TikTok untuk memindai caption, 100 komentar + balasan kreator, dan bio profil kreator secara otomatis.
          </p>
        </div>

        {/* Primary: Automated TikTok Preset Hunter */}
        <BrutalCard padding="lg" className="space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles
              className="w-5 h-5 text-[var(--accent)]"
              aria-hidden="true"
            />
            <h2 className="text-lg font-bold text-[var(--text)]">
              TikTok Preset Auto Hunter
            </h2>
          </div>

          <form
            onSubmit={handleHuntPresets}
            className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
          >
            <div className="flex-1 min-w-0">
              <BrutalInput
                label="Tautan Video TikTok"
                placeholder="https://www.tiktok.com/@kreator/video/... atau https://vt.tiktok.com/..."
                value={tiktokUrl}
                onChange={(e) => {
                  setTiktokUrl(e.target.value);
                  if (huntError) setHuntError(null);
                }}
                error={huntError ?? undefined}
                rightElement={
                  <button
                    type="button"
                    onClick={handlePasteTikTok}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--text)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)] transition-colors cursor-pointer"
                  >
                    <ClipboardPaste
                      className="w-3.5 h-3.5"
                      aria-hidden="true"
                    />
                    <span>Tempel</span>
                  </button>
                }
              />
            </div>

            <BrutalButton
              type="submit"
              disabled={isHunting}
              className="sm:w-auto w-full shrink-0"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>{isHunting ? "Memindai..." : "Cari Preset Otomatis"}</span>
            </BrutalButton>
          </form>

          {huntResult ? (
            <div className="space-y-5 pt-4 border-t-2 border-[var(--border)]">
              <div className="flex items-center gap-3.5 p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)]">
                {huntResult.cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={huntResult.cover}
                    alt={huntResult.title}
                    className="w-16 h-20 rounded-lg border-2 border-[var(--border)] object-cover shrink-0 bg-black"
                  />
                ) : null}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-mono font-bold text-[var(--text-muted)]">
                    {huntResult.author} · {huntResult.scannedComments} komentar
                    {huntResult.bioScanned ? " · Bio kreator dipindai" : ""}
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-[var(--text)] line-clamp-2">
                    {huntResult.title}
                  </p>
                </div>
              </div>

              {huntResult.links.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Tidak ada tautan preset atau Saluran WA yang ditemukan di caption, 100 komentar, atau bio kreator.
                </p>
              ) : (
                <div className="space-y-4">
                  {renderGroup("Saluran WhatsApp", huntResult.waChannels, true)}
                  {renderGroup("Preset 5MB", huntResult.presets5mb)}
                  {renderGroup("Preset XML", huntResult.presetsXml)}
                  {renderGroup("Bio Link Hub", huntResult.bioHubs)}
                </div>
              )}
            </div>
          ) : null}
        </BrutalCard>

        {/* Secondary Collapsible: Manual Text Extractor Fallback */}
        <BrutalCard padding="none" className="overflow-hidden">
          <button
            type="button"
            aria-expanded={showManual}
            onClick={() => setShowManual((v) => !v)}
            className="w-full flex items-center justify-between gap-3 px-5 py-3.5 min-h-[48px] text-left font-bold text-sm text-[var(--text)] cursor-pointer hover:bg-[var(--surface-muted)]"
          >
            <span className="inline-flex items-center gap-2">
              <Link2 className="w-4 h-4" aria-hidden="true" />
              <span>Ekstrak Teks Manual (Fallback)</span>
            </span>
            <ChevronDown
              className={[
                "w-4 h-4 transition-transform",
                showManual ? "rotate-180" : "",
              ].join(" ")}
              aria-hidden="true"
            />
          </button>

          {showManual ? (
            <div className="p-5 pt-2 border-t-2 border-[var(--border)] space-y-3">
              <textarea
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                placeholder={t("extractorPlaceholder")}
                rows={3}
                className="w-full p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] text-sm text-[var(--text)]"
              />
              <div className="flex flex-wrap gap-2">
                <BrutalButton
                  size="sm"
                  onClick={() => setManualLinks(extractManualLinks(rawInput))}
                >
                  {t("extractBtn")}
                </BrutalButton>
                <BrutalButton
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setRawInput("");
                    setManualLinks([]);
                  }}
                >
                  {t("clearBtn")}
                </BrutalButton>
              </div>
              {manualLinks.length > 0 ? (
                <div className="space-y-2 pt-2">
                  {manualLinks.map((m) => (
                    <div
                      key={m.url}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-lg border-2 border-[var(--border)] bg-[var(--surface)]"
                    >
                      <span className="text-xs font-mono truncate flex-1">
                        [{categoryBadge(m.kind)}] {m.url}
                      </span>
                      <BrutalButton
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          handleLogAndCopy(
                            `Manual ${m.host}`,
                            m.url,
                            categoryBadge(m.kind)
                          )
                        }
                      >
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      </BrutalButton>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </BrutalCard>
      </div>
    </PageTransition>
  );
}
