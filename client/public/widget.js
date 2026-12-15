// The chat bubble. Other websites load this file, so it stays small and has no
// dependencies. The chat itself is a page of ours in a frame, opened when needed.
//
//   <script async src="https://this-server/widget.js" data-website="KEY"></script>
//
//   window.Baatein = window.Baatein || [];
//   Baatein.push(['open']);                or close, or hide and show for the bubble itself
//   Baatein.push(['setUser', identity]);   signed by the server of the website, null after signing out
//   Baatein.push(['on', 'message', ({ from, text }) => {}]);
(function () {
  const script = document.currentScript;
  const website = script?.dataset.website;
  const calls = window.Baatein ?? [];
  // Already here, for example because the script is on the page twice.
  if (!Array.isArray(calls)) return;
  if (!website) {
    console.warn('Baatein: the script needs data-website with the key of this website');
    return;
  }

  const server = new URL(script.src).origin;
  const storageKey = `baatein:${website}`;
  const listeners = { message: [], unread: [] };
  let identity = null;
  let opened = false;
  let hidden = false;
  let parts = null; // { host, root, button, badge, frame }, once the settings have arrived
  let frameReady = false;

  // Kept here and not in the frame, because browsers empty the storage of frames
  // from other websites sooner.
  const storage = {
    read() {
      try {
        return JSON.parse(localStorage.getItem(storageKey));
      } catch {
        return null;
      }
    },
    write(value) {
      try {
        if (value) localStorage.setItem(storageKey, JSON.stringify(value));
        else localStorage.removeItem(storageKey);
      } catch {
        // Storage is blocked. The chat then ends with this page.
      }
    },
  };

  // The chat of a signed-in person is only for while they are signed in.
  const usableToken = () => {
    const saved = storage.read();
    return saved && (identity || !saved.identified) ? saved.token : undefined;
  };
  // What follows the path can be private, so it is left out.
  const page = () => ({ url: location.origin + location.pathname, title: document.title.slice(0, 200) });
  const tellFrame = (type, data) => {
    if (frameReady) parts.frame.contentWindow.postMessage({ baatein: type, ...data }, server);
  };
  const startChat = () =>
    tellFrame('start', { token: usableToken(), identity: identity ?? undefined, page: page(), open: opened });

  function loadFrame() {
    if (parts && !parts.frame.src) parts.frame.src = `${server}/widget?key=${encodeURIComponent(website)}`;
  }

  function show(open) {
    if (open === opened) return;
    opened = open;
    if (!parts) return;
    const { root, button, frame } = parts;
    if (open) loadFrame();
    root.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Close chat' : 'Open chat');
    tellFrame('visible', { open, page: page() });
    if (open) frame.focus();
    else button.focus();
  }

  function hide(value) {
    if (value) show(false);
    hidden = value;
    if (parts) parts.host.style.display = hidden ? 'none' : '';
  }

  function showUnread(count) {
    parts.badge.textContent = count > 9 ? '9+' : count;
    parts.badge.hidden = count === 0;
  }

  const api = {
    open() {
      hide(false);
      show(true);
    },
    close: () => show(false),
    hide: () => hide(true),
    show: () => hide(false),
    setUser(value) {
      const next = value || null;
      // Also when nobody was signed in on this page: their login may have ended before.
      if (!next && storage.read()?.identified) storage.write(null);
      if (next === identity) return;
      identity = next;
      if (usableToken()) loadFrame();
      startChat();
    },
    on: (event, listener) => listeners[event]?.push(listener),
    push: (...items) => items.forEach(([name, ...values]) => api[name]?.(...values)),
  };

  const fromFrame = {
    ready() {
      frameReady = true;
      startChat();
    },
    session({ token, identified }) {
      storage.write(token ? { token, identified } : null);
      if (!token) showUnread(0);
    },
    close: api.close,
    unread({ count }) {
      showUnread(count);
      listeners.unread.forEach((listener) => listener({ count }));
    },
    message({ from, text }) {
      listeners.message.forEach((listener) => listener({ from, text }));
    },
  };
  window.addEventListener('message', (event) => {
    if (event.origin !== server || !parts || event.source !== parts.frame.contentWindow) return;
    const type = event.data?.baatein;
    if (Object.hasOwn(fromFrame, type)) fromFrame[type](event.data);
  });

  // Black or white, whichever is easier to read. The same as lib/colour.js.
  function textOn(colour) {
    const [red, green, blue] = [1, 3, 5]
      .map((start) => parseInt(colour.slice(start, start + 2), 16) / 255)
      .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? '#000000' : '#ffffff';
  }

  const styles = ({ colour, position }) => `
    :host { all: initial; }
    button {
      position: fixed; ${position}: 20px; bottom: 20px; z-index: 2147483000;
      width: 56px; height: 56px; padding: 0; border: 0; border-radius: 50%;
      display: grid; place-items: center; cursor: pointer;
      background: ${colour}; color: ${textOn(colour)};
      box-shadow: 0 2px 6px rgb(0 0 0 / .2), 0 8px 24px rgb(0 0 0 / .2);
      transition: transform .15s;
    }
    button:hover { transform: scale(1.05); }
    button:focus-visible { outline: 3px solid ${colour}; outline-offset: 3px; }
    svg { width: 26px; height: 26px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .shown-open, .open .shown-closed { display: none; }
    .open .shown-open { display: block; }
    .badge {
      position: absolute; top: -4px; right: -4px; box-sizing: border-box; min-width: 22px; height: 22px; padding: 0 6px;
      border: 2px solid #fff; border-radius: 11px; background: #c62828; color: #fff;
      font: 700 12px/18px system-ui, sans-serif; text-align: center;
    }
    .badge[hidden], .open .badge { display: none; }
    iframe {
      position: fixed; ${position}: 20px; bottom: 88px; z-index: 2147483000; display: none;
      width: 384px; height: min(640px, calc(100vh - 108px)); border: 0; border-radius: 16px;
      background: #eef2ef; color-scheme: light; box-shadow: 0 8px 40px rgb(0 0 0 / .25);
    }
    .open iframe { display: block; }
    @media (max-width: 480px) {
      iframe { inset: 0; width: 100%; height: 100%; border-radius: 0; }
      .open button { display: none; }
    }
    @media (prefers-reduced-motion: reduce) { button { transition: none; } }
  `;

  function draw(settings) {
    const host = document.createElement('div');
    // Apart from the page, so neither can change how the other looks.
    const shadow = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(styles(settings));
    shadow.adoptedStyleSheets = [sheet];
    shadow.innerHTML = `
      <div>
        <iframe allow="autoplay"></iframe>
        <button type="button" aria-label="Open chat" aria-expanded="false">
          <svg class="shown-closed" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-12.1 7.5L3 21l2-5.9A8.4 8.4 0 1 1 21 11.5z"/></svg>
          <svg class="shown-open" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          <span class="badge" role="status" hidden></span>
        </button>
      </div>`;
    const root = shadow.firstElementChild;
    const [frame, button, badge] = ['iframe', 'button', '.badge'].map((selector) => root.querySelector(selector));
    frame.title = `Chat with ${settings.name}`;
    button.addEventListener('click', () => show(!opened));
    document.body.append(host);
    parts = { host, root, frame, button, badge };
    hide(hidden);
  }

  api.push(...calls);
  window.Baatein = api;

  fetch(`${server}/api/v1/widget/${encodeURIComponent(website)}`)
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`status ${response.status}`))))
    .then((settings) => {
      draw(settings);
      // Links in our emails end like this.
      const open = opened || location.hash === '#baatein';
      opened = false;
      if (open) api.open();
      // Answers that came in the meantime are shown on the bubble.
      else if (usableToken()) loadFrame();
    })
    .catch((error) => {
      console.warn(`Baatein: no chat here. Is ${location.origin} on the list of this website in Baatein?`, error);
    });
})();
