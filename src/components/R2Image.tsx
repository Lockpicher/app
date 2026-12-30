import React, { useEffect, useState } from 'react';
import { r2Storage } from '../lib/r2Client';

export const R2Image: React.FC<React.ImgHTMLAttributes<HTMLImageElement> & { source?: string | null }> = ({ source, ...props }) => {
  const [resolvedSource, setResolvedSource] = useState<string | null>(null);

  useEffect(() => {
    if (!source) {
      setResolvedSource(null);
      return;
    }

    const privateUrl = r2Storage.getNativeThumbnailUrl(source);
    if (!privateUrl) {
      setResolvedSource(source);
      return;
    }

    const controller = new AbortController();
    let objectUrl: string | null = null;
    setResolvedSource(null);

    r2Storage.fetchNativeThumbnail(source, controller.signal)
      .then(blob => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setResolvedSource(objectUrl);
      })
      .catch(() => {
        if (!controller.signal.aborted) setResolvedSource(null);
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [source]);

  if (!source || !resolvedSource) return null;
  return <img {...props} src={resolvedSource} />;
};
