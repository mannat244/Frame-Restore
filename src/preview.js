// The landing image is an illustration. Play demo uses the video pipeline instead.
(() => {
  const handle = document.getElementById('sampleSplit');
  const home = document.getElementById('empty');
  const intro = document.getElementById('intro');
  let pos = 53;
  function place(n) {
    pos = Math.round(Math.max(5, Math.min(95, n)));
    home.style.setProperty('--split', pos + '%');
    handle.setAttribute('aria-valuenow', pos);
    handle.setAttribute('aria-valuetext', pos + '% before, ' + (100 - pos) + '% after');
    document.getElementById('sampleLabels').hidden = Math.min(pos, 100 - pos) * home.clientWidth < 11200;
  }
  function avoidText() {
    if (home.hidden) return;
    const box = intro.getBoundingClientRect();
    const button = handle.firstElementChild.getBoundingClientRect();
    if (button.left < box.right + 12 && button.bottom > box.top - 12 && button.top < box.bottom + 12)
      place(53);
  }
  handle.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    handle.setPointerCapture(e.pointerId);
    home.classList.add('dragPreview');
    e.preventDefault();
  };
  handle.onpointermove = (e) => {
    if (handle.hasPointerCapture(e.pointerId)) place((e.clientX / home.clientWidth) * 100);
  };
  handle.onlostpointercapture = () => {
    home.classList.remove('dragPreview');
    avoidText();
  };
  handle.onkeydown = (e) => {
    const target = {
      ArrowLeft: pos - 2,
      ArrowRight: pos + 2,
      Home: 5,
      End: 95,
    }[e.key];
    if (target == null) return;
    e.preventDefault();
    home.classList.add('dragPreview');
    place(target);
  };
  handle.onblur = () => {
    home.classList.remove('dragPreview');
    avoidText();
  };
  new ResizeObserver(() => {
    place(pos);
    avoidText();
  }).observe(home);
})();
