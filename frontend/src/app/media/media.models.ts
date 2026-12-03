import { Provider } from '../downloads/download.models';

export type Category = 'MOVIE' | 'SERIES' | 'ANIME';

export interface Identity {
  sourceId: string;
  sourceRevision: number;
  resourceType: string;
  contentId: string;
  videoId?: string;
  mappedIds?: Record<string, string>;
}

export interface Video {
  id: string;
  season: number;
  episode: number;
  title?: string;
  thumbnail?: string;
  overview?: string;
  released?: string;
  /** Episode score; its source is never known. */
  rating?: string;
}

/** Where a title's rating comes from; `null` when the addon does not say. */
export type RatingSource = 'IMDB' | 'KITSU';

export interface Metadata {
  identity: Identity;
  title: string;
  year?: number;
  posterUrl?: string;
  description?: string;
  videos: Video[];
  background?: string;
  /** Presentation classification (Kitsu-verified for shows); `identity.resourceType` is only for addon calls. */
  category?: Category;
  /** Season number → poster URL, when the metadata addon provides them. */
  seasonPosters?: Record<string, string>;
  rating?: string;
  ratingSource?: RatingSource | null;
}

export interface Content {
  identity: Identity;
  category: Category;
  title: string;
  year?: number;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  posterUrl?: string;
}

export interface StreamBadge {
  name: string;
  imageURL: string;
  tagColor: string;
  tagStyle: string;
  textColor: string;
  borderColor: string;
}

export interface Release {
  cacheStatus?: 'CACHED' | 'UNCACHED' | 'UNKNOWN';
  badges?: StreamBadge[];
  title: string;
  provenance: {
    addonId: string;
    addonRevision: number;
    addonName: string;
    sourcePosition: number;
    resultPosition: number;
    boundProvider?: Provider;
  };
  reference: { type: string; value: string };
}

export interface ReleaseGroup {
  addonId: string;
  addonName: string;
  position: number;
  outcome: string;
  releases: Release[];
  message?: string;
}

export interface ReleasePage {
  group: ReleaseGroup;
  page: number;
  pageSize: number;
  total: number;
  hasNext: boolean;
}
