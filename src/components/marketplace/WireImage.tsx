/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * WireImage Component
 * Renders external press and marketplace photos with automatic same-origin
 * Referer-preserving proxy fallback (/api/wireImage) when remote CDNs block hotlinking.
 */

import React, { useEffect, useState } from 'react';
import { getWireImageProxyUrl, sanitizeImageUrl } from '../../utils/urlSafety';

interface WireImageProps {
  src?: string | null;
  sourceUrl?: string | null;
  alt: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  fallback?: React.ReactNode;
  onFinalError?: () => void;
}

export const WireImage: React.FC<WireImageProps> = ({
  src,
  sourceUrl,
  alt,
  className = '',
  loading = 'lazy',
  fallback = null,
  onFinalError,
}) => {
  const safeDirect = sanitizeImageUrl(src);
  const proxyUrl = getWireImageProxyUrl(safeDirect, sourceUrl);
  const isLocalAsset = Boolean(
    safeDirect && (safeDirect.startsWith('/assets/') || safeDirect.startsWith('/src/assets/'))
  );
  const preferProxyImmediately = Boolean(
    safeDirect &&
      safeDirect.startsWith('http://') &&
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:'
  );

  const [useProxy, setUseProxy] = useState<boolean>(preferProxyImmediately);
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    setUseProxy(preferProxyImmediately);
    setFailed(false);
  }, [safeDirect, preferProxyImmediately]);

  if (!safeDirect || failed) {
    return <>{fallback}</>;
  }

  const activeSrc = useProxy && proxyUrl ? proxyUrl : safeDirect;

  const handleError = () => {
    if (!useProxy && !isLocalAsset && proxyUrl && proxyUrl !== safeDirect) {
      setUseProxy(true);
      return;
    }
    setFailed(true);
    onFinalError?.();
  };

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={loading}
      onError={handleError}
      className={className}
    />
  );
};
