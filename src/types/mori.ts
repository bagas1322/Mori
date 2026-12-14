export type PlatformId = "tiktok" | "instagram" | "x" | "youtube" | "spotify";
export type HistoryType = "downloader" | "preset" | "sticker" | "qr";
export type MediaKind = "video" | "image" | "audio" | "preset" | "qr";
export type StickerQueueStatus = "ready" | "building" | "sending" | "sent";

export interface MediaItem {
  index: number;
  type: "video" | "image";
  url: string;
  thumbnail: string;
  width: number;
  height: number;
  downloadUrl: string;
}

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
