import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

/** Retry failures, with bounded backoff; a successful idle account has no timer. */
export function useSyncRetry({
  online,
  ready,
  syncing,
  failed,
  successAt,
  retry,
}: {
  online: boolean;
  ready: boolean;
  syncing: boolean;
  failed: boolean;
  successAt: number | null;
  retry: () => Promise<void>;
}) {
  const [foreground, setForeground] = useState(
    AppState.currentState !== 'background',
  );
  const failures = useRef(0);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (successAt !== null) failures.current = 0;
  }, [successAt]);
  const retryRef = useRef(retry);
  useLayoutEffect(() => {
    retryRef.current = retry;
  });
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active' || state === 'background')
        setForeground(state === 'active');
    });
    return () => listener.remove();
  }, []);
  useEffect(() => {
    if (!failed) return;
    if (!online || !ready || !foreground || syncing) return;
    const timer = setTimeout(
      () => {
        failures.current += 1;
        void retryRef
          .current()
          .catch(() => {})
          .finally(() => setAttempt((value) => value + 1));
      },
      Math.min(30_000, 2_000 * 2 ** Math.min(failures.current, 4)),
    );
    return () => clearTimeout(timer);
  }, [online, ready, foreground, syncing, failed, attempt]);
}
