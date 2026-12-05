import React, { createContext, useContext } from 'react';

export type Mode = 'photos' | 'files' | 'audio' | 'apps' | 'phone';

const Ctx = createContext<Mode>('photos');

export function ModeProvider({ mode, children }: { mode: Mode; children: React.ReactNode }) {
  return <Ctx.Provider value={mode}>{children}</Ctx.Provider>;
}

export const useMode = () => useContext(Ctx);
