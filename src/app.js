(function () {
  'use strict';
  const $ = (id) => document.getElementById(id),
    v = $('video'),
    canvas = $('canvas'),
    stage = $('stage'),
    surface = $('surface'),
    layout = $('layout'),
    core = FrameCore;
  let engine = null,
    failed = false,
    controller = new core.Controller(),
    field = new core.FieldEstimator(),
    cal = null,
    calScale = 0,
    calTime = null,
    stats = null,
    roi = [0, 0, 1, 1];
  let queue = [],
    index = -1,
    sourceUrl = null,
    hasFile = false,
    append = false,
    cues = [],
    subsOn = true,
    scrubbing = false,
    selecting = false,
    drag = null,
    drawer = '',
    lastProfile = 'capture';
  let token = 0,
    callback = null,
    lastPresented = -1,
    lastAnalysis = -1,
    lastWall = 0,
    frames = 0,
    times = [],
    fps = 0,
    prevFrames = 0,
    prevMetricTime = performance.now(),
    prevQuality = null,
    quality = 'balanced',
    lastTier = 0,
    toastTimer = 0;
  const status = (t, show = false) => {
    $('status').textContent = t;
    if (show) {
      $('toast').textContent = t;
      $('toast').hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => ($('toast').hidden = true), 3200);
    }
  };
  const fmt = core.formatClock;
  const welcome = $('emptyTitle').cloneNode(true),
    welcomeText = $('emptyMessage').textContent,
    pageTitle = document.title;
  let demoFile = null,
    previousView = null;
  let scanTask = null,
    survey = null,
    mediaId = 0,
    sampleCount = 0,
    splitDrag = false;
  const preferences = [
    'profile',
    'strength',
    'tone',
    'halo',
    'detail',
    'haze',
    'noise',
    'autoLight',
    'shadows',
    'highlights',
    'quality',
    'scaling',
    'uniformity',
    'autoField',
    'autoLearn',
    'resume',
    'repeat',
    'volume',
    'speed',
  ];
  const prefKey = 'FrameRestore.preferences.v1';
  function saveSettings() {
    const data = {};
    for (const id of preferences) {
      const el = $(id);
      data[id] = el.type === 'checkbox' ? el.checked : el.value;
    }
    try {
      localStorage.setItem(prefKey, JSON.stringify(data));
    } catch {}
  }
  function loadSettings() {
    try {
      const data = JSON.parse(localStorage.getItem(prefKey) || '{}');
      for (const id of preferences) {
        const el = $(id),
          value = data[id];
        if (el.type === 'checkbox' && typeof value === 'boolean') el.checked = value;
        else if (el.type === 'range' && typeof value === 'string' && Number.isFinite(+value))
          el.value = value;
        else if (el.options && [...el.options].some((o) => o.value === value)) el.value = value;
      }
    } catch {}
    v.volume = +$('volume').value;
    v.defaultPlaybackRate = v.playbackRate = +$('speed').value;
    lastProfile = $('profile').value;
  }
  function paintRange(el) {
    const pct = ((+el.value - (+el.min || 0)) / Math.max(0.001, +el.max - (+el.min || 0))) * 100;
    el.style.setProperty('--fill', pct + '%');
    const out = $(el.id + 'Val');
    if (out) out.textContent = el.value + '%';
  }
  function refreshSettings() {
    for (const el of document.querySelectorAll('input[type=range]')) paintRange(el);
    $('projectorOptions').hidden = $('profile').value !== 'projector';
    $('lightControls').hidden = $('profile').value === 'projector';
    $('lightHint').textContent = $('autoLight').checked
      ? 'Sliders add to the scene correction.'
      : 'Only the sliders adjust shadows and highlights.';
  }
  function stopScan() {
    scanTask?.abort();
    scanTask = null;
  }
  function resetSurvey() {
    stopScan();
    survey = null;
    field.reset();
    sampleCount = 0;
    updateScan();
    calInfo();
  }
  function updateScan() {
    $('scan').disabled =
      !hasFile || !v.videoWidth || failed || !Number.isFinite(v.duration) || v.duration <= 0;
    $('scan').textContent = scanTask ? 'Cancel scan' : survey ? 'Scan again' : 'Scan video';
    $('forgetScan').hidden = !survey || !!scanTask;
    if (!scanTask)
      $('scanNote').textContent = survey
        ? survey.count +
          ' samples · ' +
          (survey.reference
            ? 'Scene analysis calibrated. Typical brightness spans ' +
              survey.reference.low +
              '–' +
              survey.reference.high +
              ' on a 0–255 scale.'
            : 'Limited variation. Using live exposure.')
        : 'Optional. Pauses playback and samples up to 120 frames across the video.';
  }
  $('forgetScan').onclick = () => {
    resetSurvey();
    resetTemporal();
    render(true);
  };
  $('scan').onclick = async () => {
    if (scanTask) {
      stopScan();
      updateScan();
      return;
    }
    if (!hasFile || !sourceUrl) return;
    v.pause();
    const task = (scanTask = new AbortController());
    updateScan();
    $('scanNote').textContent = 'Preparing local scan…';
    try {
      const result = await surveyVideo(sourceUrl, [...roi], task.signal, (i, n) => {
        $('scanNote').textContent = 'Analyzing ' + i + ' of ' + n + ' frames…';
      });
      if (task.signal.aborted) return;
      survey = result;
      calInfo();
      field = result.field;
      resetTemporal();
      render(true);
      if (document.activeElement === $('scan')) $('play').focus({ preventScroll: true });
      status('Scan complete · press Play to continue', true);
    } catch (e) {
      if (!task.signal.aborted) status(e.message, true);
    } finally {
      if (task === scanTask) {
        scanTask = null;
        updateScan();
      }
    }
  };
  function monitor() {
    if (drawer !== 'picture') return;
    const graph = $('histogram'),
      ctx = graph.getContext('2d');
    ctx.clearRect(0, 0, graph.width, graph.height);
    const on = hasFile && !nativeMode() && stats;
    $('scene').textContent = failed
      ? 'GPU unavailable'
      : !hasFile
        ? 'Waiting for video'
        : nativeMode()
          ? 'Original playback'
          : on
            ? controller.params.status
            : 'Reading frame…';
    $('analysisState').textContent = on ? (v.paused ? 'Paused' : 'Live') : '';
    const ends = $('rangeInfo').children;
    ends[0].textContent = on ? 'Shadows · ' + stats.low : 'Shadows';
    ends[1].textContent = on ? 'Highlights · ' + stats.high : 'Highlights';
    if (!on) return;
    const max = Math.max(...stats.codes, 1);
    for (let i = 0; i < 256; i++) {
      const height = graph.height * Math.sqrt(stats.codes[i] / max);
      ctx.fillStyle = i < 60 ? '#89b1e4' : i > 196 ? '#ffb86d' : '#c1c9d4';
      ctx.fillRect(i * 2, graph.height - height, 2, height);
    }
  }
  function setPlayIcon(playing) {
    $('play').innerHTML = playerIcon(playing ? 'pause' : 'play');
    $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }

  function makeEngine() {
    try {
      engine = new FrameEngine(canvas);
      failed = false;
    } catch (e) {
      engine = null;
      failed = true;
      status('Original playback · GPU unavailable', true);
    }
  }
  makeEngine();
  function nativeMode() {
    return failed || $('mode').value === '0' || ($('mode').value === '1' && +$('strength').value === 0);
  }
  function visual() {
    const native = nativeMode();
    v.classList.toggle('native', native);
    canvas.classList.toggle('native', native);
    const mode = +$('mode').value,
      show = hasFile && !native;
    $('divider').hidden = !(show && mode === 2);
    $('divider').style.left = $('split').value + '%';
    $('labels').hidden = !(show && (mode === 2 || mode === 3));
    $('splitLabel').hidden = mode !== 2;
    $('quickMode').setAttribute('aria-pressed', String(!native));
    $('compare').setAttribute('aria-pressed', String(show && mode >= 2));
    $('compare').classList.toggle('active', show && mode >= 2);
    $('compare').disabled = failed;
    $('quickMode').disabled = failed;
    $('lightHint').textContent = failed
      ? 'Enhancement needs WebGL 2. Original playback is available.'
      : native
        ? 'Choose Single video and raise Strength to apply changes.'
        : $('autoLight').checked
          ? 'Sliders add to the scene correction.'
          : 'Only the sliders adjust shadows and highlights.';
    monitor();
    calInfo();
    $('quickMode').classList.toggle('active', !native);
    const b = $('roibox');
    b.hidden = !selecting;
    b.style.left = roi[0] * 100 + '%';
    b.style.top = roi[1] * 100 + '%';
    b.style.width = (roi[2] - roi[0]) * 100 + '%';
    b.style.height = (roi[3] - roi[1]) * 100 + '%';
  }
  function resetTemporal() {
    engine?.discardSample();
    controller.reset();
    finder.reset();
    stats = null;
    lastAnalysis = -1;
    lastWall = 0;
    lastPresented = -1;
    calTime = null;
  }
  function cancel() {
    token++;
    if (callback !== null) {
      if (v.cancelVideoFrameCallback) v.cancelVideoFrameCallback(callback);
      else cancelAnimationFrame(callback);
      callback = null;
    }
  }
  function size() {
    const box = stage.getBoundingClientRect(),
      W = Math.max(1, box.width),
      H = Math.max(1, box.height),
      r = core.fit(v.videoWidth || 16, v.videoHeight || 9, W, H),
      dpr = devicePixelRatio || 1;
    // Match physical-pixel boundaries to avoid a second fractional compositor resampling.
    const cw = Math.max(1 / dpr, Math.round(r.width * dpr) / dpr),
      ch = Math.max(1 / dpr, Math.round(r.height * dpr) / dpr);
    const x = box.left + (W - cw) / 2,
      y = box.top + (H - ch) / 2;
    surface.style.width = cw + 'px';
    surface.style.height = ch + 'px';
    surface.style.left = Math.round(x * dpr) / dpr - x + 'px';
    surface.style.top = Math.round(y * dpr) / dpr - y + 'px';
    const { width: w, height: h } = core.renderSize(
      cw,
      ch,
      dpr,
      engine?.maxWidth || 8192,
      engine?.maxHeight || 8192,
    );
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    visual();
  }
  function tier() {
    return $('quality').value === 'auto' ? quality : $('quality').value;
  }
  const profiles = FrameProfiles,
    finder = new profiles.Finder();
  const learningOn = () =>
    $('autoLearn').checked &&
    $('autoField').checked &&
    $('uniformity').checked &&
    $('autoLight').checked &&
    $('profile').value === 'capture' &&
    !nativeMode();
  let automatic = false,
    previewFor = null,
    hot = [0.5, 0.5],
    actionId = 0;
  function activeCal() {
    return (
      cal &&
      $('useCal').checked &&
      +$('calStrength').value > 0 &&
      $('profile').value === 'capture' &&
      profiles.compatible(cal, stats, v.videoWidth / v.videoHeight)
    );
  }
  function drawProfile() {
    const c = $('profileMap'),
      ctx = c.getContext('2d');
    const grid =
      cal.grid ||
      Array.from({ length: 10 }, (_, y) =>
        Array.from({ length: 16 }, (_, x) => {
          const l = core.predict(cal.coeff, (x + 0.5) / 8 - 1, (y + 0.5) / 5 - 1);
          return Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055));
        }),
      );
    const values = grid.flat(),
      high = Math.max(...values),
      low = Math.min(...values),
      i = values.indexOf(high);
    hot = high - low < 3 ? [0.5, 0.5] : [((i % 16) + 0.5) / 16, (Math.floor(i / 16) + 0.5) / 10];
    for (let y = 0; y < 10; y++)
      for (let x = 0; x < 16; x++) {
        const t = (grid[y][x] - low) / Math.max(1, high - low);
        ctx.fillStyle =
          'rgb(' +
          Math.round(32 + 221 * t) +
          ',' +
          Math.round(46 + 131 * t) +
          ',' +
          Math.round(67 + 36 * t) +
          ')';
        ctx.fillRect(x * 20, y * 13, 19, 12);
      }
    $('mapInfo').textContent =
      'Estimated glow · ' + low + '–' + high + ' / 255 · ' + cal.aspect.toFixed(2) + '∶1';
  }
  function guide() {
    const el = $('guide');
    el.hidden =
      !$('showGuide').checked ||
      !hasFile ||
      selecting ||
      $('mode').value === '3' ||
      drawer !== 'picture' ||
      !$('profiles').open ||
      !$('referenceTools').open;
    if (el.hidden) return;
    const r = cal ? profiles.rect(cal, stats) : stats?.roi || roi;
    el.style.left = 100 * r[0] + '%';
    el.style.top = 100 * r[1] + '%';
    el.style.width = 100 * (r[2] - r[0]) + '%';
    el.style.height = 100 * (r[3] - r[1]) + '%';
    el.style.setProperty('--gx', hot[0] * 100 + '%');
    el.style.setProperty('--gy', hot[1] * 100 + '%');
  }
  function calInfo() {
    if (cal !== previewFor) {
      if (cal) drawProfile();
      else hot = [0.5, 0.5];
      previewFor = cal;
    }
    const card = controller.params.card;
    const note = cal
      ? nativeMode()
        ? 'Original view'
        : !activeCal()
          ? 'Inactive'
          : card
            ? 'Title protection'
            : Math.round(calScale * 100) + '% adaptive scale'
      : '';
    $('calStatus').textContent = cal
      ? cal.name + (cal.provisional && !cal.type ? ' · estimate' : '') + ' · ' + note
      : survey?.candidate
        ? 'Scan found a possible reference.'
        : learningOn()
          ? 'Watching for a stable dark title.'
          : 'No profile loaded.';
    $('profileBadge').textContent = cal
      ? nativeMode() || !activeCal()
        ? 'Off'
        : automatic
          ? 'Learned'
          : 'Applied'
      : learningOn()
        ? 'Auto'
        : 'None';
    $('profilePreview').hidden = !cal;
    $('useCandidate').hidden = !survey?.candidate;
    if (survey?.candidate) $('useCandidate').textContent = 'Use scan frame at ' + fmt(survey.candidate.time);
    $('calVal').textContent = $('calStrength').value + '%';
    $('saveCal').disabled = $('clearCal').disabled = !cal;
    $('frameGuide').textContent = stats?.card
      ? 'Dark title detected. Pause where the glow is clearest.'
      : 'Use an intentionally black background. Avoid faces and fades. Open images without player controls.';
    guide();
  }
  function setCal(p) {
    if (!hasFile || !v.videoWidth || v.readyState < 2 || !engine || failed || v.seeking)
      throw Error('Open a video and wait for a frame first.');
    const profile = profiles.read(profiles.serialize(p));
    engine.upload(v, tier());
    const source = engine.analyse(roi);
    if (!profiles.compatible(profile, source, v.videoWidth / v.videoHeight))
      throw Error(
        'Profile expects ' +
          profile.aspect.toFixed(2) +
          '∶1. Active picture is ' +
          profiles.aspectOf(v.videoWidth / v.videoHeight, source).toFixed(2) +
          '∶1. Check the selected screen.',
      );
    const switching = nativeMode() || $('profile').value !== 'capture' || !stats;
    actionId++;
    cal = profile;
    automatic = false;
    finder.reset();
    calTime = null;
    calScale = profiles.scale(source, cal);
    $('profile').value = 'capture';
    lastProfile = 'capture';
    $('mode').value = '1';
    $('useCal').checked = true;
    if (+$('calStrength').value === 0) $('calStrength').value = 70;
    if (+$('strength').value === 0) $('strength').value = 75;
    $('profileError').textContent = '';
    refreshSettings();
    if (switching) resetTemporal();
    render(true);
    calInfo();
  }
  function options() {
    const profile = $('profile').value,
      p = controller.params,
      active = activeCal(),
      weight = active ? (+$('calStrength').value / 100) * (automatic ? 0.6 : 1) : 0,
      card = profiles.matchCard(p.card, cal, weight),
      a = active && !card ? calScale * weight : 0,
      reference = a > 0 ? profiles.texture(cal) : null,
      enabled = $('uniformity').checked && profile !== 'projector';
    const auto = $('autoLight').checked && profile !== 'projector';
    const shadows =
      profile === 'projector' ? 0 : Math.min(1.5, (auto ? p.shadows : 0) + +$('shadows').value * 0.015);
    const highlights =
      profile === 'projector'
        ? 0
        : Math.min(0.34, (auto ? p.highlights : 0) + +$('highlights').value * 0.0034);
    return {
      mode: +$('mode').value,
      strength: +$('strength').value / 100,
      params: {
        card,
        reference,
        shadows,
        highlights,
        floor: $('tone').checked ? p.floor * (1 - 0.8 * a) : 0,
        halo: $('halo').checked ? p.halo * (1 - 0.4 * a) : 0,
        haze:
          $('haze').checked && profile !== 'projector'
            ? core.clamp(p.haze * (1 - 0.5 * a) + +$('hazeBoost').value, 0, 0.25)
            : 0,
        ambient: p.ambient,
        detail: $('detail').checked ? p.detail * 0.85 : 0,
      },
      roi,
      calA: active && cal.coeff ? cal.coeff.slice(0, 4) : [0, 0, 0, 0],
      calB: active
        ? [cal.coeff?.[4] || 0, cal.coeff?.[5] || 0, a, card ? card.match || 0 : reference ? 1 : 0]
        : [0, 0, 0, 0],
      calRect: active ? profiles.rect(cal, stats) : [0, 0, 1, 1],
      fieldRect: stats?.roi || roi,
      fieldVeil: enabled
        ? core.clamp(
            +$('centerVeil').value +
              (!active && !p.card && $('autoField').checked && ['capture', 'lecture'].includes(profile)
                ? field.veil * 0.65
                : 0),
            0,
            0.18,
          )
        : 0,
      fieldFalloff: enabled
        ? core.clamp(
            +$('edgeFalloff').value +
              (!active && !p.card && $('autoField').checked && ['capture', 'lecture'].includes(profile)
                ? field.falloff * 0.65
                : 0),
            0,
            0.42,
          )
        : 0,
      split: +$('split').value / 100,
      gamma: profile === 'projector' ? +$('gamma').value : 1,
      lift: profile === 'projector' ? +$('lift').value : 0,
      denoise: $('noise').checked ? 0.12 : 0,
      manualVeil: profile === 'projector' ? 0 : +$('veil').value,
      scaleMode: $('scaling').value,
    };
  }
  function subtitles() {
    const text = hasFile && subsOn ? core.cueAt(cues, v.currentTime) : '';
    if ($('subtitleText').textContent !== text) $('subtitleText').textContent = text;
    $('subtitleText').hidden = !text;
  }
  function acceptSample(s, t) {
    stats = s;
    sampleCount++;
    const automaticField = $('uniformity').checked && $('autoField').checked;
    controller.update(s, t, $('profile').value, survey?.reference, automaticField && $('autoLight').checked);

    if (!cal && !v.paused && learningOn()) {
      const found = finder.observe(s, t, v.videoWidth / v.videoHeight);
      if (found) {
        cal = found;
        automatic = true;
        calTime = null;
        $('useCal').checked = true;
      }
    }
    if (
      !activeCal() &&
      !s?.card &&
      !v.paused &&
      $('uniformity').checked &&
      $('autoField').checked &&
      s &&
      ['capture', 'lecture'].includes($('profile').value)
    )
      field.update(s, t);
    if (cal) {
      const next = profiles.scale(s, cal);
      calScale =
        calTime === null || t < calTime || controller.params.status.startsWith('Scene cut')
          ? next
          : core.smooth(calScale, next, t - calTime, next < calScale ? 0.13 : 0.65);
      calTime = t;
    }
    calInfo();
    monitor();
  }
  function render(force = false, mediaTime = v.currentTime) {
    if (force) visual();
    subtitles();
    if (!hasFile || nativeMode() || !engine || v.readyState < 2 || v.seeking) return;
    const now = performance.now(),
      t = mediaTime;
    try {
      if (!force && lastWall && now - lastWall > 1800) resetTemporal();
      engine.upload(v, tier());
      const ready = engine.pollSample(roi);
      if (ready && Math.abs(ready.t - t) < 0.65) acceptSample(ready.stats, ready.t);
      if (lastAnalysis < 0 || Math.abs(t - lastAnalysis) >= (controller.params.card ? 0.1 : 0.2)) {
        if (lastAnalysis < 0 || v.paused || engine.noAsync || Math.abs(t - lastAnalysis) >= 0.65) {
          engine.discardSample();
          acceptSample(engine.analyse(roi), t);
          lastAnalysis = t;
        } else if (engine.requestSample(t)) lastAnalysis = t;
      }
      engine.render(options());
      if (!force) {
        frames++;
        times.push(performance.now() - now);
        if (times.length > 240) times.shift();
        lastWall = now;
      }
    } catch (e) {
      failed = true;
      stopScan();
      updateScan();
      visual();
      status('GPU fallback · playing original: ' + e.message, true);
    }
  }
  function schedule() {
    cancel();
    const current = token;
    const loop = (now, meta) => {
      if (current !== token || v.paused || v.ended) return;
      callback = null;
      const t = meta?.mediaTime ?? v.currentTime;
      if (t !== lastPresented) {
        render(false, t);
        lastPresented = t;
      }
      if (current === token)
        callback = v.requestVideoFrameCallback
          ? v.requestVideoFrameCallback(loop)
          : requestAnimationFrame(loop);
    };
    callback = v.requestVideoFrameCallback ? v.requestVideoFrameCallback(loop) : requestAnimationFrame(loop);
  }
  function fileKey(f) {
    return f ? JSON.stringify([f.name, f.size, f.lastModified]) : '';
  }
  function readResume() {
    try {
      return JSON.parse(localStorage.getItem('FrameRestore.resume.v1') || '{}');
    } catch {
      return {};
    }
  }
  function savePosition(done = false) {
    if (!$('resume').checked || !hasFile || index < 0) return;
    try {
      const all = readResume(),
        key = fileKey(queue[index]);
      if (done || v.currentTime < 15 || v.duration - v.currentTime < 25) delete all[key];
      else if (Number.isFinite(v.currentTime)) all[key] = { time: v.currentTime, updated: Date.now() };
      const limited = Object.fromEntries(
        Object.entries(all)
          .sort((a, b) => b[1].updated - a[1].updated)
          .slice(0, 30),
      );
      localStorage.setItem('FrameRestore.resume.v1', JSON.stringify(limited));
    } catch {}
  }
  function detach() {
    if (previousView) {
      $('mode').value = previousView.mode;
      $('split').value = previousView.split;
      paintRange($('split'));
      previousView = null;
    }
    mediaId++;
    actionId++;
    automatic = false;
    $('pasteProfile').value = '';
    $('profileError').textContent = '';
    $('showGuide').checked = false;
    $('promptText').hidden = true;
    oldRoi = null;
    cancel();
    clearTimeout(clickTimer);
    scrubbing = false;
    selecting = false;
    drag = null;
    splitDrag = false;
    stage.classList.remove('selecting');
    v.pause();
    v.removeAttribute('src');
    v.load();
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    sourceUrl = null;
    engine?.release();
    hasFile = false;
    resetSurvey();
    resetTemporal();
    setPlayIcon(false);
    $('cc').classList.remove('active');
    $('cc').setAttribute('aria-pressed', 'false');
    cal = null;
    calScale = 0;
    calInfo();
    cues = [];
    subtitles();
  }
  function updateQueue() {
    const el = $('queue');
    el.replaceChildren();
    queue.forEach((f, i) => {
      const li = document.createElement('li'),
        b = document.createElement('button');
      b.textContent = (i === index ? '▶  ' : '') + f.name;
      b.className = i === index ? 'current' : '';
      b.title = f.name;
      b.onclick = () => loadAt(i);
      li.append(b);
      el.append(li);
    });
    $('prev').hidden = $('next').hidden = queue.length < 2;
    $('clearQueue').disabled = !queue.length;
    $('prev').disabled = index <= 0;
    $('next').disabled = index < 0 || index >= queue.length - 1;
  }
  function setTransport(on) {
    layout.classList.toggle('idle', !on);
    $('controls').inert = !on;
    $('returnHome').hidden = !on;
    if (!on) {
      $('seekTip').hidden = true;
      $('filename').textContent = $('filename').title = '';
      document.title = pageTitle;
    }
    reveal();
    for (const id of ['play', 'stop', 'back', 'forward', 'seek']) $(id).disabled = !on;
  }
  function loadAt(i) {
    if (i < 0 || i >= queue.length) return;
    savePosition();
    detach();
    index = i;
    const file = queue[i];
    if (!file.size) {
      status('Empty file.', true);
      return;
    }
    if (file === demoFile) {
      previousView = { mode: $('mode').value, split: $('split').value };
      $('mode').value = '2';
      $('split').value = 60;
      paintRange($('split'));
    }
    hasFile = true;
    v.defaultPlaybackRate = +$('speed').value;
    frames = 0;
    times = [];
    fps = 0;
    prevFrames = 0;
    prevMetricTime = performance.now();
    prevQuality = null;
    quality = 'balanced';
    lastTier = performance.now();
    roi = [0, 0, 1, 1];
    sourceUrl = URL.createObjectURL(file);
    v.src = sourceUrl;
    $('filename').textContent = file.name;
    $('filename').title = file.name;
    document.title = file.name + ' — FrameRestore';
    $('empty').hidden = true;
    setTransport(true);
    updateQueue();
    status('Loading…');
    v.load();
    visual();
  }
  function addFiles(files, add = false) {
    const items = Array.from(files).filter((f) => f.size > 0 && !/\.(srt|vtt)$/i.test(f.name));
    if (!items.length) {
      status('Choose a non-empty local video.', true);
      return;
    }
    if (!add || (queue.length === 1 && queue[0] === demoFile)) {
      savePosition();
      queue = items;
      index = -1;
      loadAt(0);
    } else {
      const start = queue.length;
      queue.push(...items);
      if (index < 0) loadAt(start);
      else updateQueue();
    }
  }
  function choose(add = false) {
    append = add;
    $('file').click();
  }
  function time() {
    const duration = Number.isFinite(v.duration) ? v.duration : 0;
    if (!scrubbing) {
      $('time').textContent = fmt(v.currentTime);
      $('seek').value = v.currentTime;
    }
    $('duration').textContent = fmt(duration);
    $('seek').max = duration || 1;
    paintRange($('seek'));
    subtitles();
  }
  function toggle() {
    if (!hasFile) return;
    if (v.paused) {
      if (v.ended) v.currentTime = 0;
      v.play().catch((e) => status(e.message, true));
    } else v.pause();
  }
  function seekBy(n) {
    if (hasFile && Number.isFinite(v.duration)) v.currentTime = core.clamp(v.currentTime + n, 0, v.duration);
  }
  function mute() {
    if (v.volume === 0) {
      v.volume = 0.5;
      $('volume').value = 0.5;
      v.muted = false;
      saveSettings();
    } else v.muted = !v.muted;
    muteIcon();
  }
  function muteIcon() {
    $('mute').innerHTML = playerIcon(v.muted || v.volume === 0 ? 'mute' : 'sound');
    paintRange($('volume'));
    $('mute').setAttribute('aria-label', v.muted || v.volume === 0 ? 'Unmute' : 'Mute');
  }
  function openDrawer(name) {
    drawer = drawer === name ? '' : name;
    $('drawer').hidden = !drawer;
    guide();
    $('drawer').scrollTop = 0;
    $('queuePanel').hidden = drawer !== 'playlist';
    $('picturePanel').hidden = drawer !== 'picture';
    $('drawerTitle').textContent = drawer === 'playlist' ? 'Playlist' : 'Picture';
    $('pictureToggle').setAttribute('aria-expanded', String(drawer === 'picture'));
    $('playlistToggle').setAttribute('aria-expanded', String(drawer === 'playlist'));
    reveal();
    requestAnimationFrame(() => {
      size();
      render(true);
    });
  }
  function closeDrawer() {
    if (drawer) openDrawer(drawer);
  }
  function immersive() {
    return (
      document.fullscreenElement === layout ||
      (!document.fullscreenElement && matchMedia('(display-mode: fullscreen)').matches)
    );
  }
  const hide = new core.AutoHide({
    enabled: () =>
      hasFile &&
      !v.paused &&
      !v.ended &&
      !drawer &&
      !scrubbing &&
      !selecting &&
      !splitDrag &&
      !$('help').open,
    apply: (hidden) => {
      layout.classList.toggle('autoHide', hidden);
      if (
        hidden &&
        ($('controls').contains(document.activeElement) || $('titlebar').contains(document.activeElement))
      )
        document.activeElement.blur();
      // Hidden controls cannot retain focus or intercept pointer activity.
      $('controls').inert = hidden || !hasFile;
      $('titlebar').inert = hidden;
      if (hidden) $('seekTip').hidden = true;
    },
  });
  function reveal() {
    const active = immersive();
    layout.classList.toggle('immersive', active);
    if (active !== ($('full').dataset.active === 'true')) {
      $('full').dataset.active = String(active);
      $('full').innerHTML = playerIcon(active ? 'exit' : 'full');
    }
    hide.reveal();
  }
  let lastPointer = null;
  function pointerActivity(e) {
    const pos = [e.clientX, e.clientY];
    if (e.type === 'pointermove' && lastPointer && pos[0] === lastPointer[0] && pos[1] === lastPointer[1])
      return;
    lastPointer = pos;
    reveal();
  }
  async function full() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        closeDrawer();
        await layout.requestFullscreen();
      }
    } catch (e) {
      status('Fullscreen unavailable: ' + e.message, true);
      return;
    }
    reveal();
  }
  function switchOriginal() {
    if (nativeMode() && !failed) {
      $('profile').value = lastProfile;
      $('mode').value = '1';
      if (+$('strength').value === 0) {
        $('strength').value = 75;
        paintRange($('strength'));
        saveSettings();
      }
    } else {
      $('mode').value = '0';
    }
    resetTemporal();
    render(true);
    reveal();
  }
  function modeChange() {
    lastProfile = $('profile').value;
    if ($('mode').value === '0') $('mode').value = '1';
    refreshSettings();
    resetTemporal();
    render(true);
  }
  function clearCal() {
    cal = null;
    automatic = false;
    actionId++;
    calScale = 0;
    calTime = null;
    calInfo();
    resetTemporal();
    render(true);
  }
  function clearRoi() {
    oldRoi = null;
    resetSurvey();
    roi = [0, 0, 1, 1];
    selecting = false;
    drag = null;
    stage.classList.remove('selecting');
    clearCal();
    field.reset();
    resetTemporal();
    render(true);
    reveal();
  }
  function point(e) {
    const r = surface.getBoundingClientRect();
    return [core.clamp((e.clientX - r.left) / r.width), core.clamp((e.clientY - r.top) / r.height)];
  }
  async function readSubs(file) {
    if (!file) return;
    if (!hasFile) {
      status('Open a video before adding subtitles.', true);
      return;
    }
    const id = mediaId;
    try {
      if (file.size > 4000000) throw Error('Subtitle file is too large');
      const parsed = core.parseSubtitles(await file.text());
      if (id !== mediaId) return;
      if (!parsed.length) throw Error('No readable subtitle cues');
      cues = parsed;
      subsOn = true;
      $('cc').classList.add('active');
      $('cc').setAttribute('aria-pressed', 'true');
      subtitles();
      status(file.name + ' · ' + cues.length + ' subtitle cues', true);
    } catch (e) {
      status('Subtitle error: ' + e.message, true);
    }
  }
  function toggleSubs() {
    if (!cues.length) {
      $('subtitleFile').click();
      return;
    }
    subsOn = !subsOn;
    $('cc').classList.toggle('active', subsOn);
    $('cc').setAttribute('aria-pressed', String(subsOn));
    subtitles();
  }
  $('open2').onclick = () => choose();
  $('demo').onclick = () => {
    closeDrawer();
    if (!demoFile) {
      const data = Uint8Array.from(atob('/* DEMO */'), (c) => c.charCodeAt(0));
      demoFile = new File([data], 'Night rain · Demo.webm', {
        type: 'video/webm',
      });
    }
    addFiles([demoFile]);
  };
  $('returnHome').onclick = () => {
    closeDrawer();
    $('clearQueue').click();
    $('open2').focus();
  };
  $('addFiles').onclick = () => choose(true);
  $('file').onchange = () => {
    addFiles($('file').files, append);
    $('file').value = '';
    if (hasFile && drawer === 'playlist') closeDrawer();
  };
  $('playlistToggle').onclick = () => openDrawer('playlist');
  $('pictureToggle').onclick = () => openDrawer('picture');
  $('closeDrawer').onclick = closeDrawer;

  $('subtitleFile').onchange = () => {
    readSubs($('subtitleFile').files[0]);
    $('subtitleFile').value = '';
  };
  $('cc').onclick = (e) => (e.shiftKey ? $('subtitleFile').click() : toggleSubs());
  document.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (e.dataTransfer.types.includes('Files')) document.body.classList.add('dropping');
  });
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) document.body.classList.remove('dropping');
  });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    document.body.classList.remove('dropping');
    const f = Array.from(e.dataTransfer.files);
    const ref = f.find((x) => /\.(png|jpe?g|webp|json)$/i.test(x.name));
    if (ref && f.length === 1) {
      if (drawer !== 'picture') openDrawer('picture');
      $('profiles').open = true;
      loadReference(ref);
      return;
    }
    const subs = f.find((x) => /\.(srt|vtt)$/i.test(x.name));
    const movies = f.filter((x) => !/\.(srt|vtt|png|jpe?g|webp|json)$/i.test(x.name));
    if (movies.length) {
      closeDrawer();
      addFiles(movies);
    }
    if (subs) readSubs(subs);
  });
  $('prev').onclick = () => loadAt(index - 1);
  $('next').onclick = () => loadAt(index + 1);
  $('clearQueue').onclick = () => {
    savePosition();
    detach();
    queue = [];
    index = -1;
    updateQueue();
    setTransport(false);
    $('filename').textContent = $('filename').title = '';
    document.title = pageTitle;
    $('empty').hidden = false;
    $('emptyTitle').replaceChildren(...welcome.cloneNode(true).childNodes);
    $('emptyMessage').textContent = welcomeText;
    visual();
    time();
    status('Ready');
  };
  v.addEventListener('loadedmetadata', () => {
    if (!hasFile) return;
    if (!v.videoWidth || !v.videoHeight) {
      detach();
      setTransport(false);
      $('empty').hidden = false;
      $('emptyTitle').textContent = 'No video track found';
      $('emptyMessage').textContent = 'Choose a video with a supported picture track.';
      return;
    }
    size();
    updateScan();
    v.playbackRate = +$('speed').value;
    const rec = readResume()[fileKey(queue[index])];
    const start = $('resume').checked ? core.resumePoint(rec?.time, v.duration) : 0;
    if (start) {
      v.currentTime = start;
      status('Resumed at ' + fmt(start), true);
    } else status('Ready');
    $('sourceInfo').textContent = v.videoWidth + ' × ' + v.videoHeight;
    time();
  });
  v.addEventListener('loadeddata', () => {
    if (!hasFile || scanTask) return;
    render(true);
    v.play().catch(() => status('Press play to start'));
  });
  v.addEventListener('play', () => {
    stopScan();
    updateScan();
    setPlayIcon(true);
    schedule();
    reveal();
  });
  v.addEventListener('pause', () => {
    setPlayIcon(false);
    cancel();
    render(true);
    savePosition();
    reveal();
  });
  v.addEventListener('ended', () => {
    cancel();
    savePosition(true);
    if ($('repeat').checked || (queue[index] === demoFile && queue.length === 1)) {
      v.currentTime = 0;
      v.play().catch(() => {});
    } else if (index < queue.length - 1) loadAt(index + 1);
    else {
      setPlayIcon(false);
      status('Playback finished');
      reveal();
    }
  });
  v.addEventListener('timeupdate', time);
  v.addEventListener('seeking', resetTemporal);
  v.addEventListener('seeked', () => {
    time();
    render(true);
  });
  v.addEventListener('error', () => {
    if (!hasFile) return;
    cancel();
    hasFile = false;
    resetSurvey();
    setPlayIcon(false);
    setTransport(false);
    $('empty').hidden = false;
    $('emptyTitle').textContent = 'Unable to play this file';
    $('emptyMessage').textContent =
      'Try a browser-supported MP4 (H.264/AAC) or WebM. The format or codec may be unsupported.';
    status('Media decode error', true);
  });
  v.addEventListener('waiting', () => status('Buffering / decoding…'));
  v.addEventListener('playing', () => {
    status('Playing locally');
    reveal();
  });
  $('play').onclick = toggle;
  $('back').onclick = () => seekBy(-10);
  $('forward').onclick = () => seekBy(10);
  $('stop').onclick = () => {
    if (hasFile) {
      v.pause();
      v.currentTime = 0;
      savePosition(true);
    }
  };
  const tip = $('seekTip');
  function previewTime(e) {
    const rect = $('seek').getBoundingClientRect();
    const pct = core.clamp((e.clientX - rect.left) / rect.width);
    tip.style.left = 'clamp(34px,' + pct * 100 + '%,calc(100% - 34px))';
    tip.textContent = fmt(pct * +$('seek').max);
    tip.hidden = false;
  }
  $('seek').onpointermove = previewTime;
  $('seek').onpointerdown = previewTime;
  $('seek').onpointerleave = () => (tip.hidden = true);
  $('seek').onpointerup = () => (tip.hidden = true);
  $('seek').oninput = (e) => {
    scrubbing = true;
    reveal();
    $('time').textContent = fmt(+e.target.value);
  };
  $('seek').onchange = (e) => {
    scrubbing = false;
    if (hasFile) v.currentTime = +e.target.value;
    reveal();
  };
  $('seek').addEventListener('pointercancel', () => {
    scrubbing = false;
    reveal();
  });
  $('volume').oninput = (e) => {
    v.volume = +e.target.value;
    v.muted = false;
    muteIcon();
  };
  $('mute').onclick = mute;
  $('speed').onchange = (e) => (v.playbackRate = +e.target.value);
  $('full').onclick = full;
  document.addEventListener('fullscreenchange', () => {
    reveal();
    requestAnimationFrame(() => {
      size();
      render(true);
    });
  });
  layout.addEventListener('pointermove', pointerActivity);
  layout.addEventListener('pointerdown', pointerActivity);
  layout.addEventListener('focusin', reveal);
  window.addEventListener('resize', () => {
    reveal();
    size();
    render(true);
  });
  let clickTimer = 0;
  stage.addEventListener('click', (e) => {
    if (
      !hasFile ||
      selecting ||
      e.target.closest('button,#divider') ||
      e.detail > 1 ||
      e.defaultPrevented ||
      performance.now() < ignoreClickUntil
    )
      return;
    clearTimeout(clickTimer);
    clickTimer = setTimeout(toggle, 260);
  });
  stage.addEventListener('dblclick', (e) => {
    clearTimeout(clickTimer);
    if (
      hasFile &&
      !selecting &&
      !e.target.closest('button,#divider') &&
      performance.now() >= ignoreClickUntil
    )
      full();
  });
  $('shortcuts').onclick = () => {
    $('help').showModal();
    reveal();
  };
  $('closeHelp').onclick = () => $('help').close();
  $('help').onclose = reveal;
  $('help').onclick = (e) => {
    const rect = $('help').getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
      $('help').close();
  };
  function compare() {
    if (failed) return;
    if (+$('strength').value === 0) {
      $('strength').value = 75;
      paintRange($('strength'));
    }
    $('mode').value = $('mode').value === '2' ? '1' : '2';
    resetTemporal();
    render(true);
    reveal();
  }
  $('compare').onclick = compare;
  const divider = $('divider');
  divider.onpointerdown = (e) => {
    splitDrag = true;
    divider.setPointerCapture(e.pointerId);
    reveal();
    e.preventDefault();
  };
  divider.onpointermove = (e) => {
    if (!splitDrag) return;
    $('split').value = Math.round(point(e)[0] * 100);
    paintRange($('split'));
    render(true);
  };
  divider.onlostpointercapture = () => {
    splitDrag = false;
    reveal();
  };
  document.addEventListener('input', (e) => {
    if (e.target.type === 'range') paintRange(e.target);
  });
  document.addEventListener('change', (e) => {
    if (preferences.includes(e.target.id)) saveSettings();
  });

  $('quickMode').onclick = switchOriginal;
  $('profile').onchange = modeChange;
  for (const id of [
    'autoLight',
    'shadows',
    'highlights',
    'strength',
    'split',
    'mode',
    'quality',
    'scaling',
    'tone',
    'halo',
    'detail',
    'haze',
    'noise',
    'gamma',
    'lift',
    'veil',
    'hazeBoost',
    'calStrength',
    'uniformity',
    'autoField',
    'centerVeil',
    'edgeFalloff',
  ])
    $(id).addEventListener('input', () => {
      $('strengthVal').textContent = $('strength').value + '%';
      $('splitVal').textContent = $('split').value + '%';
      if (
        ['mode', 'autoLight', 'autoField', 'uniformity'].includes(id) ||
        (id === 'strength' && nativeMode())
      )
        resetTemporal();
      calInfo();
      render(true);
    });
  let ignoreClickUntil = 0,
    oldRoi = null;
  function cancelSelection() {
    if (oldRoi) roi = oldRoi;
    oldRoi = null;
    drag = null;
    selecting = false;
    stage.classList.remove('selecting');
    resetTemporal();
    render(true);
    reveal();
  }
  $('roi').onclick = () => {
    if (!hasFile || failed) {
      status('Open a video with enhancement available first.', true);
      return;
    }
    if (selecting) {
      cancelSelection();
      return;
    }
    oldRoi = [...roi];
    closeDrawer();
    if (nativeMode() && !failed) {
      $('profile').value = lastProfile;
      $('mode').value = '1';
    }
    $('mode').value = '1';
    selecting = true;
    stage.classList.add('selecting');
    status('Drag a rectangle over the screen.', true);
    visual();
    render(true);
  };
  surface.addEventListener('pointerdown', (e) => {
    if (!selecting) return;
    drag = point(e);
    surface.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  surface.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = point(e);
    roi = [
      Math.min(p[0], drag[0]),
      Math.min(p[1], drag[1]),
      Math.max(p[0], drag[0]),
      Math.max(p[1], drag[1]),
    ];
    visual();
  });
  surface.addEventListener('pointercancel', () => {
    if (selecting) cancelSelection();
  });
  surface.addEventListener('pointerup', () => {
    if (!drag) return;
    ignoreClickUntil = performance.now() + 400;
    oldRoi = null;
    resetSurvey();
    if (roi[2] - roi[0] < 0.04 || roi[3] - roi[1] < 0.04) roi = [0, 0, 1, 1];
    drag = null;
    selecting = false;
    stage.classList.remove('selecting');
    cal = null;
    automatic = false;
    actionId++;
    field.reset();
    calInfo();
    resetTemporal();
    render(true);
    reveal();
  });
  $('resetRoi').onclick = clearRoi;
  $('learnFrame').onclick = () => {
    try {
      if (!hasFile || !engine || failed || v.readyState < 2 || v.seeking)
        throw Error('Pause on a loaded black reference frame');
      v.pause();
      engine.upload(v, tier());
      const s = engine.analyse(roi),
        p = profiles.build(s, v.videoWidth / v.videoHeight, 'Paused at ' + fmt(v.currentTime));
      if (!p) throw Error('Choose a uniform dark title card');
      stats = s;
      setCal(p);
      status('Black reference learned from raw frame', true);
    } catch (e) {
      status(e.message, true);
    }
  };
  $('sampleProfile').onclick = () => {
    try {
      if (!hasFile) throw Error('Open the matching video first');
      setCal({ ...SampleBlackProfile });
      status('Approximate 9:48 sample profile loaded', true);
    } catch (e) {
      status(e.message, true);
    }
  };
  $('clearCal').onclick = () => {
    clearCal();
    $('autoLearn').checked = false;
    calInfo();
    status('Profile cleared · automatic learning paused', true);
  };
  $('useCal').onchange = () => {
    render(true);
    calInfo();
  };
  $('autoLearn').onchange = () => {
    finder.reset();
    if (automatic && !$('autoLearn').checked) clearCal();
    calInfo();
  };
  $('showGuide').onchange = guide;
  $('profiles').ontoggle = $('referenceTools').ontoggle = guide;
  function applyProfile(p) {
    try {
      setCal(p);
      status('Profile applied · toggle Apply profile to compare', true);
    } catch (e) {
      status(e.message, true);
      $('profileError').textContent = e.message;
    }
  }
  $('intervalProfile').onclick = () => applyProfile(IntervalProfile);
  $('useCandidate').onclick = () => {
    if (survey?.candidate) applyProfile(survey.candidate.profile);
  };
  $('loadCal').onclick = () => $('calFile').click();
  $('chooseImage').onclick = () => $('imageFile').click();
  async function loadReference(file) {
    if (!file) return;
    const seq = ++actionId;
    try {
      if (!hasFile) throw Error('Open the matching video first.');
      let p;
      if (/\.json$/i.test(file.name) || file.type === 'application/json') {
        if (file.size > 65536) throw Error('Profile must be under 64 KB.');
        p = profiles.read(await file.text());
      } else {
        if (!/\.(png|jpe?g|webp)$/i.test(file.name) || file.size > 32 * 1024 * 1024)
          throw Error('Choose a PNG, JPEG or WebP under 32 MB.');
        const image = await createImageBitmap(file);
        try {
          const w = 160,
            h = Math.round((w * image.height) / image.width);
          if (h < 30 || h > 800) throw Error('Unsupported image shape.');
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          ctx.setTransform(1, 0, 0, -1, 0, h);
          ctx.drawImage(image, 0, 0, w, h);
          const s = core.stats(ctx.getImageData(0, 0, w, h).data, w, h);
          p = profiles.build(s, image.width / image.height, 'Image reference', true);
          if (!p || (!s.card && s.edge > 0.02))
            throw Error('Choose a smooth dark background without player controls.');
        } finally {
          image.close();
        }
      }
      if (seq === actionId) applyProfile(p);
    } catch (e) {
      if (seq === actionId) status(e.message, true);
    }
  }
  for (const id of ['calFile', 'imageFile'])
    $(id).onchange = (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      loadReference(file);
    };
  $('applyJSON').onclick = () => {
    try {
      applyProfile(profiles.read($('pasteProfile').value));
    } catch (e) {
      $('profileError').textContent = e.message;
    }
  };
  $('copyPrompt').onclick = async () => {
    const text = profiles.prompt(v.videoWidth ? profiles.aspectOf(v.videoWidth / v.videoHeight, stats) : 0);
    try {
      await navigator.clipboard.writeText(text);
      status('Prompt copied. No image was shared.', true);
    } catch {
      $('promptText').hidden = false;
      $('promptText').value = text;
      $('promptText').select();
      status('Press Ctrl+C to copy the prompt.', true);
    }
  };
  $('saveFrame').onclick = () => {
    if (!hasFile || v.readyState < 2 || v.seeking) {
      status('Pause on a video frame first.', true);
      return;
    }
    v.pause();
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    const current = mediaId;
    c.toBlob((blob) => {
      if (current !== mediaId) return;
      if (!blob) {
        status('Could not save this frame.', true);
        return;
      }
      const a = document.createElement('a');
      a.download = 'FrameRestore-source.png';
      a.href = URL.createObjectURL(blob);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }, 'image/png');
  };
  $('saveCal').onclick = () => {
    if (!cal) return;
    const u = URL.createObjectURL(new Blob([profiles.serialize(cal)], { type: 'application/json' })),
      a = document.createElement('a');
    a.href = u;
    a.download = 'FrameRestore-black-profile.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 3000);
  };
  $('reset').onclick = () => {
    $('shadows').value = $('highlights').value = 0;
    $('autoLight').checked = true;
    $('autoLearn').checked = true;
    $('useCal').checked = true;
    $('showGuide').checked = false;
    $('profile').value = 'capture';
    lastProfile = 'capture';
    $('mode').value = '1';
    $('strength').value = 75;
    $('split').value = 50;
    $('quality').value = 'auto';
    $('scaling').value = 'auto';
    for (const x of ['tone', 'halo', 'haze', 'detail', 'uniformity', 'autoField']) $(x).checked = true;
    $('noise').checked = false;
    for (const x of ['hazeBoost', 'veil', 'centerVeil', 'edgeFalloff', 'lift']) $(x).value = 0;
    $('gamma').value = 1;
    $('calStrength').value = 70;
    $('strengthVal').textContent = '75%';
    $('splitVal').textContent = '50%';
    $('projectorOptions').hidden = true;
    clearRoi();
    refreshSettings();
    saveSettings();
    status('Picture settings reset', true);
  };
  document.addEventListener('keydown', (e) => {
    if ($('help').open || e.target.tagName === 'TEXTAREA') return;
    if (e.key === '?') {
      e.preventDefault();
      $('shortcuts').click();
      return;
    }
    if (e.key === 'Escape') {
      if (selecting) cancelSelection();
      else closeDrawer();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      choose();
      return;
    }
    reveal();
    if (!hasFile || e.ctrlKey || e.metaKey || e.altKey) return;
    if (
      e.target.tagName === 'TEXTAREA' ||
      (['SELECT', 'INPUT'].includes(e.target.tagName) &&
        !['f', 'o', 'c', 'm'].includes(e.key.toLowerCase()) &&
        !(e.key === ' ' && e.target.type === 'range'))
    )
      return;
    if (e.target.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
    let used = true;
    switch (e.key.toLowerCase()) {
      case ' ':
        toggle();
        break;
      case 'f':
        full();
        break;
      case 'o':
        switchOriginal();
        break;
      case 'c':
        compare();
        break;
      case 'm':
        mute();
        break;
      case 'arrowleft':
        seekBy(-10);
        break;
      case 'arrowright':
        seekBy(10);
        break;
      case 'arrowup':
      case 'arrowdown':
        v.muted = false;
        v.volume = core.clamp(v.volume + (e.key === 'ArrowUp' ? 0.05 : -0.05));
        $('volume').value = v.volume;
        muteIcon();
        saveSettings();
        break;
      default:
        used = false;
    }
    if (used) {
      e.preventDefault();
      reveal();
    }
  });
  new ResizeObserver(() => {
    size();
    render(true);
  }).observe(stage);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    failed = true;
    stopScan();
    updateScan();
    visual();
    resetTemporal();
    status('GPU context lost · original playback continues', true);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    makeEngine();
    resetTemporal();
    updateScan();
    render(true);
    if (!failed) status('GPU restored', true);
  });
  function metrics() {
    const now = performance.now(),
      dt = (now - prevMetricTime) / 1000;
    if (dt > 0) fps = (frames - prevFrames) / dt;
    prevMetricTime = now;
    prevFrames = frames;
    const q = v.getVideoPlaybackQuality?.();
    const sorted = times.slice().sort((a, b) => a - b),
      p95 = sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)],
      p = controller.params;
    if (
      q &&
      prevQuality &&
      !v.paused &&
      !nativeMode() &&
      $('quality').value === 'auto' &&
      now - lastTier > 5000
    ) {
      const total = q.totalVideoFrames - prevQuality.totalVideoFrames,
        drop = q.droppedVideoFrames - prevQuality.droppedVideoFrames;
      if (total > 0 && drop / total > 0.035 && quality !== 'performance') {
        quality = 'performance';
        lastTier = now;
      } else if (total > 0 && drop === 0 && quality === 'performance' && now - lastTier > 15000 && p95 < 9) {
        quality = 'balanced';
        lastTier = now;
      }
    }
    prevQuality = q;
    $('metrics').textContent = [
      engine?.renderer || 'GPU unavailable',
      `Source: ${v.videoWidth || 0}×${v.videoHeight || 0}`,
      nativeMode() ? 'Rendering: native / original' : `Render callbacks: ${frames} · ${fps.toFixed(1)}/s`,
      `Output: ${engine?.g.drawingBufferWidth || canvas.width}×${engine?.g.drawingBufferHeight || canvas.height} backing pixels · DPR ${devicePixelRatio || 1}`,
      `Intermediate: ${engine?.floatTargets ? '16-bit float' : '8-bit'} · Scaling: ${$('scaling').value === 'auto' ? 'fidelity' : 'linear'}`,
      `Decoder frames: ${q?.totalVideoFrames ?? 'n/a'} · dropped: ${q?.droppedVideoFrames ?? 'n/a'}`,
      `CPU submit p95: ${p95?.toFixed(2) ?? 'n/a'} ms`,
      `GPU render sample: ${engine?.gpuMs?.toFixed(2) ?? 'n/a'} ms`,
      `Tier: ${tier()}`,
      `Live samples: ${sampleCount} · ${engine?.noAsync ? 'sync' : 'buffered'} · scan: ${survey?.count || 0}`,
      `Shadow gain: ${options().params.shadows.toFixed(2)} · highlight cut: ${options().params.highlights.toFixed(2)}`,
      `Floor: ${p.floor.toFixed(4)} · halo: ${p.halo.toFixed(3)} · dehaze: ${p.haze.toFixed(3)}`,
      `Reference: ${cal?.name || 'none'} · scale ${calScale.toFixed(2)}`,
      `Scene: ${p.status}`,
      `Title background correction: ${p.card ? Math.round(p.card.amount * 100) + '%' : 'inactive'}`,
    ].join('\n');
  }
  setInterval(metrics, 1000);
  setInterval(() => {
    if (!v.paused) savePosition();
  }, 15000);
  $('bench').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('metrics').textContent);
      status('Diagnostics copied', true);
    } catch {
      status('Select and copy the diagnostics text', true);
    }
  };
  window.addEventListener('pagehide', () => {
    savePosition();
    stopScan();
    cancel();
    v.pause();
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    engine?.dispose();
  });
  $('resume').addEventListener('change', () => {
    if (!$('resume').checked)
      try {
        localStorage.removeItem('FrameRestore.resume.v1');
      } catch {}
  });
  loadSettings();
  refreshSettings();
  muteIcon();
  updateScan();
  setTransport(false);
  updateQueue();
  calInfo();
  size();
  visual();
})();
