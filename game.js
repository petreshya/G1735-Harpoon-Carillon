(() => {
  'use strict';

  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d');
  const status = document.querySelector('#status');
  const levelLabel = document.querySelector('#level-label');
  const overlay = document.querySelector('#overlay');
  const W = canvas.width;
  const H = canvas.height;

  const LEVELS = [
    { name: 'Calm Approach', time: 100, fogRate: 0.18, chord: [0, 2, 4], bells: [210, 390, 570], lanes: [420] },
    { name: 'Split Current', time: 82, fogRate: 0.34, chord: [1, 3, 5], bells: [180, 335, 505, 680], lanes: [330, 485] }
  ];
  const game = { mode: 'playing', level: 0, time: 0, fog: 0, bells: [], particles: [], waves: [], cable: null, targetIndex: 0, aim: { x: 480, y: 300 }, keys: new Set() };
  let previous = 0;

  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * W / rect.width, y: (event.clientY - rect.top) * H / rect.height };
  }

  canvas.addEventListener('pointermove', (event) => { game.aim = pointerPosition(event); });
  canvas.addEventListener('pointerdown', (event) => {
    game.aim = pointerPosition(event);
    if (game.mode === 'playing') launchHarpoon();
  });
  window.addEventListener('keydown', (event) => {
    game.keys.add(event.code);
    if (['Space', 'ArrowUp', 'ArrowDown'].includes(event.code)) event.preventDefault();
    if (event.code === 'KeyR') resetLevel();
    if (event.code === 'Digit1') resetLevel(0);
    if (event.code === 'Digit2') resetLevel(1);
    if (event.code === 'Space') strikeCable();
  });
  window.addEventListener('keyup', (event) => game.keys.delete(event.code));

  function launchHarpoon() {
    game.cable = { x: 155, y: 430, vx: (game.aim.x - 155) * 1.8, vy: (game.aim.y - 430) * 1.8, length: 0, state: 'flying' };
  }

  function strikeCable() {
    if (game.cable) game.cable.state = game.cable.state === 'latched' ? 'retracting' : 'flying';
  }

  function resetLevel(index = game.level) {
    game.level = index;
    game.mode = 'playing';
    game.time = 0;
    game.fog = 0;
    game.targetIndex = 0;
    const level = LEVELS[index];
    game.bells = level.bells.map((x, i) => ({ x, y: level.lanes[i % level.lanes.length], pitch: (i + index) % 7, phase: 0, hit: false }));
    overlay.textContent = '';
    levelLabel.textContent = `LEVEL 0${index + 1}`;
    status.textContent = 'Strike the bells in the glowing chord.';
  }

  function update(dt) {
    if (game.mode !== 'playing') return;
    game.time += dt;
    game.fog = Math.min(1, game.time * LEVELS[game.level].fogRate / 100);
  }

  function draw() {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#9ed3d3');
    sky.addColorStop(1, '#e1d8b8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
  }

  function frame(now) {
    const dt = Math.min((now - previous) / 1000 || 0, 0.05);
    previous = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  resetLevel();
  requestAnimationFrame(frame);
})();
