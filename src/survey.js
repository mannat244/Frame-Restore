// A separate muted element seeks only while normal playback is paused. It never plays.
// No frames, filenames or survey values are written to storage.
async function surveyVideo(url, roi, signal, progress) {
  const probe = document.createElement('video');
  probe.muted = true;
  probe.preload = 'auto';
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const waitFor = (event, action) =>
    new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
        probe.removeEventListener(event, success);
        probe.removeEventListener('error', error);
      };
      const success = () => {
        cleanup();
        resolve();
      };
      const error = () => {
        cleanup();
        reject(Error('Scan interrupted. Live analysis is still available.'));
      };
      const abort = () => {
        cleanup();
        reject(signal.reason);
      };
      const timer = setTimeout(error, 12000);
      signal.addEventListener('abort', abort);
      probe.addEventListener(event, success);
      probe.addEventListener('error', error);
      if (signal.aborted) abort();
      else
        try {
          action();
        } catch {
          error();
        }
    });
  try {
    await waitFor('loadeddata', () => (probe.src = url));
    const times = FrameCore.surveyTimes(probe.duration);
    const w = (context.canvas.width = 160),
      h = (context.canvas.height = Math.max(1, Math.round((160 * probe.videoHeight) / probe.videoWidth)));
    // FrameCore expects the origin at the bottom like gl.readPixels.
    context.setTransform(1, 0, 0, -1, 0, h);
    const field = new FrameCore.FieldEstimator(),
      levels = [];
    let candidate=null;
    for (const [i, t] of times.entries()) {
      await waitFor('seeked', () => (probe.currentTime = t));
      context.drawImage(probe, 0, 0, w, h);
      const s = FrameCore.stats(context.getImageData(0, 0, w, h).data, w, h, roi);
      if(s?.card?.score>=.8 && s.median>=14){
        const profile=FrameProfiles.build(s,probe.videoWidth/probe.videoHeight,'Scan · '+FrameCore.formatClock(t),true)
        if(profile&&profile.rmse<=.026&&profile.coverage>=.8){
          const score=s.card.score*profile.coverage*(1-profile.rmse/.04)
          if(!candidate||candidate.score<score)candidate={profile,score,time:t}
        }
      }
      if (s && !s.card && s.high - s.low >= 7) {
        levels.push(s.median);
        field.update(s, t);
      }
      progress(i + 1, times.length);
    }
    return { candidate, field, reference: FrameCore.summarize(levels), count: times.length };
  } finally {
    probe.removeAttribute('src');
    probe.load();
  }
}
