import { createGarland } from './holiday-garland.js';

const SNOWFLAKES = ['❄', '❅', '❆'];
const FLAKE_INTERVAL = 43;
const FLAKE_SPACING = 10;
const MAX_FLAKES = 44;

const randomBetween = (min, max) => min + Math.random() * (max - min);

export function setupHolidayMotion(app) {
  const toggle = app.querySelector('#holiday-motion');
  const trail = app.querySelector('.cursor-snow');
  const garlands = Array.from(app.querySelectorAll('.winter-margin-garland'), canvas => {
    const art = canvas.parentElement;
    const mirrored = Boolean(canvas.closest('.winter-margin-right'));
    return {
      ...createGarland(canvas, art.querySelector('.winter-margin-end'), mirrored),
      hitArea: art.querySelector('.winter-margin-hit'),
      mirrored,
    };
  });
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let paused = false;
  let lastFlake;

  function updateMotion() {
    const active = !paused && !reducedMotion.matches;
    for (const garland of garlands) garland.setEnabled(active);
    if (!active) {
      trail.replaceChildren();
      lastFlake = undefined;
    }
  }

  toggle.addEventListener('click', () => {
    paused = app.classList.toggle('holiday-paused');
    const label = paused ? 'Включить новогоднюю анимацию' : 'Приостановить новогоднюю анимацию';
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    updateMotion();
  });
  reducedMotion.addEventListener('change', updateMotion);
  updateMotion();

  trail.addEventListener('animationend', event => event.target.remove());
  window.addEventListener('pointermove', ({pointerType, clientX, clientY, timeStamp}) => {
    if (paused || reducedMotion.matches || pointerType !== 'mouse' || trail.childElementCount >= MAX_FLAKES) return;
    const dx = lastFlake ? clientX - lastFlake.x : 0;
    const dy = lastFlake ? clientY - lastFlake.y : 0;
    if (lastFlake && (timeStamp - lastFlake.time < FLAKE_INTERVAL || Math.hypot(dx, dy) < FLAKE_SPACING)) return;
    lastFlake = {x: clientX, y: clientY, time: timeStamp};

    const flake = document.createElement('span');
    flake.textContent = `${SNOWFLAKES[Math.floor(Math.random() * SNOWFLAKES.length)]}\uFE0E`;
    flake.style.left = `${clientX}px`;
    flake.style.top = `${clientY}px`;
    flake.style.fontSize = `${randomBetween(12, 18)}px`;
    flake.style.animationDuration = `${randomBetween(1300, 1850)}ms`;
    flake.style.setProperty('--flake-drift', `${randomBetween(-17, 17) - Math.sign(dx) * 9}px`);
    flake.style.setProperty('--flake-fall', `${randomBetween(20, 42)}px`);
    flake.style.setProperty('--flake-spin', `${randomBetween(-55, 55)}deg`);
    trail.append(flake);
  }, {passive: true});

  for (const {hitArea, mirrored, sway} of garlands) {
    hitArea.addEventListener('pointerenter', event => {
      if (paused || reducedMotion.matches || event.pointerType !== 'mouse') return;
      const {left, top, width, height} = hitArea.getBoundingClientRect();
      const direction = (event.clientX < left + width / 2 ? -1 : 1) * (mirrored ? -1 : 1);
      sway(-direction, (event.clientY - top) / height);
    });
  }
}
