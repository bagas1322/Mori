"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Camera,
  Heart,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { BrutalInput } from "@/components/ui/BrutalInput";
import { MediaArchiveCard } from "@/components/ui/MediaArchiveCard";
import {
  db,
  emptyTrash,
  ensureLocalProfile,
  permanentDeleteHistoryItem,
  restoreHistoryItem,
  softDeleteHistoryItem,
  toggleFavorite,
  updateLocalProfile,
  type HistoryItem,
  type LocalProfile,
} from "@/lib/db";

type ProfileTab = "saved" | "favorites" | "trash";

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

export default function ProfilePage() {
  const t = useTranslations("profile");

  const [profile, setProfile] = useState<LocalProfile | null>(null);
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ProfileTab>("saved");
  const [searchQuery, setSearchQuery] = useState("");

  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftUsername, setDraftUsername] = useState("");
  const [draftBio, setDraftBio] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      ensureLocalProfile(),
      db.history.orderBy("createdAt").reverse().toArray(),
    ])
      .then(([p, allHistory]) => {
        if (!active) return;
        setProfile(p);
        setDraftName(p.displayName);
        setDraftUsername(p.username);
        setDraftBio(p.bio);
        setItems(allHistory);
        setIsLoading(false);
      })
      .catch(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readImageAsDataUrl(file);
    const updated = await updateLocalProfile({ bannerDataUrl: dataUrl });
    setProfile(updated);
    toast.success("Profile banner updated.");
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readImageAsDataUrl(file);
    const updated = await updateLocalProfile({ avatarDataUrl: dataUrl });
    setProfile(updated);
    toast.success("Profile avatar updated.");
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await updateLocalProfile({
      displayName: draftName.trim() || "Mori Creator",
      username: draftUsername.trim().replace(/^@+/, "") || "mori.local",
      bio: draftBio.trim(),
    });
    setProfile(updated);
    setIsEditing(false);
    toast.success("Local profile saved.");
  };

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (activeTab === "saved" && item.deletedAt !== null) return false;
      if (
        activeTab === "favorites" &&
        (item.deletedAt !== null || !item.isFavorite)
      )
        return false;
      if (activeTab === "trash" && item.deletedAt === null) return false;

      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.sourceUrl.toLowerCase().includes(q) ||
        (item.platform?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [items, activeTab, searchQuery]);

  const handleToggleFav = async (id?: number) => {
    if (typeof id !== "number") return;
    const next = await toggleFavorite(id);
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, isFavorite: next } : item))
    );
  };

  const handleSoftDelete = async (id?: number) => {
    if (typeof id !== "number") return;
    await softDeleteHistoryItem(id);
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, deletedAt: Date.now() } : item
      )
    );
    toast.success("Moved to Recently Deleted.");
  };

  const handleRestore = async (id?: number) => {
    if (typeof id !== "number") return;
    await restoreHistoryItem(id);
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, deletedAt: null } : item))
    );
    toast.success("Restored to archive.");
  };

  const handlePermanentDelete = async (id?: number) => {
    if (typeof id !== "number") return;
    await permanentDeleteHistoryItem(id);
    setItems((prev) => prev.filter((item) => item.id !== id));
    toast.success("Deleted permanently.");
  };

  const handleEmptyTrash = async () => {
    await emptyTrash();
    setItems((prev) => prev.filter((item) => item.deletedAt === null));
    toast.success("Trash emptied.");
  };

  const initials = (profile?.displayName ?? "M").slice(0, 2).toUpperCase();

  return (
    <PageTransition>
      <div className="space-y-6 py-4 sm:py-6">
        {/* TikTok-Inspired Banner + Centered Overlapping Avatar */}
        <BrutalCard padding="none" className="overflow-hidden">
          <div className="relative w-full h-32 sm:h-48 bg-[var(--surface-muted)] border-b-2 border-[var(--border)]">
            {profile?.bannerDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.bannerDataUrl}
                alt="Profile banner"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-xs font-mono text-[var(--text-muted)]">
                Mori Local Banner
              </div>
            )}

            <label className="absolute top-3 right-3 brutal-btn inline-flex items-center gap-1.5 px-3 bg-[var(--surface)] text-[var(--text)] text-xs font-semibold cursor-pointer">
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t("editBanner")}</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={handleBannerUpload}
              />
            </label>
          </div>

          <div className="px-4 sm:px-6 pb-6 flex flex-col items-center text-center">
            <div className="relative -mt-10 sm:-mt-12 mb-3">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border-[3px] border-[var(--border)] bg-[var(--accent)] text-[var(--on-accent)] shadow-[3px_3px_0px_var(--shadow)] overflow-hidden flex items-center justify-center text-xl sm:text-2xl font-bold">
                {profile?.avatarDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={profile.avatarDataUrl}
                    alt={profile.displayName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{initials}</span>
                )}
              </div>

              <label
                aria-label={t("editAvatar")}
                className="absolute bottom-0 right-0 w-9 h-9 rounded-full border-2 border-[var(--border)] bg-[var(--surface)] text-[var(--text)] flex items-center justify-center cursor-pointer shadow-[2px_2px_0px_var(--shadow)] hover:bg-[var(--surface-muted)]"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={handleAvatarUpload}
                />
              </label>
            </div>

            {isEditing ? (
              <form
                onSubmit={handleSaveProfile}
                className="w-full max-w-md space-y-3 text-left mt-2"
              >
                <BrutalInput
                  label="Display Name"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                />
                <BrutalInput
                  label="Username"
                  value={draftUsername}
                  onChange={(e) => setDraftUsername(e.target.value)}
                />
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-semibold text-[var(--text)]">
                    Bio
                  </label>
                  <textarea
                    rows={2}
                    value={draftBio}
                    onChange={(e) => setDraftBio(e.target.value)}
                    className="w-full p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text)]"
                  />
                </div>
                <div className="flex gap-2 justify-end">
                  <BrutalButton
                    variant="secondary"
                    size="sm"
                    onClick={() => setIsEditing(false)}
                  >
                    {t("cancel")}
                  </BrutalButton>
                  <BrutalButton type="submit" size="sm">
                    {t("saveProfile")}
                  </BrutalButton>
                </div>
              </form>
            ) : (
              <>
                <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)]">
                  {profile?.displayName ?? "Mori Creator"}
                </h1>
                <p className="text-sm font-mono text-[var(--text-muted)]">
                  @{profile?.username ?? "mori.local"}
                </p>
                {profile?.bio ? (
                  <p className="mt-2 text-sm text-[var(--text)] max-w-lg">
                    {profile.bio}
                  </p>
                ) : null}

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <BrutalButton
                    variant="secondary"
                    size="sm"
                    onClick={() => setIsEditing(true)}
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t("editProfile")}</span>
                  </BrutalButton>
                </div>
              </>
            )}
          </div>
        </BrutalCard>

        {/* Pinterest-Inspired Masonry Controls */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2" role="tablist">
              {(["saved", "favorites", "trash"] as const).map((tab) => {
                const active = activeTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab)}
                    className={[
                      "relative px-4 min-h-[44px] rounded-full border-2 border-[var(--border)] text-xs sm:text-sm font-bold cursor-pointer transition-colors",
                      active
                        ? "text-[var(--on-accent)]"
                        : "bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-muted)]",
                    ].join(" ")}
                  >
                    {active ? (
                      <motion.span
                        layoutId="profile-masonry-tab"
                        className="absolute inset-0 rounded-full bg-[var(--accent)] -z-10"
                      />
                    ) : null}
                    {t(`tabs.${tab}`)}
                  </button>
                );
              })}
            </div>

            {activeTab === "trash" && visibleItems.length > 0 ? (
              <BrutalButton
                variant="danger"
                size="sm"
                onClick={handleEmptyTrash}
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span>{t("emptyTrashBtn")}</span>
              </BrutalButton>
            ) : null}
          </div>

          <BrutalInput
            placeholder={t("searchPlaceholder")}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            rightElement={
              <Search
                className="w-4 h-4 text-[var(--text-muted)] mr-1"
                aria-hidden="true"
              />
            }
          />
        </div>

        {/* Responsive Masonry Grid */}
        {isLoading ? (
          <BrutalCard muted className="text-sm text-[var(--text-muted)]">
            Loading local archive...
          </BrutalCard>
        ) : visibleItems.length === 0 ? (
          <BrutalCard
            muted
            className="text-center py-10 text-sm text-[var(--text-muted)]"
          >
            {activeTab === "saved"
              ? t("emptySaved")
              : activeTab === "favorites"
                ? t("emptyFavorites")
                : t("emptyTrash")}
          </BrutalCard>
        ) : (
          <div className="columns-2 sm:columns-3 gap-3 sm:gap-4 space-y-3 sm:space-y-4">
            <AnimatePresence mode="popLayout">
              {visibleItems.map((item) => (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  className="break-inside-avoid"
                >
                  {activeTab !== "trash" ? (
                    <MediaArchiveCard item={item} onDelete={handleSoftDelete} />
                  ) : (
                  <BrutalCard padding="none" className="overflow-hidden">
                    {item.thumbnailDataUrl ? (
                      <div
                        className="w-full bg-[var(--surface-muted)] border-b-2 border-[var(--border)] overflow-hidden"
                        style={{
                          aspectRatio: item.aspectRatio
                            ? `${item.aspectRatio}`
                            : "auto",
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.thumbnailDataUrl}
                          alt={item.title}
                          className="w-full h-full object-cover block"
                        />
                      </div>
                    ) : null}

                    <div className="p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-muted)] text-[11px] font-bold uppercase">
                          {item.platform ?? item.type}
                        </span>
                        <span className="text-[11px] font-mono text-[var(--text-muted)]">
                          {new Date(item.createdAt).toLocaleDateString()}
                        </span>
                      </div>

                      <p className="font-bold text-sm text-[var(--text)]">
                        {item.title}
                      </p>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        {activeTab === "trash" ? (
                          <>
                            <BrutalButton
                              size="sm"
                              variant="secondary"
                              onClick={() => handleRestore(item.id)}
                            >
                              <RotateCcw
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                              <span>{t("restore")}</span>
                            </BrutalButton>
                            <BrutalButton
                              size="sm"
                              variant="danger"
                              onClick={() => handlePermanentDelete(item.id)}
                            >
                              <Trash2
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                            </BrutalButton>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleFav(item.id)}
                              aria-label="Favorite"
                              aria-pressed={item.isFavorite}
                              className={[
                                "min-h-[44px] min-w-[44px] rounded-lg border-2 border-[var(--border)] flex items-center justify-center cursor-pointer",
                                item.isFavorite
                                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                                  : "bg-[var(--surface)] text-[var(--text)]",
                              ].join(" ")}
                            >
                              <Heart
                                className="w-4 h-4"
                                fill={item.isFavorite ? "currentColor" : "none"}
                                aria-hidden="true"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSoftDelete(item.id)}
                              aria-label="Move to Trash"
                              className="min-h-[44px] min-w-[44px] rounded-lg border-2 border-[var(--border)] bg-[var(--surface)] text-[var(--danger)] flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </BrutalCard>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </PageTransition>
  );
}
