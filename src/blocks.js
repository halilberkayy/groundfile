// Marker blocks let groundfile refresh its own section while leaving human-written text alone.
import { createHash } from 'node:crypto';

const START = /<!-- groundfile:start(?: hash=([a-f0-9]+))? -->\n?/;
const END = /\n?<!-- groundfile:end -->/;

export const hashOf = (body) => createHash('sha256').update(body).digest('hex').slice(0, 12);

export function wrap(body) {
  return `<!-- groundfile:start hash=${hashOf(body)} -->\n${body}\n<!-- groundfile:end -->`;
}

/** Returns { body, hash, edited } for an existing block, or null when the file has none. */
export function readBlock(text) {
  const s = text.match(START);
  if (!s) return null;
  const from = s.index + s[0].length;
  const e = text.slice(from).match(END);
  if (!e) return null;
  const body = text.slice(from, from + e.index);
  return { body, hash: s[1] || null, edited: s[1] ? hashOf(body) !== s[1] : false };
}

/**
 * Puts the block into `existing` text: replaces an old block in place, otherwise
 * inserts it at the top (after front matter / a leading import line) or appends.
 */
export function upsert(existing, body, { position = 'top' } = {}) {
  const block = wrap(body);
  if (existing == null || existing.trim() === '') return `${block}\n`;
  const s = existing.match(START);
  if (s) {
    const from = s.index;
    const rest = existing.slice(from + s[0].length);
    const e = rest.match(END);
    if (e) return existing.slice(0, from) + block + rest.slice(e.index + e[0].length);
  }
  if (position === 'bottom') return `${existing.replace(/\s*$/, '')}\n\n${block}\n`;
  return `${block}\n\n${existing}`;
}
