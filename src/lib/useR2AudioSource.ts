import { useEffect, useState } from 'react';
import { r2Storage } from './r2Client';

export function useR2AudioSource(storedUrl?: string | null, key?: string | null) {
  const source = r2Storage.audioSource(storedUrl, key);
  const [retryCount, setRetryCount] = useState(0);
  const [proxySource, setProxySource] = useState<string | null>(null);
  const [result, setResult] = useState<{ source: string; attempt: number; url?: string; error?: string } | null>(null);
  const isPrivate = r2Storage.isPrivateAudio(source);
  const retry = (preferProxy = false) => {
    setProxySource(preferProxy ? source : null);
    setRetryCount(count => count + 1);
  };

  useEffect(() => {
    if (!source || !isPrivate) return;
    const request = new AbortController();
    let objectUrl: string | undefined;
    r2Storage.resolvePrivateAudio(source, request.signal, proxySource === source).then(resolved => {
      if (request.signal.aborted) {
        if (resolved.temporary) URL.revokeObjectURL(resolved.url);
        return;
      }
      if (resolved.temporary) objectUrl = resolved.url;
      setResult({ source, attempt: retryCount, url: resolved.url });
    }).catch((error: unknown) => {
      if (!request.signal.aborted) {
        setResult({
          source, attempt: retryCount,
          error: error instanceof Error && error.message !== 'Failed to fetch'
            ? error.message : 'No se pudo conectar al servidor de audio.',
        });
      }
    });
    return () => {
      request.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [source, isPrivate, retryCount, proxySource]);

  if (!isPrivate) return { url: source || undefined, loading: false, error: undefined, retry };
  if (result?.source === source && result.attempt === retryCount) {
    return { url: result.url, loading: false, error: result.error, retry };
  }
  return { url: undefined, loading: true, error: undefined, retry };
}
