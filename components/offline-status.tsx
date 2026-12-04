'use client';

import { useOnlineStatus } from '@/lib/use-online-status';

export function OfflineStatus() {
  const online = useOnlineStatus();
  return !online ? <p role="status" className="app-card p-3 text-sm">Offline. Reconnect to refresh or save.</p> : null;
}
