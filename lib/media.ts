const ALLOWED_MEDIA_HOSTS = new Set(["cf.geekdo-images.com"]);

// The image proxy fetches URLs from the server, so only known image hosts are
// allowed. Anything else could reach internal network addresses.
export function isAllowedMediaUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && ALLOWED_MEDIA_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}
