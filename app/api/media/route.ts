import { NextResponse } from 'next/server';
import { isAllowedMediaUrl } from '@/lib/media';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const imageUrl = searchParams.get('url');

  if (!imageUrl) {
    return new NextResponse('Missing image URL parameter', { status: 400 });
  }

  if (!isAllowedMediaUrl(imageUrl)) {
    return new NextResponse('Image URL is not allowed', { status: 400 });
  }

  try {
    const response = await fetch(imageUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch remote asset: ${response.status}`);
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.startsWith('image/')) {
      return new NextResponse('Remote asset is not an image', { status: 415 });
    }

    const blob = await response.blob();

    // Return the image byte array stream with long-term browser caching headers
    return new NextResponse(blob, {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=2592000, s-maxage=2592000, stale-while-revalidate=86400',
      },
    });
  } catch (error) {
    console.error('Image Proxy Compiling Fault:', error);
    return new NextResponse('Failed to optimize image stream', { status: 500 });
  }
}
