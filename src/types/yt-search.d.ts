declare module "yt-search" {
  export interface YtsVideoResult {
    videoId: string;
    title: string;
    seconds: number;
    author?: {
      name?: string;
    };
  }

  export interface YtsSearchResult {
    videos: YtsVideoResult[];
  }

  export default function yts(query: string): Promise<YtsSearchResult>;
}
