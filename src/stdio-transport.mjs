import { spawn } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import { MAX_FRAME, requestEnvelope, responseEnvelope } from './protocol.mjs';
// One in-flight RPC. Trusted local child only; no shell or network listener.
// Separate startup budget: launching Python under load can take longer than an ordinary RPC.
export class StdioTransport {
  constructor(command, args = [], options = {}) {
    const timeout = options.timeout ?? 5000,
      startupTimeout = options.startupTimeout ?? options.timeout ?? 15000;
    if (![timeout, startupTimeout].every((x) => Number.isSafeInteger(x) && x > 0 && x <= 120000))
      throw Error('Invalid transport timeout');
    this.child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], shell: false });
    this.timeout = timeout;
    this.startupTimeout = startupTimeout;
    this.sequence = 0;
    this.pending = null;
    this.dead = false;
    this.buffer = '';
    this.decoder = new StringDecoder('utf8');
    this.stderr = '';
    this.killTimer = null;
    this.child.stderr.on('data', (b) => {
      this.stderr = (this.stderr + b.toString()).slice(-2000);
    });
    this.child.stdout.on('data', (b) => {
      if (this.dead) return;
      this.buffer += this.decoder.write(b);
      let end;
      while ((end = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, end);
        this.buffer = this.buffer.slice(end + 1);
        if (Buffer.byteLength(line) > MAX_FRAME || !this.pending) {
          this.abort('Unexpected or oversized reply');
          return;
        }
        try {
          const value = responseEnvelope(JSON.parse(line), this.pending.id);
          const p = this.pending;
          this.pending = null;
          clearTimeout(p.timer);
          p.resolve(value);
        } catch (e) {
          this.abort(e.message);
          return;
        }
      }
      if (Buffer.byteLength(this.buffer) > MAX_FRAME) this.abort('Oversized frame');
    });
    this.child.on('error', (e) => this.abort(e.message));
    this.child.on('exit', () => {
      clearTimeout(this.killTimer);
      this.abort('Device disconnected');
    });
    this.child.stdin.on('error', (e) => this.abort(e.message));
    this.child.stdout.on('error', (e) => this.abort(e.message));
  }
  call(method, params = {}) {
    if (this.dead || this.pending) return Promise.reject(Error('Transport unavailable or busy'));
    let line;
    const id = ++this.sequence;
    try {
      line = JSON.stringify(requestEnvelope(id, method, params)) + '\n';
    } catch (e) {
      return Promise.reject(e);
    }
    if (Buffer.byteLength(line) > MAX_FRAME) return Promise.reject(Error('Request too large'));
    return new Promise((resolve, reject) => {
      this.pending = {
        id,
        resolve,
        reject,
        timer: setTimeout(
          () => this.abort(`Device timeout (${method})`),
          method === 'hello' ? this.startupTimeout : this.timeout,
        ),
      };
      try {
        this.child.stdin.write(line, (e) => {
          if (e) this.abort(e.message);
        });
      } catch (e) {
        this.abort(e.message);
      }
    });
  }
  abort(reason = 'Transport closed') {
    if (this.dead) return;
    this.dead = true;
    this.reason = reason;
    const p = this.pending;
    this.pending = null;
    if (p) {
      clearTimeout(p.timer);
      p.reject(Error(reason));
    }
    this.child.stdin.destroy();
    if (this.child.exitCode === null && this.child.signalCode === null && this.child.pid) {
      this.child.kill();
      this.killTimer = setTimeout(() => {
        if (this.child.exitCode === null && this.child.signalCode === null)
          this.child.kill('SIGKILL');
      }, 1000);
      this.killTimer.unref();
    }
  }
  close() {
    this.abort();
  }
}
