import { NextResponse } from 'next/server';
import { XMLParser } from 'fast-xml-parser';
import { unstable_cache } from 'next/cache';

const CACHE_HEADERS = {
  'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
};

const getCachedBggGames = unstable_cache(
  async (ids: string, light: boolean) => {
    const token = process.env.BGG_API_TOKEN;
    if (!token) {
      throw new Error('Server configuration error');
    }

    // Versions are only needed for box dimensions, which the card grid never
    // shows. The backfill asks for `light` data so weight/rating load fast.
    const response = await fetch(`https://boardgamegeek.com/xmlapi2/thing?id=${ids}&stats=1${light ? '' : '&versions=1'}`, {
      headers: {
        'Authorization': `Bearer ${token}`
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      throw new Error(`BGG Thing API responded with status: ${response.status}`);
    }

    const xmlData = await response.text();

    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "@_",
    });
    
    const parsed = parser.parse(xmlData);
    let items = parsed.items?.item;
    
    if (!items) return [];
    if (!Array.isArray(items)) items = [items];

    const formattedGames = items.map((game: any) => {
      const names = Array.isArray(game.name) ? game.name : [game.name];
      const primaryName = names.find((n: any) => n['@_type'] === 'primary') || names[0];

      const links = Array.isArray(game.link) ? game.link : (game.link ? [game.link] : []);
      const categories = links.filter((l:any) => l['@_type'] === 'boardgamecategory').map((l:any) => l['@_value']).slice(0, 3);
      const mechanics = links.filter((l:any) => l['@_type'] === 'boardgamemechanic').map((l:any) => l['@_value']).slice(0, 3);

      const isExpansion = game['@_type'] === 'boardgameexpansion';
      let baseGameId = null;
      if (isExpansion) {
        const inboundLink = links.find((l:any) => l['@_type'] === 'boardgameexpansion' && l['@_inbound'] === 'true');
        if (inboundLink) baseGameId = String(inboundLink['@_id']);
        else {
          const fallbackLink = links.find((l:any) => l['@_type'] === 'boardgameexpansion');
          if (fallbackLink) baseGameId = String(fallbackLink['@_id']);
        }
      }

      let bestPlayers = "";
      let communityAge = "";
      if (game.poll) {
        const polls = Array.isArray(game.poll) ? game.poll : [game.poll];
        const playerPoll = polls.find((p: any) => p['@_name'] === 'suggested_numplayers');
        
        // FIXED: Added ultra-defensive check before searching player votes
        if (playerPoll && playerPoll.results) {
          let maxBestVotes = 0;
          const resultsArr = Array.isArray(playerPoll.results) ? playerPoll.results : [playerPoll.results];
          resultsArr.forEach((r: any) => {
            if (!r || !r.result) return; // Skip if no result node exists
            const votes = Array.isArray(r.result) ? r.result : [r.result];
            
            // Added safe optional chaining (?.) to v
            const bestVote = votes.find((v: any) => v?.['@_value'] === 'Best');
            if (bestVote) {
              const numVotes = parseInt(bestVote['@_numvotes'] || '0');
              if (numVotes > maxBestVotes) {
                maxBestVotes = numVotes;
                bestPlayers = r['@_numplayers'];
              }
            }
          });
        }
        
        const agePoll = polls.find((p: any) => p['@_name'] === 'suggested_playerage');
        
        // FIXED: Added ultra-defensive check before searching age votes
        if (agePoll && agePoll.results && agePoll.results.result) {
            let maxVotes = 0;
            const votes = Array.isArray(agePoll.results.result) ? agePoll.results.result : [agePoll.results.result];
            votes.forEach((v: any) => {
              if (!v) return;
              const numVotes = parseInt(v['@_numvotes'] || '0');
              if (numVotes > maxVotes) { maxVotes = numVotes; communityAge = v['@_value']; }
            });
        }
      }

      const rawDesc = typeof game.description === 'object' ? game.description['#text'] || '' : game.description || '';
      const versions = !light && game.versions?.item
        ? (Array.isArray(game.versions.item) ? game.versions.item : [game.versions.item])
        : [];
      const versionDimensions = versions.find((version: any) => version.width || version.length || version.depth) || game;
      const readDimension = (name: 'width' | 'length' | 'depth') => {
        const value = versionDimensions[name]?.['@_value'] ?? versionDimensions[name]?.value ?? versionDimensions[name];
        const parsedValue = Number.parseFloat(String(value ?? ''));
        return Number.isFinite(parsedValue) ? parsedValue : null;
      };

      return {
        bggId: String(game['@_id']),
        name: primaryName?.['@_value'] || 'Unknown Game',
        image: game.image || game.thumbnail || '', 
        year: game.yearpublished?.['@_value'] || '',
        minPlayers: game.minplayers?.['@_value'] || '',
        maxPlayers: game.maxplayers?.['@_value'] || '',
        playTime: game.playingtime?.['@_value'] || '',
        minPlayTime: game.minplaytime?.['@_value'] || '',
        maxPlayTime: game.maxplaytime?.['@_value'] || '',
        minAge: game.minage?.['@_value'] || '',
        description: rawDesc,
        rating: game.statistics?.ratings?.average?.['@_value'] || '',
        ratingsCount: game.statistics?.ratings?.usersrated?.['@_value'] || '',
        rank: (() => {
          const ranks = game.statistics?.ratings?.ranks?.rank;
          const rankArr = Array.isArray(ranks) ? ranks : (ranks ? [ranks] : []);
          const overall = rankArr.find((r: any) => r?.['@_name'] === 'boardgame');
          return overall?.['@_value'] || '';
        })(),
        weight: game.statistics?.ratings?.averageweight?.['@_value'] || '0',
        categories,
        mechanics,
        bestPlayers,
        communityAge,
        dimensions: {
          width: readDimension('width'),
          length: readDimension('length'),
          depth: readDimension('depth'),
        },
        isExpansion,
        baseGameId
      };
    });

    return formattedGames;
  },
  ['bgg-thing'],
  { revalidate: 86400, tags: ['bgg'] }
);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const ids = searchParams.get('ids');
  const light = searchParams.get('light') === '1';

  if (!ids) {
    return NextResponse.json({ error: 'Missing game IDs' }, { status: 400 });
  }

  try {
    const formattedGames = await getCachedBggGames(ids, light);
    return NextResponse.json(formattedGames, { headers: CACHE_HEADERS });
  } catch (error) {
    console.error('BGG Live Details Proxy Error:', error);
    return NextResponse.json({ error: 'Failed to fetch live BGG statistics' }, { status: 500 });
  }
}