import { createContext, useContext } from 'react';

// True while the app lock screen is covering the app. Its own tiny module so
// low-level pieces (sheets) can hide themselves without importing the lock gate.
export const LockedCtx = createContext(false);
export const useAppLocked = () => useContext(LockedCtx);
