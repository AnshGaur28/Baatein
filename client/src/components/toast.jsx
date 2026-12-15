import { useSyncExternalStore } from 'react';
import { X } from 'lucide-react';

let toasts = [];
let nextId = 1;
const listeners = new Set();
const set = (next) => {
  toasts = next;
  listeners.forEach((listener) => listener());
};
const dismiss = (id) => set(toasts.filter((toast) => toast.id !== id));

export function showToast(message, { error = false } = {}) {
  const id = nextId++;
  set([...toasts.slice(-2), { id, message, error }]);
  setTimeout(() => dismiss(id), error ? 8000 : 4000);
}
export const showError = (error) => showToast(error.message, { error: true });

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function Toasts() {
  const items = useSyncExternalStore(subscribe, () => toasts);
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 top-16 z-50 flex flex-col items-center gap-2 sm:left-auto sm:items-end"
    >
      {items.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex max-w-sm items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${
            toast.error ? 'bg-danger-soft text-danger' : 'bg-ink text-surface'
          }`}
        >
          {toast.message}
          <button type="button" aria-label="Dismiss" onClick={() => dismiss(toast.id)}>
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
