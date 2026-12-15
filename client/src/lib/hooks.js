import { useEffect, useState, useSyncExternalStore } from 'react';

// The chat bubble can be closed while the tab it is in is visible.
let onScreen = true;
const changed = new EventTarget();
export function setOnScreen(value) {
  onScreen = value;
  changed.dispatchEvent(new Event('change'));
}

const subscribeToVisibility = (listener) => {
  document.addEventListener('visibilitychange', listener);
  changed.addEventListener('change', listener);
  return () => {
    document.removeEventListener('visibilitychange', listener);
    changed.removeEventListener('change', listener);
  };
};
export const isPageVisible = () => onScreen && document.visibilityState === 'visible';
export const usePageVisible = () => useSyncExternalStore(subscribeToVisibility, isPageVisible);

export function useDebounced(value, delay = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

export function usePageTitle(title) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
