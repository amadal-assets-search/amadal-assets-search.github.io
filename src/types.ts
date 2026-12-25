export type Kind = 'image' | 'illustration' | 'icon' | 'video' | 'sfx' | 'music' | 'motion' | 'font';
export type Tab = 'all' | Kind | 'local';
export type Lens = 'literal' | 'emotional' | 'metaphor' | 'similar';
export type Lang = 'ar' | 'fr' | 'en';

export interface Variant { label: string; url: string; width?: number; height?: number; mime?: string; bytes?: number }

/** Every provider maps to this. A field nobody told us about stays undefined and is shown as unknown. */
export interface Asset {
  weight?: number;
  id: string;              // provider:id
  provider: string;        // provider key
  source?: string;         // where the provider found it, e.g. flickr
  kind: Kind;
  title: string;
  creator?: string;
  creatorUrl?: string;
  page: string;            // source page, '' for local files
  license: string;         // short code: cc0, pdm, by, by-sa, by-nc, by-nd, mit, local, unknown
  licenseVersion?: string;
  licenseUrl?: string;
  tags: string[];
  width?: number; height?: number;
  duration?: number;       // seconds
  format?: string;
  bytes?: number;
  date?: string;
  thumb?: string;
  preview?: string;        // playable or viewable media
  previewIs: 'original' | 'preview';
  variants?: Variant[];
  waveform?: string;       // URL of real waveform points
  svg?: { name: string; style: 'outline' | 'filled' };
  file?: File;             // local only, never serialised
  path?: string;           // local relative path, never sent anywhere
  matchedBy?: string;      // keywords that found it
  about?: string;          // the source's own description, used for ranking only and never stored
  loose?: boolean;         // found, but its own words do not clearly match the request
  off?: boolean;           // about something the person ruled out or never asked for; kept back until they ask to see it
}

export interface SearchQuery { text: string; kind: Kind; page: number; filters: Filters; signal: AbortSignal }
export interface SearchPage { items: Asset[]; total?: number; more: boolean; note?: string }

export interface Provider {
  /** Few free requests per visitor: ask once per search and never page automatically. */
  scarce?: boolean;
  id: string; name: string; home: string;
  kinds: Kind[];
  can: { search: boolean; preview: boolean; attribution: boolean; variants: boolean; download: boolean; pagination: boolean; auth: boolean; newest: boolean };
  local?: boolean;
  /** Ships with the site, so it ranks itself and works offline. */
  bundled?: boolean;
  ready(): boolean;
  search(q: SearchQuery): Promise<SearchPage>;
}

/** What the person may do with a result. `sa` and `nc` are kept so older links and settings still work. */
export type Rights = '' | 'free' | 'client' | 'cc0' | 'by' | 'sa' | 'nc' | 'unknown';
export interface Filters {
  provider: string; orientation: '' | 'wide' | 'tall' | 'square'; size: '' | 'large'; duration: '' | 'short' | 'medium' | 'long';
  color: string; style: string; license: Rights; ext: string; sort: 'relevance' | 'newest';
}

export interface Chip {
  key: string; concept?: string; label: string; query: string; lens: Lens;
  why: string; active: boolean; negated?: boolean; unknown?: boolean; place?: string;
  sfx?: string[]; music?: string[]; motion?: string[]; icons?: string[]; photo?: string[]; drawing?: string[];
  alts?: string[];         // other ways to ask for the same idea, tried only when the first finds too little
  excluded?: boolean;      // the person asked to keep this out
}

export interface SceneItem { asset: Asset; chosen: boolean; in?: number; out?: number; query: string }
export type Direction = 'literal' | 'documentary' | 'emotional' | 'cinematic' | 'graphic';
/** Everything after `items` came later and is optional, so projects saved before still open. */
export interface Scene {
  id: string; text: string; note: string; items: SceneItem[];
  start?: number; end?: number;                  // seconds in the voice-over
  timed?: 'measured' | 'estimated' | 'edited';   // where those seconds come from
  direction?: Direction; purpose?: string; shot?: string; metaphor?: string; design?: string; sfx?: string;
  camera?: boolean;                              // stays on the speaker
  locked?: boolean; rejected?: string[];         // ids that must not be proposed again
}
export interface Project { id: string; name: string; scenes: Scene[]; saved: boolean; updated: number; direction?: Direction }
