'use client';

import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import type { Outcome } from '@core/policy';
import { db, type Scan, type Spot } from './db';

/** Re-renders whenever the IndexedDB data behind the query changes. */
export function useLive<T>(query: () => Promise<T>, deps: unknown[] = []): T | undefined {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: setValue, error: (e) => console.error(e) });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

export interface SpotSummary extends Spot {
  scans: Scan[]; // newest first
  latest?: Scan;
  outcome?: Outcome;
  daysSince?: number;
}

export function useSpots(): SpotSummary[] | undefined {
  return useLive(async () => {
    const [spots, scans] = await Promise.all([db.spots.orderBy('createdAt').reverse().toArray(), db.scans.orderBy('createdAt').reverse().toArray()]);
    return spots.map((s) => {
      const own = scans.filter((x) => x.spotId === s.id);
      const latest = own[0];
      return {
        ...s,
        scans: own,
        latest,
        outcome: latest?.outcome,
        daysSince: latest ? Math.floor((Date.now() - latest.createdAt) / 86_400_000) : undefined,
      };
    });
  });
}

/** Days until a re-scan is due, by latest outcome. */
export const RESCAN_DAYS: Record<Outcome, number> = { see_a_doctor_soon: 14, monitor: 14, low_concern: 28, cant_tell: 3 };
