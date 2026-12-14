// Lossless optional transport codec. No dependency, no network, no executable payload.
// The canonical on-disk checkpoint and dirty-state policy remain unchanged.
import { gzipSync, gunzipSync } from 'node:zlib';
import { decodePortableCheckpoint, MAX_PORTABLE_CHECKPOINT_BYTES } from './portable-checkpoint.mjs';
export const MAX_BUNDLE_BYTES = MAX_PORTABLE_CHECKPOINT_BYTES + 65536;
export function readPortableBundle(input) {
  if (!Buffer.isBuffer(input) || input.length === 0 || input.length > MAX_BUNDLE_BYTES)
    throw Error('Invalid portable bundle size');
  const compressed = input[0] === 0x1f && input[1] === 0x8b;
  const bytes = compressed
    ? gunzipSync(input, { maxOutputLength: MAX_PORTABLE_CHECKPOINT_BYTES })
    : input;
  const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const body = decodePortableCheckpoint(raw);
  if (body.dirty) throw Error('Uncertain external effects; transfer refused');
  return { raw, body, format: compressed ? 'gzip' : 'json' };
}
export function writePortableBundle(raw, { gzip = false } = {}) {
  if (typeof raw !== 'string') throw Error('Expected checkpoint text');
  const bytes = Buffer.from(raw, 'utf8');
  const { format } = readPortableBundle(bytes);
  if (format !== 'json') throw Error('Expected JSON checkpoint');
  return gzip ? gzipSync(bytes, { level: 1 }) : bytes;
}
