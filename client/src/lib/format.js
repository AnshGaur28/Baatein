const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const fullMoment = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const daysAgo = (date) => Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);

export const formatTime = (value) => time.format(new Date(value));
export const formatDate = (value) => fullDate.format(new Date(value));
export const formatMoment = (value) => fullMoment.format(new Date(value));
export const formatShortDate = (value) => shortDate.format(new Date(value));

// For days without a time, like 2027-01-31. They are the same day everywhere.
export const formatPlainDate = (day) => fullDate.format(new Date(`${day}T00:00`));

export function formatDay(value) {
  const date = new Date(value);
  return ['Today', 'Yesterday'][daysAgo(date)] ?? day.format(date);
}

// For lists: the time today, the date before that.
export function formatWhen(value) {
  const date = new Date(value);
  const age = daysAgo(date);
  if (age === 0) return time.format(date);
  return age === 1 ? 'Yesterday' : shortDate.format(date);
}

export function formatDuration(seconds) {
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  if (seconds < 172_800) return `${(seconds / 3600).toFixed(1).replace(/\.0$/, '')} h`;
  return `${Math.round(seconds / 86_400)} days`;
}

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
