// Notifications of the operating system, for when the tab is in the background.
import { local } from '../../lib/storage';

const KEY = 'desktop-notifications';
const supported = 'Notification' in window;

export const desktopState = () => {
  if (!supported) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && local.get(KEY) === 'on' ? 'on' : 'off';
};

export async function turnOnDesktop() {
  if ((await Notification.requestPermission()) === 'granted') local.set(KEY, 'on');
  return desktopState();
}

export function turnOffDesktop() {
  local.set(KEY, null);
  return desktopState();
}

export function notifyDesktop({ title, body, conversationId, open }) {
  if (document.visibilityState === 'visible' || desktopState() !== 'on') return;
  try {
    // The tag replaces an earlier notification of the same conversation.
    const notification = new Notification(title, { body: body ?? '', tag: conversationId, icon: '/favicon.svg' });
    notification.onclick = () => {
      window.focus();
      open(conversationId);
      notification.close();
    };
  } catch {
    // Chrome on Android only allows them from a service worker.
  }
}
