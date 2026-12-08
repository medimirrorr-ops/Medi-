'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { loadModel, modelErrorMessage, type FullMeta } from '@/lib/model';

type State =
  | { status: 'loading'; meta: null; error: null }
  | { status: 'ready'; meta: FullMeta; error: null }
  | { status: 'error'; meta: null; error: string };

const Ctx = createContext<State>({ status: 'loading', meta: null, error: null });

export function ModelProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading', meta: null, error: null });
  useEffect(() => {
    loadModel()
      .then((meta) => setState({ status: 'ready', meta, error: null }))
      .catch((e: Error) => setState({ status: 'error', meta: null, error: modelErrorMessage(e.message) }));
  }, []);
  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export const useModel = () => useContext(Ctx);
