import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { acceptSession, api, onSignedOut, refreshSession } from '../../lib/api';

export const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export const isStaff = (user) => user?.role === 'agent' || user?.role === 'admin';
export const homeOf = (user) => (isStaff(user) ? '/inbox' : '/chat');

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState({ status: 'loading', user: null, error: null });

  const setUser = useCallback((user) => setState({ status: 'ready', user, error: null }), []);

  const restore = useCallback(
    () =>
      refreshSession()
        .then(setUser)
        .catch((error) => setState({ status: 'error', user: null, error })),
    [setUser],
  );

  useEffect(() => {
    onSignedOut(() => {
      setUser(null);
      queryClient.clear();
    });
    restore();
  }, [restore, setUser, queryClient]);

  const value = useMemo(() => {
    const signIn = (session) => setUser(acceptSession(session));
    const forget = () => {
      acceptSession(null);
      setUser(null);
      queryClient.clear();
    };
    return {
      ...state,
      restore,
      setUser,
      signIn,
      async signOut({ everywhere = false } = {}) {
        await api.post(everywhere ? '/auth/logout-everywhere' : '/auth/logout');
        forget();
      },
    };
  }, [state, restore, setUser, queryClient]);

  return <AuthContext value={value}>{children}</AuthContext>;
}
