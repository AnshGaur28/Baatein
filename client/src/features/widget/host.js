// Talks to public/widget.js on the website around this frame.
let hostOrigin = null;

const post = (type, data, target) => window.parent.postMessage({ baatein: type, ...data }, target);

export const isFramed = window.parent !== window;

// Only an address on the list of the website is listened to and answered.
export function connectToHost(origins, handlers) {
  const onMessage = (event) => {
    if (event.source !== window.parent || !origins.includes(event.origin)) return;
    hostOrigin = event.origin;
    handlers[event.data?.baatein]?.(event.data);
  };
  window.addEventListener('message', onMessage);
  // Says nothing about anybody, so it may go to a page that is not known yet.
  post('ready', {}, '*');
  return () => window.removeEventListener('message', onMessage);
}

export function tellHost(type, data) {
  if (hostOrigin) post(type, data, hostOrigin);
}
