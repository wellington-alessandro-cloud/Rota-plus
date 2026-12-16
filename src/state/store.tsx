// Estado global local-first: tudo fica no celular (AsyncStorage),
// sem backend, sem login e sem sincronização nesta versão.

import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { emptyState } from '../domain/operation';
import type { AppState, Coordinates } from '../domain/types';

const STORAGE_KEY = 'rota-plus-v1';

interface StoreValue {
  state: AppState;
  loaded: boolean;
  /** Localização atual do entregador (quando autorizada). */
  location?: Coordinates;
  setLocation: (coords?: Coordinates) => void;
  update: (fn: (state: AppState) => AppState) => void;
  resetAll: () => void;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(emptyState);
  const [loaded, setLoaded] = useState(false);
  const [location, setLocation] = useState<Coordinates | undefined>(undefined);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw: string | null) => {
        if (cancelled) return;
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as AppState;
            if (parsed && parsed.profile && Array.isArray(parsed.operations)) {
              setState({ ...emptyState(), ...parsed });
            }
          } catch {
            // Dados corrompidos: começa limpo em vez de travar o app.
          }
        }
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => undefined);
    }, 250);
  }, [state, loaded]);

  const update = useCallback((fn: (state: AppState) => AppState) => {
    setState((prev) => fn(prev));
  }, []);

  const resetAll = useCallback(() => {
    setState(emptyState());
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => undefined);
  }, []);

  const value = useMemo<StoreValue>(
    () => ({ state, loaded, location, setLocation, update, resetAll }),
    [state, loaded, location, update, resetAll],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore precisa estar dentro de StoreProvider');
  return ctx;
}
