import { expect, it } from 'vitest';
import { mapOpenverse, openverseUrl } from '../src/providers/openverse';
const none = { provider: '', orientation: '', size: '', duration: '', color: '', style: '', license: '', ext: '', sort: 'relevance' } as Parameters<typeof openverseUrl>[3];
it('asks for effects by length, because Openverse rarely gives them a category', () => { const u = new URL(openverseUrl('sfx', 'door knock', 1, none, true)).searchParams; expect(u.get('category')).toBeNull(); expect(u.get('length')).toBe('shortest,short'); expect(u.get('license')).toBe('cc0,pdm,by'); });
it('never calls a Freesound preview an original', () => { const a = mapOpenverse({ id: '1', title: 'x', url: 'https://cdn.freesound.org/x.mp3', foreign_landing_url: 'https://freesound.org/s/1', license: 'cc0', source: 'freesound', duration: 5915 }, 'sfx'); expect(a).toMatchObject({ previewIs: 'preview', variants: [], duration: 5.915 }); });
