import { NextResponse } from 'next/server';
import { XMLParser } from 'fast-xml-parser';
import { unstable_cache } from 'next/cache';

const CACHE_HEADERS = {
  'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
};

const getCachedBggImages = unstable_cache(
  async (id: string) => {
    const token = process.env.BGG_API_TOKEN;
    if (!token) {
      throw new Error('Server configuration error');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      // The old api.geekdo.com images endpoint is gone; the XML API returns the
      // cover plus one image per version when versions=1 is requested.
      const response = await fetch(`https://boardgamegeek.com/xmlapi2/thing?id=${encodeURIComponent(id)}&versions=1`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'User-Agent': 'BoardgameTracker/1.0',
        },
        cache: 'no-store',
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`BGG API responded with status: ${response.status}`);
      }

      const parsed = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" }).parse(await response.text());
      const items = parsed.items?.item;
      const item = Array.isArray(items) ? items[0] : items;
      const versions = item?.versions?.item;
      const versionList = Array.isArray(versions) ? versions : versions ? [versions] : [];

      return Array.from(
        new Set(
          [item?.image, ...versionList.map((version: { image?: unknown }) => version?.image)]
            .map((url) => (typeof url === 'string' ? url.trim() : ''))
            .filter((url) => url.length > 0)
        )
      ).slice(0, 12);
    } finally {
      clearTimeout(timeout);
    }
  },
  ['bgg-images'],
  { revalidate: 86400, tags: ['bgg'] }
);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: 'Missing game ID' }, { status: 400 });
  }

  try {
    const urls = await getCachedBggImages(id);
    return NextResponse.json(urls, { headers: CACHE_HEADERS });
  } catch (error) {
    console.error('BGG Gallery Proxy Error:', error);
    return NextResponse.json([]);
  }
}
