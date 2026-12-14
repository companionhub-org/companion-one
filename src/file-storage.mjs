import {
  mkdirSync,
  openSync,
  writeFileSync,
  readFileSync,
  fsyncSync,
  closeSync,
  renameSync,
  unlinkSync,
  statSync,
  existsSync,
} from 'node:fs';
import { resolve, join } from 'node:path';
import { randomUUID } from 'node:crypto';
// Node-only storage backend for the existing two-slot checkpoint journal.
// Dedicated directory, one writer at a time. No networking and no arbitrary file names.
export class FileStorage {
  constructor(directory) {
    this.directory = resolve(directory);
    mkdirSync(this.directory, { recursive: true, mode: 0o700 });
    this.lock = join(this.directory, '.one-writer.lock');
    this.closed = false;
    const fd = openSync(this.lock, 'wx', 0o600);
    try {
      writeFileSync(fd, String(process.pid));
      fsyncSync(fd);
    } catch (e) {
      try {
        unlinkSync(this.lock);
      } catch {}
      throw e;
    } finally {
      closeSync(fd);
    }
  }
  path(key) {
    if (this.closed) throw Error('Storage closed');
    if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]+:[01]$/.test(key))
      throw Error('Invalid checkpoint key');
    return join(this.directory, key.replace(':', '-') + '.json');
  }
  getItem(key) {
    const path = this.path(key);
    try {
      if (statSync(path).size > 8_000_000) throw Error('Checkpoint file too large');
      return readFileSync(path, 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  }
  setItem(key, value) {
    const path = this.path(key),
      tmp = join(this.directory, '.' + randomUUID() + '.tmp');
    if (typeof value !== 'string' || Buffer.byteLength(value) > 8_000_000)
      throw Error('Invalid checkpoint size');
    let fd;
    try {
      fd = openSync(tmp, 'wx', 0o600);
      writeFileSync(fd, value, 'utf8');
      fsyncSync(fd);
      closeSync(fd);
      fd = undefined;
      renameSync(tmp, path);
      this.syncDirectory();
    } finally {
      if (fd !== undefined) closeSync(fd);
      if (existsSync(tmp)) unlinkSync(tmp);
    }
  }
  removeItem(key) {
    try {
      unlinkSync(this.path(key));
      this.syncDirectory();
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
  syncDirectory() {
    // Directory fsync is available on Unix; Windows may not support opening a directory.
    if (process.platform === 'win32') return;
    const fd = openSync(this.directory, 'r');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  }
  hasCheckpoints(key) {
    return [0, 1].some((i) => existsSync(this.path(`${key}:${i}`)));
  }
  close() {
    if (this.closed) return;
    unlinkSync(this.lock);
    this.closed = true;
  }
}
