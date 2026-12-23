import type { Kind } from '../types';
/** External discovery only. These open the source's own search page; nothing is fetched from them or shown as a result here. */
export const LINKS: { name: string; kinds: Kind[]; url: (q: string) => string }[] = [
  { name: 'Freesound', kinds: ['sfx', 'music'], url: q => `https://freesound.org/search/?q=${q}` },
  { name: 'Pixabay', kinds: ['video', 'image', 'illustration', 'sfx', 'music'], url: q => `https://pixabay.com/images/search/${q}/` },
  { name: 'Pexels', kinds: ['video', 'image'], url: q => `https://www.pexels.com/search/videos/${q}/` },
  { name: 'Mixkit', kinds: ['video', 'sfx', 'music'], url: q => `https://mixkit.co/free-stock-video/${q.replace(/%20/g, '-').toLowerCase()}/` },
  { name: 'Coverr', kinds: ['video'], url: q => `https://coverr.co/s?q=${q}` },
  { name: 'Internet Archive', kinds: ['video', 'music'], url: q => `https://archive.org/search?query=${q}&and%5B%5D=mediatype%3A%22movies%22` },
  { name: 'Unsplash', kinds: ['image'], url: q => `https://unsplash.com/s/photos/${q.replace(/%20/g, '-')}` },
  { name: 'unDraw', kinds: ['illustration'], url: () => 'https://undraw.co/illustrations' },
  { name: 'Storyset', kinds: ['illustration', 'motion'], url: q => `https://storyset.com/search?q=${q}` },
  { name: 'ManyPixels', kinds: ['illustration'], url: () => 'https://www.manypixels.co/gallery' },
  { name: 'SVG Repo', kinds: ['icon', 'illustration'], url: q => `https://www.svgrepo.com/vectors/${q.replace(/%20/g, '-')}/` },
  { name: 'YouTube Audio Library', kinds: ['music', 'sfx'], url: () => 'https://studio.youtube.com/' },
  { name: 'LottieFiles', kinds: ['motion'], url: q => `https://lottiefiles.com/free-animations/${q.replace(/%20/g, '-')}` },
  { name: 'Lordicon', kinds: ['motion', 'icon'], url: () => 'https://lordicon.com/icons' },
];
