"use client";

import Dexie, { type Table } from "dexie";

export type PlatformId = "tiktok" | "instagram" | "x" | "youtube" | "spotify";
export type HistoryType = "downloader" | "preset" | "sticker" | "qr";
export type MediaKind = "video" | "image" | "audio" | "preset" | "qr";
export type StickerQueueStatus = "ready" | "building" | "sending" | "sent";

export interface LocalProfile {
  id: string;
  displayName: string;
  username: string;
  bio: string;
  avatarDataUrl: string | null;
  bannerDataUrl: string | null;
  updatedAt: number;
}

export interface HistoryItem {
  id?: number;
  type: HistoryType;
  platform?: PlatformId;
  title: string;
  sourceUrl: string;
  thumbnailDataUrl?: string | null;
  mediaType: MediaKind;
  aspectRatio?: number;
  audioBlob?: Blob | null;
  meta?: Record<string, string>;
  isFavorite: boolean;
  createdAt: number;
  deletedAt: number | null;
}

export interface StickerQueueItem {
  id?: number;
  title: string;
  coverDataUrl: string | null;
  audioName: string;
  audioDataUrl: string | null;
  videoStart: number;
  videoEnd: number;
  audioStart: number;
  audioEnd: number;
  memeText: string;
  videoBlob?: Blob | null;
  status: StickerQueueStatus;
  createdAt: number;
}

class MoriDatabase extends Dexie {
  profile!: Table<LocalProfile, string>;
  history!: Table<HistoryItem, number>;
  stickerQueue!: Table<StickerQueueItem, number>;

  constructor() {
    super("MoriLocalDB");
    this.version(1).stores({
      profile: "id, updatedAt",
      history: "++id, type, platform, isFavorite, createdAt, deletedAt",
    });
    this.version(2).stores({
      profile: "id, updatedAt",
      history: "++id, type, platform, isFavorite, createdAt, deletedAt",
      stickerQueue: "++id, status, createdAt",
    });
    this.version(3).stores({
      profile: "id, updatedAt",
      history: "++id, type, platform, isFavorite, createdAt, deletedAt",
      stickerQueue: "++id, status, createdAt",
    });
    this.version(4).stores({
      profile: "id, updatedAt",
      history: "++id, type, platform, isFavorite, createdAt, deletedAt",
      stickerQueue: "++id, status, createdAt",
    });
  }
}

export const db = new MoriDatabase();

const DEFAULT_PROFILE_ID = "local-user";

export async function ensureLocalProfile(): Promise<LocalProfile> {
  const existing = await db.profile.get(DEFAULT_PROFILE_ID);
  if (existing) {
    return existing;
  }

  const fresh: LocalProfile = {
    id: DEFAULT_PROFILE_ID,
    displayName: "Mori Creator",
    username: "mori.local",
    bio: "Personal creative archive stored locally in this browser.",
    avatarDataUrl: null,
    bannerDataUrl: null,
    updatedAt: Date.now(),
  };

  await db.profile.put(fresh);
  return fresh;
}

export async function updateLocalProfile(
  patch: Partial<Omit<LocalProfile, "id">>
): Promise<LocalProfile> {
  const current = await ensureLocalProfile();
  const updated: LocalProfile = {
    ...current,
    ...patch,
    updatedAt: Date.now(),
  };
  await db.profile.put(updated);
  return updated;
}

export async function addHistoryItem(
  item: Omit<HistoryItem, "id" | "createdAt" | "deletedAt" | "isFavorite"> & {
    isFavorite?: boolean;
  }
): Promise<number> {
  return db.history.add({
    ...item,
    isFavorite: item.isFavorite ?? false,
    createdAt: Date.now(),
    deletedAt: null,
  });
}

export async function toggleFavorite(id: number): Promise<boolean> {
  const item = await db.history.get(id);
  if (!item) return false;
  const next = !item.isFavorite;
  await db.history.update(id, { isFavorite: next });
  return next;
}

export async function softDeleteHistoryItem(id: number): Promise<void> {
  await db.history.update(id, { deletedAt: Date.now() });
}

export async function restoreHistoryItem(id: number): Promise<void> {
  await db.history.update(id, { deletedAt: null });
}

export async function permanentDeleteHistoryItem(id: number): Promise<void> {
  await db.history.delete(id);
}

export async function moveAllActiveToTrash(): Promise<void> {
  const active = await db.history
    .filter((item) => item.deletedAt === null)
    .toArray();
  const now = Date.now();
  await db.history.bulkPut(active.map((item) => ({ ...item, deletedAt: now })));
}

export async function emptyTrash(): Promise<void> {
  const trashed = await db.history
    .filter((item) => item.deletedAt !== null)
    .toArray();
  const ids = trashed
    .map((item) => item.id)
    .filter((id): id is number => typeof id === "number");
  await db.history.bulkDelete(ids);
}

export async function addStickerQueueItem(
  item: Omit<StickerQueueItem, "id" | "createdAt" | "status">
): Promise<number> {
  return db.stickerQueue.add({
    ...item,
    status: "ready",
    createdAt: Date.now(),
  });
}

export async function updateStickerQueueItem(
  id: number,
  patch: Partial<Omit<StickerQueueItem, "id">>
): Promise<void> {
  await db.stickerQueue.update(id, patch);
}

export async function deleteStickerQueueItem(id: number): Promise<void> {
  await db.stickerQueue.delete(id);
}

export async function clearStickerQueue(): Promise<void> {
  await db.stickerQueue.clear();
}
