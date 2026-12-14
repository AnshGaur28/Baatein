// Storage can be blocked by the browser, which must not break the app.
const wrap = (getStorage) => ({
  get(key) {
    try {
      return getStorage().getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      if (value) getStorage().setItem(key, value);
      else getStorage().removeItem(key);
    } catch {
      // Nothing is remembered then.
    }
  },
});

export const local = wrap(() => window.localStorage);
export const session = wrap(() => window.sessionStorage);

// What somebody typed before signing in, and where they wanted to go.
export const DRAFT = 'chat:draft';
export const NEXT = 'chat:next';
