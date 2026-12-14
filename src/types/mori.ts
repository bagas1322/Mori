export type PlatformId = "tiktok" | "instagram" | "x" | "youtube" | "spotify";
export type HistoryType = "downloader" | "preset" | "qr";
export type MediaKind = "video" | "image" | "audio" | "preset" | "qr";
export type FormatLabel = "MP4" | "PNG" | "JPG" | "MP3";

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
  mediaKind?: "video" | "image";
  formatLabel?: FormatLabel;
  coverBlob?: Blob | null;
  mediaBlob?: Blob | null;
  proxiedCoverUrl?: string | null;
  aspectRatio?: number;
  audioBlob?: Blob | null;
  meta?: Record<string, string>;
  isFavorite: boolean;
  createdAt: number;
  deletedAt: number | null;
}
