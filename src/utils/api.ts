export async function safeFetchJson<T>(
  url: string,
  init?: RequestInit,
  retries = 2
): Promise<T> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, init);
      const rawText = await res.text();
      const trimmed = rawText.trim();

      let parsed: unknown = null;
      let isJson = false;
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          parsed = JSON.parse(trimmed);
          isJson = true;
        } catch {
          isJson = false;
        }
      }

      if (!isJson) {
        const transientProxy =
          res.status === 404 ||
          res.status === 502 ||
          res.status === 503 ||
          res.status === 504 ||
          trimmed.toLowerCase().includes('the page c') ||
          trimmed.startsWith('<');

        if (transientProxy && attempt < retries) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }

        throw new Error(
          res.status === 404 || trimmed.toLowerCase().includes('the page c')
            ? 'Market API endpoint is warming up or unreachable. Click Retry in a moment.'
            : `Market service returned an unexpected response (HTTP ${res.status}).`
        );
      }

      if (!res.ok) {
        const errMsg =
          typeof (parsed as { error?: unknown })?.error === 'string'
            ? (parsed as { error: string }).error
            : `Request failed (HTTP ${res.status})`;

        if (res.status >= 502 && attempt < retries) {
          lastError = new Error(errMsg);
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        throw new Error(errMsg);
      }

      return parsed as T;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Network request failed');
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        continue;
      }
    }
  }

  throw lastError ?? new Error('Unable to reach market data service.');
}
