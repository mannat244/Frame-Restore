// Small inline icons keep the file usable offline and at high DPI.
const playerIcon = (key) => {
  const paths = {
    folder: 'M3 17V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v1M3 18l2-7h17l-2 8a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2Z',
    list: 'M3 5h17M3 11h10M3 17h7M16 13l6 4-6 4Z',
    cc: 'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM10 10a2.5 2.5 0 0 0-4 2 2.5 2.5 0 0 0 4 2m8-4a2.5 2.5 0 0 0-4 2 2.5 2.5 0 0 0 4 2',
    sliders: 'M3 7h3m6 0h9M3 17h9m6 0h3M6 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0m6 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    keys: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
    full: 'M9 4H4v5m0 6v5h5m6 0h5v-5m0-6V4h-5',
    exit: 'M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4',
    prev: 'M5 5v14M19 5 9 12l10 7Z',
    next: 'M19 5v14M5 5l10 7-10 7Z',
    play: 'M6.5 4.6Q6.5 3 8 3.9l12 7.2q1.5.9 0 1.8L8 20.1q-1.5.9-1.5-.7Z',
    pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
    stop: 'M6 6h12v12H6z',
    back: 'M4.5 3v5h5M5 7.5a9 9 0 1 1-1 8',
    forward: 'M19.5 3v5h-5M19 7.5a9 9 0 1 0 1 8',
    sound: 'M3 9h4l5-4v14l-5-4H3ZM16 8.5q3 3.5 0 7M19 5q6 7 0 14',
    mute: 'M3 9h4l5-4v14l-5-4H3ZM16 10l5 5m0-5-5 5',
    close: 'M6 6l12 12M6 18 18 6',
    split: 'M12 2v20M9 5H4q-1 0-1 1v12q0 1 1 1h5M15 5h5q1 0 1 1v12q0 1-1 1h-5',
    wipe: 'M8 8l-4 4 4 4m8-8 4 4-4 4',
    lock: 'M7 10V8a5 5 0 0 1 10 0v2M6 10h12q2 0 2 2v8H4v-8q0-2 2-2ZM12 14v2',
    reset: 'M3 4v6h6M4 9a9 9 0 1 1 0 7',
  };
  const fill = ['play', 'pause', 'prev', 'next', 'stop'].includes(key) ? 'currentColor' : 'none';
  const count = ['back', 'forward'].includes(key)
    ? '<text x="12" y="17" fill="currentColor" stroke="none" text-anchor="middle" font-size="9.25" font-weight="600">10</text>'
    : '';
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="' +
    fill +
    '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[key] +
    '"/>' +
    count +
    '</svg>'
  );
};
for (const el of document.querySelectorAll('[data-icon]'))
  el.insertAdjacentHTML('afterbegin', playerIcon(el.dataset.icon));
