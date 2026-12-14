"use client";

import Dexie, { type Table } from "dexie";
import type {
  HistoryItem,
  HistoryType,
  LocalProfile,
  MediaKind,
  PlatformId,
} from "@/types/mori";

export type { HistoryItem, HistoryType, LocalProfile, MediaKind, PlatformId };

class MoriDatabase extends Dexie {
  profile!: Table<LocalProfile, string>;
  history!: Table<HistoryItem, number>;

  constructor() {
    super("MoriLocalDB");
    this.version(1).stores({
      profile: "id, updatedAt",
      history: "++id, type, platform, isFavorite, createdAt, deletedAt",
    });
    this.version(2).stores({
      profile: "id, updatedAt",
      history: "++id, type, platform, isFavorite, createdAt, deletedAt",
    });
    this.version(3).stores({
      profile: "id, updatedAt",
      history: "++id, type, platform, isFavorite, createdAt, deletedAt",
    });
    this.version(4).stores({
      profile: "id, updatedAt",
      history: "++id, type, platform, isFavorite, createdAt, deletedAt",
    });
    this.version(5)
      .stores({
        profile: "id, updatedAt",
        history:
          "++id, type, platform, mediaKind, formatLabel, isFavorite, createdAt, deletedAt",
      })
      .upgrade((tx) => {
        return tx
          .table("history")
          .toCollection()
          .modify((item: HistoryItem) => {
            if (!item.mediaKind) {
              item.mediaKind = item.mediaType === "video" ? "video" : "image";
            }
            if (!item.formatLabel) {
              if (item.mediaType === "video") item.formatLabel = "MP4";
              else if (item.mediaType === "audio") item.formatLabel = "MP3";
              else item.formatLabel = "PNG";
            }
          });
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
