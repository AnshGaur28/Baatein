import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { homeOf, useAuth } from './AuthContext';
import { NEXT, session } from '../../lib/storage';

// Where to go after signing in. Survives the trip to Google or X.
const destination = (user) => {
  const next = session.get(NEXT);
  return next?.startsWith('/') && !next.startsWith('//') ? next : homeOf(user);
};

export function SignedOutOnly() {
  const { user } = useAuth();
  return user ? <SignedIn user={user} /> : <Outlet />;
}

export function SignedIn({ user }) {
  const to = destination(user);
  useEffect(() => session.set(NEXT, null), []);
  return <Navigate to={to} replace />;
}

export function RequireRole({ roles }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!user) return <AskToSignIn path={pathname} />;
  return roles.includes(user.role) ? <Outlet /> : <Navigate to={homeOf(user)} replace />;
}

function AskToSignIn({ path }) {
  useEffect(() => session.set(NEXT, path), [path]);
  return <Navigate to="/login" replace />;
}
