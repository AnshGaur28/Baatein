// The same rules as the server, to answer before anything is uploaded.
const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export const ACCEPT = Object.keys(TYPES)
  .map((extension) => `.${extension}`)
  .join(',');

// Windows names some types differently, so the extension decides.
export function checkFile(file) {
  const type = TYPES[file.name.split('.').pop().toLowerCase()];
  if (!type) return { error: 'You can send images, PDF, text, CSV, Word, Excel and ZIP files' };
  if (file.size === 0) return { error: `${file.name} is empty` };
  if (file.size > MAX_BYTES) return { error: `${file.name} is larger than 10 MB` };
  return { file: new File([file], file.name, { type }) };
}
