import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { apolloClient } from '../graphql/client';
import {
  ViewerBootstrapDocument,
  type ViewerBootstrapQuery,
} from '../graphql/generated/graphql';
import { signInWithOidc } from './oidc';
import {
  clearAuthTokens,
  getStoredAuthTokens,
  storeAuthTokens,
} from './tokenStorage';
import { watchSessionExpiry } from './session';
import type { SocialProvider } from './types';

interface AuthState {
  bootstrap: ViewerBootstrapQuery | null;
  error: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  signIn: (provider?: SocialProvider) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

async function loadBootstrap(): Promise<ViewerBootstrapQuery> {
  const result = await apolloClient.query({
    query: ViewerBootstrapDocument,
    fetchPolicy: 'network-only',
  });

  return result.data;
}

export function AuthProvider({ children }: React.PropsWithChildren) {
  const [bootstrap, setBootstrap] = useState<ViewerBootstrapQuery | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const unsubscribe = watchSessionExpiry(() => {
      setBootstrap(null);
      setError('Your session has expired. Please sign in again.');
      void apolloClient.clearStore();
    });

    async function restoreSession() {
      try {
        const tokens = await getStoredAuthTokens();
        if (tokens) {
          const data = await loadBootstrap();
          if (isMounted) {
            setBootstrap(data);
          }
        }
      } catch {
        if (isMounted)
          setError(
            (previous) =>
              previous ??
              'Could not restore your session. Please sign in again.'
          );
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    restoreSession();

    return () => {
      unsubscribe();
      isMounted = false;
    };
  }, []);

  const signIn = useCallback(async (provider?: SocialProvider) => {
    setIsLoading(true);
    setError(null);
    try {
      const tokens = await signInWithOidc(provider);
      await storeAuthTokens(tokens);
      const data = await loadBootstrap();
      setBootstrap(data);
    } catch (err) {
      await clearAuthTokens();
      setBootstrap(null);
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    setIsLoading(true);
    try {
      await clearAuthTokens();
      await apolloClient.clearStore();
      setBootstrap(null);
      setError(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      bootstrap,
      error,
      isAuthenticated: !!bootstrap?.me,
      isLoading,
      signIn,
      signOut,
    }),
    [bootstrap, error, isLoading, signIn, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }

  return context;
}
