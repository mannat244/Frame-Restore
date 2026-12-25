(function (root) {
  'use strict';
  const S = root.FrameShaders;
  class Engine {
    constructor(canvas) {
      this.canvas = canvas;
      const g = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        preserveDrawingBuffer: true,
      });
      if (!g) throw Error('WebGL 2 is unavailable. Enable hardware acceleration or use Original playback.');
      this.g = g;
      this.programs = {};
      this.targets = [];
      this.source = null;
      this.w = 0;
      this.h = 0;
      this.q = 0;
      this.ext = g.getExtension('EXT_disjoint_timer_query_webgl2');
      this.queries = [];
      this.gpuMs = null;
      const dims = g.getParameter(g.MAX_VIEWPORT_DIMS);
      this.maxWidth = Math.min(
        g.getParameter(g.MAX_TEXTURE_SIZE),
        g.getParameter(g.MAX_RENDERBUFFER_SIZE),
        dims[0],
        8192,
      );
      this.maxHeight = Math.min(
        g.getParameter(g.MAX_TEXTURE_SIZE),
        g.getParameter(g.MAX_RENDERBUFFER_SIZE),
        dims[1],
        8192,
      );
      this.floatTargets = !!g.getExtension('EXT_color_buffer_float');
      const debug = g.getExtension('WEBGL_debug_renderer_info');
      this.renderer = debug ? g.getParameter(debug.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
      this.vao = g.createVertexArray();
      g.bindVertexArray(this.vao);
      for (const name of ['copy', 'extract', 'blur', 'validate', 'restore', 'compose'])
        this.programs[name] = this.program(S[name]);
    }
    program(fragment) {
      const g = this.g;
      const compile = (type, src) => {
        const shader = g.createShader(type);
        g.shaderSource(shader, src);
        g.compileShader(shader);
        if (!g.getShaderParameter(shader, g.COMPILE_STATUS)) {
          const log = g.getShaderInfoLog(shader);
          g.deleteShader(shader);
          throw Error(log);
        }
        return shader;
      };
      const v = compile(g.VERTEX_SHADER, S.vs),
        f = compile(g.FRAGMENT_SHADER, fragment),
        p = g.createProgram();
      g.attachShader(p, v);
      g.attachShader(p, f);
      g.linkProgram(p);
      g.deleteShader(v);
      g.deleteShader(f);
      if (!g.getProgramParameter(p, g.LINK_STATUS)) throw Error(g.getProgramInfoLog(p));
      return { p, loc: new Map() };
    }
    tex(w, h, highPrecision = false) {
      const g = this.g,
        t = g.createTexture();
      g.bindTexture(g.TEXTURE_2D, t);
      for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER])
        g.texParameteri(g.TEXTURE_2D, k, g.LINEAR);
      for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE);
      g.texImage2D(
        g.TEXTURE_2D,
        0,
        highPrecision ? g.RGBA16F : g.RGBA8,
        w,
        h,
        0,
        g.RGBA,
        highPrecision ? g.HALF_FLOAT : g.UNSIGNED_BYTE,
        null,
      );
      return t;
    }
    target(w, h, highPrecision = false) {
      const g = this.g,
        t = this.tex(w, h, highPrecision),
        f = g.createFramebuffer();
      g.bindFramebuffer(g.FRAMEBUFFER, f);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
      if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE) {
        g.deleteFramebuffer(f);
        g.deleteTexture(t);
        if (highPrecision) {
          this.floatTargets = false;
          return this.target(w, h, false);
        }
        throw Error('Framebuffer unavailable');
      }
      const r = { t, f, w, h };
      this.targets.push(r);
      return r;
    }
    allocate(w, h, q) {
      if (w === this.w && h === this.h && q === this.q) return;
      this.release();
      this.w = w;
      this.h = h;
      this.q = q;
      this.source = this.tex(w, h);
      const d = q === 'performance' ? 10 : q === 'quality' ? 4 : 7;
      const bw = Math.max(1, Math.ceil(w / d)),
        bh = Math.max(1, Math.ceil(h / d));
      this.a = this.target(bw, bh, this.floatTargets);
      this.b = this.target(bw, bh, this.floatTargets);
      this.c = this.target(bw, bh, this.floatTargets);
      this.wide = this.target(bw, bh, this.floatTargets);
      this.out = this.target(w, h, this.floatTargets);
      this.small = this.target(160, Math.max(1, Math.round((160 * h) / w)));
      this.read = new Uint8Array(this.small.w * this.small.h * 4);
      this.uploaded = false;
    }
    release() {
      const g = this.g;
      this.discardSample();
      if (this.cardTexture) g.deleteTexture(this.cardTexture);
      this.cardTexture = null;
      this.lastCard = null;
      this.matchTarget = null;
      if (this.pack) g.deleteBuffer(this.pack);
      this.pack = null;
      for (const t of this.targets) {
        g.deleteTexture(t.t);
        g.deleteFramebuffer(t.f);
      }
      this.targets = [];
      if (this.source) g.deleteTexture(this.source);
      this.source = null;
      this.uploaded = false;
      this.w = 0;
      this.h = 0;
      this.q = 0;
    }
    dispose() {
      this.release();
      const g = this.g;
      for (const p of Object.values(this.programs)) g.deleteProgram(p.p);
      for (const q of this.queries) g.deleteQuery(q);
      g.deleteVertexArray(this.vao);
    }
    upload(video, q) {
      const g = this.g;
      this.allocate(video.videoWidth, video.videoHeight, q);
      g.activeTexture(g.TEXTURE0);
      g.bindTexture(g.TEXTURE_2D, this.source);
      g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);
      g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, g.RGBA, g.UNSIGNED_BYTE, video);
      g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
      this.uploaded = true;
    }
    draw(name, target, textures, uniforms = {}) {
      const g = this.g,
        { p, loc } = this.programs[name];
      g.bindFramebuffer(g.FRAMEBUFFER, target?.f || null);
      g.viewport(
        0,
        0,
        target?.w || g.drawingBufferWidth || this.canvas.width,
        target?.h || g.drawingBufferHeight || this.canvas.height,
      );
      g.useProgram(p);
      const get = (k) => {
        if (!loc.has(k)) loc.set(k, g.getUniformLocation(p, k));
        return loc.get(k);
      };
      let i = 0;
      for (const [k, t] of Object.entries(textures)) {
        g.activeTexture(g.TEXTURE0 + i);
        g.bindTexture(g.TEXTURE_2D, t);
        g.uniform1i(get(k), i++);
      }
      for (const [k, v] of Object.entries(uniforms)) {
        const l = get(k);
        if (Array.isArray(v)) {
          if (v.length === 2) g.uniform2fv(l, v);
          else g.uniform4fv(l, v);
        } else if (typeof v === 'boolean' || k === 'mode') g.uniform1i(l, Number(v));
        else g.uniform1f(l, v);
      }
      g.drawArrays(g.TRIANGLES, 0, 3);
    }
    // Only one outstanding read. On a busy GPU, poll next frame instead of stalling playback.
    discardSample() {
      if (this.pending) this.g.deleteSync(this.pending.sync);
      this.pending = null;
    }
    requestSample(t) {
      if (this.pending || this.noAsync) return false;
      const g = this.g;
      this.draw('copy', this.small, { src: this.source });
      const fresh = !this.pack;
      this.pack ??= g.createBuffer();
      if (!this.pack) {
        this.noAsync = true;
        return false;
      }
      g.bindBuffer(g.PIXEL_PACK_BUFFER, this.pack);
      if (fresh) g.bufferData(g.PIXEL_PACK_BUFFER, this.read.length, g.STREAM_COPY);
      g.readPixels(0, 0, this.small.w, this.small.h, g.RGBA, g.UNSIGNED_BYTE, 0);
      g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
      const sync = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        this.noAsync = true;
        return false;
      }
      this.pending = { sync, t };
      return true;
    }
    pollSample(roi) {
      if (!this.pending) return null;
      const g = this.g,
        { sync, t } = this.pending,
        state = g.clientWaitSync(sync, 0, 0);
      if (state === g.TIMEOUT_EXPIRED) return null;
      this.discardSample();
      if (state === g.WAIT_FAILED) {
        this.noAsync = true;
        return null;
      }
      g.bindBuffer(g.PIXEL_PACK_BUFFER, this.pack);
      g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, this.read);
      g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
      return { t, stats: root.FrameCore.stats(this.read, this.small.w, this.small.h, roi) };
    }
    analyse(roi) {
      this.draw('copy', this.small, { src: this.source });
      this.g.readPixels(0, 0, this.small.w, this.small.h, this.g.RGBA, this.g.UNSIGNED_BYTE, this.read);
      return root.FrameCore.stats(this.read, this.small.w, this.small.h, roi);
    }
    backgroundTexture(card) {
      if (!card) return this.source;
      if (this.lastCard === card.map) return this.cardTexture;
      const g = this.g;
      g.activeTexture(g.TEXTURE0);
      if (!this.cardTexture) this.cardTexture = this.tex(card.cols, card.rows);
      const pixels = new Uint8ClampedArray(card.map.length * 4);
      for (let i = 0; i < card.map.length; i++) pixels[i * 4] = card.map[i];
      g.bindTexture(g.TEXTURE_2D, this.cardTexture);
      g.texSubImage2D(
        g.TEXTURE_2D,
        0,
        0,
        0,
        card.cols,
        card.rows,
        g.RGBA,
        g.UNSIGNED_BYTE,
        new Uint8Array(pixels.buffer),
      );
      this.lastCard = card.map;
      return this.cardTexture;
    }
    render(options) {
      if (!this.uploaded) return;
      const g = this.g,
        ext = this.ext;
      let query = null;
      if (ext) {
        for (let i = this.queries.length - 1; i >= 0; i--) {
          const q = this.queries[i];
          if (g.getQueryParameter(q, g.QUERY_RESULT_AVAILABLE)) {
            if (!g.getParameter(ext.GPU_DISJOINT_EXT))
              this.gpuMs = g.getQueryParameter(q, g.QUERY_RESULT) / 1e6;
            g.deleteQuery(q);
            this.queries.splice(i, 1);
          }
        }
        if (this.queries.length < 5) {
          query = g.createQuery();
          g.beginQuery(ext.TIME_ELAPSED_EXT, query);
        }
      }
      const {
        mode,
        strength,
        params,
        roi,
        split,
        gamma,
        lift,
        denoise,
        manualVeil,
        fieldRect,
        fieldVeil,
        fieldFalloff,
        calA,
        calB,
        calRect,
        scaleMode,
      } = options;
      let output = this.source;
      const enabled =
          mode !== 0 &&
          strength > 0 &&
          (params.card?.amount > 0 ||
            params.shadows > 0 ||
            params.highlights > 0 ||
            params.floor > 0 ||
            params.halo > 0 ||
            params.haze > 0 ||
            params.detail > 0 ||
            denoise > 0 ||
            manualVeil > 0 ||
            fieldVeil > 0 ||
            fieldFalloff > 0 ||
            calB[2] > 0 ||
            gamma !== 1 ||
            lift !== 0),
        halo = enabled && params.halo > 0.001;
      if (enabled) {
        if (halo) {
          this.draw('extract', this.a, { src: this.source });
          this.draw('blur', this.b, { src: this.a.t }, { delta: [1 / this.a.w, 0] });
          this.draw('blur', this.c, { src: this.b.t }, { delta: [0, 1 / this.a.h] });
          if (this.q !== 'performance') {
            this.draw('blur', this.b, { src: this.c.t }, { delta: [2.5 / this.a.w, 0] });
            this.draw('blur', this.wide, { src: this.b.t }, { delta: [0, 2.5 / this.a.h] });
          }
        }
        const backgroundTex = this.backgroundTexture(params.card || params.reference);
        if (params.card) {
          this.matchTarget ??= this.target(1, 1);
          this.draw('validate', this.matchTarget, { src: this.source, backgroundTex }, { fieldRect });
        }
        this.draw(
          'restore',
          this.out,
          {
            src: this.source,
            backgroundTex,
            matchTex: params.card ? this.matchTarget.t : this.source,
            haloTex: halo ? this.c.t : this.source,
            wideTex: halo && this.q !== 'performance' ? this.wide.t : this.source,
          },
          {
            cardAmount: params.card?.amount || 0,
            shadowGain: params.shadows || 0,
            highlightCut: params.highlights || 0,
            floorLevel: params.floor,
            haloAmount: halo ? params.halo : 0,
            detailAmount: params.detail,
            denoiseAmount: denoise,
            strength,
            roi,
            pixel: [1 / this.w, 1 / this.h],
            wide: halo && this.q !== 'performance',
            projectorGamma: gamma,
            projectorLift: lift,
            manualVeil,
            hazeAmount: params.haze,
            ambientFloor: params.ambient,
            fieldRect,
            fieldVeil,
            fieldFalloff,
            calA,
            calB,
            calRect,
            detailGuard: 1,
          },
        );
        output = this.out.t;
      }
      this.draw(
        'compose',
        null,
        { src: this.source, other: output },
        {
          mode,
          split,
          imageAspect: this.w / this.h,
          viewAspect: this.canvas.width / this.canvas.height,
          hqScale: scaleMode !== 'linear',
          outputSize: [
            g.drawingBufferWidth || this.canvas.width,
            g.drawingBufferHeight || this.canvas.height,
          ],
        },
      );
      if (query) {
        g.endQuery(ext.TIME_ELAPSED_EXT);
        this.queries.push(query);
      }
    }
  }
  root.FrameEngine = Engine;
})(globalThis);
