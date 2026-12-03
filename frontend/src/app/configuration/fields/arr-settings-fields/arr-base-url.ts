export async function suggestArrBaseUrl(): Promise<string> {
  const appBase = new URL(document.baseURI);
  const fallback = (appBase.origin + appBase.pathname).replace(/\/+$/, '');

  try {
    const response = await fetch(new URL('arr-defaults.json', appBase), {
      signal: AbortSignal.timeout(2000),
    });

    if (!response.ok) return fallback;
    const { baseUrl } = (await response.json()) as { baseUrl?: string };

    if (typeof baseUrl !== 'string') return fallback;
    const address = new URL(baseUrl);

    return address.protocol === 'http:' || address.protocol === 'https:' ? baseUrl : fallback;
  } catch {
    return fallback;
  }
}
