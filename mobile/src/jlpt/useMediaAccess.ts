import { useCallback, useLayoutEffect, useRef } from 'react';
import { useOfflineStatus } from '../offline/hooks';

/** Fetching an exam asset depends on connectivity, never on a sync job. */
export function useMediaAccess() {
  const { online } = useOfflineStatus();
  const connected = useRef(online);
  useLayoutEffect(() => {
    connected.current = online;
  }, [online]);
  const assertOnline = useCallback(() => {
    if (!connected.current)
      throw new Error('Conecte à internet para baixar esta mídia.');
  }, []);
  return { online, assertOnline };
}
