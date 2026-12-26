/* Runs FPP's own WLED effects in the browser. Nothing here talks to the player. */
(function (root) {
  'use strict';
  let module = null;
  const strings = (mem, at) => { const u = new Uint8Array(mem.buffer); let e = at; while (u[e]) e++; return new TextDecoder().decode(u.slice(at, e)); };
  function instance() {
    let mem = null;
    const wasi = {
      clock_time_get: (id, prec, out) => { new DataView(mem.buffer).setBigUint64(out, BigInt(Date.now()) * 1000000n, true); return 0; },
      fd_write: (fd, iov, n, out) => { const d = new DataView(mem.buffer); let t = 0; for (let i = 0; i < n; i++) t += d.getUint32(iov + i * 8 + 4, true); d.setUint32(out, t, true); return 0; },
      fd_seek: () => 0, fd_close: () => 0
    };
    const e = new WebAssembly.Instance(module, { wasi_snapshot_preview1: wasi }).exports;
    mem = e.memory; e._initialize();
    return e;
  }
  const Engine = {
    async load(bytes) {
      module = await WebAssembly.compile(await bytes);
      const e = instance(), palettes = JSON.parse(strings(e.memory, e.palettes())), info = [];
      for (let i = 0; i < e.modes(); i++) info.push(strings(e.memory, e.info(i)));
      return { palettes, info };
    },
    // args come from Core.engineArgs. frame(ms) returns w*h RGB values, row by row.
    run(w, h, args) {
      const e = instance(), at = e.start(w, h, ...args);
      return { frame(ms) { e.frame(ms); return new Uint8Array(e.memory.buffer, at, w * h * 3); } };
    }
  };
  root.Engine = Engine;
})(typeof window === 'undefined' ? globalThis : window);
