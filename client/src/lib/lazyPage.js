import { lazy } from 'react';
import { session } from './storage';

const RELOADED = 'app:reloaded';
const reloadedJustNow = () => Date.now() - Number(session.get(RELOADED)) < 60_000;

// A release replaces the code of every page. A tab that was open before it asks for
// code that is gone, and gets the new version by loading again. Only once, because
// the reason can be another one. Offline it stays, so messages that wait are kept.
export async function loadPage(load, reload = () => window.location.reload()) {
  try {
    return await load();
  } catch (error) {
    if (!navigator.onLine || reloadedJustNow()) throw error;
    session.set(RELOADED, String(Date.now()));
    // Without storage it could go on forever.
    if (!reloadedJustNow()) throw error;
    reload();
    return new Promise(() => {});
  }
}

export const lazyPage = (load, name) =>
  lazy(() => loadPage(load).then((module) => ({ default: module[name] })));
