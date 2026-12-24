import { useEffect, useState } from 'react';
import { r2Storage } from './r2Client';

export function useR2AudioSource(source?: string | null) {
  const [result, setResult] = useState<{ source: string; url: string | null } | null>(null);
  const isPrivate = Boolean(source && r2Storage.isPrivateAudio(source));

  useEffect(() => {
    if (!source || !isPrivate) return;
    const request = new AbortController();
    let url: string | undefined;
    r2Storage.fetchPrivateAudio(source, request.signal).then(blob => {
      if (request.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setResult({ source, url });
    }).catch(() => {
      if (!request.signal.aborted) setResult({ source, url: null });
    });
    return () => {
      request.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [source, isPrivate]);

  if (!isPrivate) return { url: source || undefined, loading: false, error: false };
  if (result?.source === source && result) return { url: result.url || undefined, loading: false, error: !result.url };
  return { url: undefined, loading: true, error: false };
}
