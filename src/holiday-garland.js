const SEGMENTS = 24;
const SWAY_DURATION = 1.65;
const END_ROOM = 58;
const REST = {x: 0, y: 0};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function stretched(pull, progress) {
  return {x: pull.x * progress ** 1.45, y: pull.y * progress ** 1.7};
}

export function createGarland(canvas, end, mirrored) {
  const context = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let frame = 0;
  let endOffset = REST;
  let drag;

  function draw(displacement) {
    if (!width || !height) return;
    context.clearRect(0, 0, width, height);
    const length = Math.max(12, height - END_ROOM);
    const points = Array.from({length: SEGMENTS + 1}, (_, index) => {
      const progress = index / SEGMENTS;
      const {x, y} = displacement?.(progress) ?? REST;
      const bend = Math.sin(progress * Math.PI * 2) * 2 * progress;
      return {
        x: clamp(width / 2 + bend + x, 6, width - 6),
        y: length * progress + y,
      };
    });
    const tip = points[SEGMENTS];
    end.style.left = `${tip.x}px`;
    end.style.top = `${tip.y}px`;
    endOffset = {x: tip.x - width / 2, y: tip.y - length};

    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (const {x, y} of points.slice(1)) context.lineTo(x, y);
    context.lineWidth = 1.15;
    context.lineJoin = 'round';
    context.strokeStyle = '#a4825f';
    context.stroke();

    for (let index = 2; index < SEGMENTS; index += 4) {
      const {x, y} = points[index];
      const warm = index % 8 === 2;
      context.fillStyle = '#765338';
      context.fillRect(x - 1.15, y - 3.5, 2.3, 2.5);
      context.beginPath();
      context.ellipse(x, y + 1, 2.5, 3.1, 0, 0, Math.PI * 2);
      context.fillStyle = warm ? '#ffe4a0' : '#ffc595';
      context.shadowColor = warm ? '#f8ae43' : '#ea8554';
      context.shadowBlur = 5;
      context.fill();
      context.shadowBlur = 0;
      context.lineWidth = .65;
      context.strokeStyle = warm ? '#b88443' : '#ad6c4a';
      context.stroke();
    }
  }

  const resizeObserver = new ResizeObserver(() => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const pixelRatio = Math.min(window.devicePixelRatio, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    if (!width || !height) settle();
    else if (drag) draw(progress => stretched(drag.pull, progress));
    else draw();
  });
  resizeObserver.observe(canvas);

  function stopFrame() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function clearDrag() {
    if (!drag) return;
    const {pointerId} = drag;
    drag = undefined;
    end.classList.remove('is-pulling');
    if (end.hasPointerCapture(pointerId)) end.releasePointerCapture(pointerId);
  }

  function settle() {
    stopFrame();
    clearDrag();
    draw();
  }

  function animateOver(duration, render) {
    stopFrame();
    const started = performance.now();

    function animate(now) {
      const elapsed = Math.max(0, (now - started) / 1000);
      if (elapsed >= duration || !height) {
        settle();
        return;
      }
      render(elapsed);
      frame = requestAnimationFrame(animate);
    }
    frame = requestAnimationFrame(animate);
  }

  function sway(direction, touchPoint) {
    if (frame || drag || !width || !height) return;
    const amplitude = Math.min(width / 2 - 7, 27);
    animateOver(SWAY_DURATION, elapsed => draw(progress => {
      const distance = Math.abs(progress - touchPoint);
      const localTime = elapsed - distance * .54;
      if (localTime < 0) return REST;
      const decay = Math.exp(-localTime * 3.8) * (1 - distance * .5);
      const anchoring = Math.min(1, progress * 5);
      return {x: direction * amplitude * anchoring * decay * Math.sin(localTime * Math.PI * 5), y: 0};
    }));
  }

  function rebound(pull) {
    const strength = Math.min(1, Math.hypot(pull.x, pull.y) / 28);
    const kick = Math.min(13, width / 2 - 7) * strength * (Math.sign(pull.x) || 1);
    animateOver(1.5, elapsed => draw(progress => {
      const localTime = Math.max(0, elapsed - (1 - progress) * .32);
      const decay = Math.exp(-localTime * 5);
      const spring = Math.cos(localTime * 17) * decay;
      const offset = stretched(pull, progress);
      const wave = kick * progress * Math.sin(localTime * 21) * decay;
      return {x: offset.x * spring + wave, y: offset.y * spring};
    }));
  }

  end.addEventListener('pointerdown', event => {
    if (end.disabled || event.button !== 0 || drag) return;
    stopFrame();
    end.setPointerCapture(event.pointerId);
    drag = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      start: endOffset,
      pull: endOffset,
    };
    end.classList.add('is-pulling');
    draw(progress => stretched(drag.pull, progress));
  });
  end.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.pointerId) return;
    const room = width / 2 - 7;
    const dx = (event.clientX - drag.x) * (mirrored ? -1 : 1);
    drag.pull = {
      x: clamp(drag.start.x + dx * .8, -room, room),
      y: clamp(drag.start.y + (event.clientY - drag.y) * .8, -16, 40),
    };
    draw(progress => stretched(drag.pull, progress));
  });
  end.addEventListener('pointerup', event => {
    if (event.pointerId !== drag?.pointerId) return;
    const {pull} = drag;
    clearDrag();
    rebound(Math.hypot(pull.x, pull.y) < 2 ? {x: 0, y: 22} : pull);
  });
  end.addEventListener('pointercancel', event => {
    if (event.pointerId === drag?.pointerId) settle();
  });
  end.addEventListener('lostpointercapture', event => {
    if (event.pointerId === drag?.pointerId) settle();
  });
  end.addEventListener('click', event => {
    if (event.detail === 0 && !end.disabled) rebound({x: 0, y: 22});
  });

  return {
    sway,
    setEnabled(enabled) {
      end.disabled = !enabled;
      if (!enabled) settle();
    },
  };
}
