(() => {
  'use strict';

  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d');
  const status = document.querySelector('#status');
  const levelLabel = document.querySelector('#level-label');
  const overlay = document.querySelector('#overlay');
  const muteButton = document.querySelector('#mute-button');
  const levelSelect = document.querySelector('#level-select');
  const retryButton = document.querySelector('#retry-button');
  const nextButton = document.querySelector('#next-button');
  const timerLabel = document.querySelector('#timer-label');
  const fogMeter = document.querySelector('#fog-meter');
  const cableLabel = document.querySelector('#cable-label');
  const chordLabel = document.querySelector('#chord-label');
  const W = canvas.width;
  const H = canvas.height;
  const fogTexture = document.createElement('canvas');
  fogTexture.width = 600;
  fogTexture.height = H;
  const fogTextureCtx = fogTexture.getContext('2d');
  fogTextureCtx.filter = 'blur(18px)';
  for (let i = 0; i < 8; i++) {
    fogTextureCtx.fillStyle = i % 2 ? '#f0f3e5a0' : '#e1eee5a0';
    fogTextureCtx.beginPath();
    fogTextureCtx.ellipse(40 + i * 82, 90 + (i % 3) * 145, 105, 38, 0, 0, Math.PI * 2);
    fogTextureCtx.fill();
  }
  fogTextureCtx.filter = 'none';

  const LEVELS = [
    { name: 'Calm Approach', time: 100, fogRate: 0.18, targets: [[0, 2, 4]], gates: [830], bells: [210, 390, 570], lanes: [420] },
    { name: 'Split Current', time: 82, fogRate: 0.34, targets: [[1, 3, 5], [5, 3, 1]], gates: [760, 880], bells: [180, 335, 505, 680], lanes: [330, 485] }
  ];
  const game = { mode: 'playing', level: 0, time: 0, fog: 0, bells: [], particles: [], waves: [], cable: null, snappedUntil: 0, targetIndex: 0, aim: { x: 480, y: 300 }, keys: new Set(), muted: false, audio: null };
  let previous = 0;

  muteButton.addEventListener('click', () => {
    game.muted = !game.muted;
    muteButton.textContent = game.muted ? 'Sound off' : 'Sound on';
    muteButton.setAttribute('aria-pressed', String(game.muted));
  });
  levelSelect.addEventListener('change', () => resetLevel(Number(levelSelect.value)));
  retryButton.addEventListener('click', () => resetLevel());
  nextButton.addEventListener('click', () => resetLevel(Math.min(game.level + 1, LEVELS.length - 1)));

  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * W / rect.width, y: (event.clientY - rect.top) * H / rect.height };
  }

  canvas.addEventListener('pointermove', (event) => { game.aim = pointerPosition(event); });
  canvas.addEventListener('pointerdown', (event) => {
    game.aim = pointerPosition(event);
    if (game.mode === 'playing' && !game.cable && game.time >= game.snappedUntil) launchHarpoon();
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
  window.addEventListener('blur', () => game.keys.clear());

  function launchHarpoon() {
    const dx = game.aim.x - 155;
    const dy = game.aim.y - 430;
    const distance = Math.max(1, Math.hypot(dx, dy));
    const flightTime = Math.min(1.05, Math.max(0.18, distance / 510));
    game.cable = { x: 155, y: 430, vx: dx / flightTime, vy: dy / flightTime - 180 * flightTime, length: 0, restLength: 0, tension: 0, stress: 0, state: 'flying', maxLength: 640, anchorX: 155, anchorY: 430 };
    game.guideStep = Math.max(game.guideStep, 1);
  }

  function strikeCable() {
    if (!game.cable) return;
    if (game.cable.state === 'latched') {
      const bell = game.bells.find((item) => Math.hypot(item.x - game.cable.x, item.y - game.cable.y) < 90);
      if (bell) strikeBell(bell);
      else game.cable.state = 'retracting';
    } else if (game.cable.state !== 'snapped') game.cable.state = 'retracting';
  }

  function strikeBell(bell) {
    bell.vibration = 1;
    bell.hit = true;
    game.guideStep = Math.max(game.guideStep, 2);
    game.waves.push({ x: bell.x, y: bell.y - 8, radius: 14, life: 1, color: '#f5d477' });
    for (let i = 0; i < 7; i++) {
      const angle = Math.PI * 2 * i / 7;
      game.particles.push({ x: bell.x, y: bell.y, vx: Math.cos(angle) * 55, vy: Math.sin(angle) * 55, life: 0.55, color: '#f6df9d' });
    }
    playTone(bell.frequency);
    const level = LEVELS[game.level];
    const chord = level.targets[game.activeGate];
    if (bell.pitch === chord[game.targetIndex]) {
      if (game.targetIndex === 0) game.chordDeadline = game.time + 4.2;
      game.targetIndex++;
      if (game.targetIndex === chord.length) {
        game.chordComplete = true;
        playTone(bell.frequency * 1.5, 1.6);
        game.gates[game.activeGate].open = true;
          game.waves.push({ x: game.gates[game.activeGate].x, y: game.gates[game.activeGate].y - 35, radius: 20, life: 1.4, color: '#a7e8c1' });
        game.activeGate++;
        game.targetIndex = 0;
        status.textContent = game.activeGate < game.gates.length ? `Gate open. Tune lane ${game.activeGate + 1}.` : 'All acoustic gates are open!';
      } else status.textContent = `Chord ${game.targetIndex}/${chord.length}: keep the cadence.`;
    } else {
      game.targetIndex = 0;
      game.chordComplete = false;
      status.textContent = 'Wrong note. Listen and try the sequence again.';
    }
  }

  function playTone(frequency, duration = 1) {
    if (game.muted) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    game.audio ||= new Audio();
    if (game.audio.state === 'suspended') game.audio.resume();
    const now = game.audio.currentTime;
    for (const [ratio, volume, type] of [[1, 0.13, 'sine'], [2.01, 0.035, 'triangle']]) {
      const oscillator = game.audio.createOscillator();
      const gain = game.audio.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency * ratio, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      oscillator.connect(gain); gain.connect(game.audio.destination);
      oscillator.start(now); oscillator.stop(now + duration + 0.03);
    }
  }

  function resetLevel(index = game.level) {
    index = Math.max(0, Math.min(LEVELS.length - 1, index));
    game.level = index;
    game.mode = 'playing';
    game.time = 0;
    game.fog = 0;
    game.targetIndex = 0;
    game.guideStep = 0;
    game.cable = null;
    game.snappedUntil = 0;
    game.particles.length = 0;
    game.waves.length = 0;
    const level = LEVELS[index];
    game.activeGate = 0;
    game.gates = level.gates.map((x, i) => ({ x, y: level.lanes[i % level.lanes.length], open: false }));
    game.bells = level.bells.map((x, i) => {
      const pitch = level.targets[0][i % level.targets[0].length];
      return { x, y: level.lanes[i % level.lanes.length], pitch, frequency: 220 * Math.pow(2, pitch / 12), phase: 0, vibration: 0, hit: false };
    });
    game.chordDeadline = 0;
    game.chordComplete = false;
    overlay.textContent = '';
    levelLabel.textContent = `LEVEL 0${index + 1}`;
    levelSelect.value = String(index);
    nextButton.hidden = true;
    status.textContent = 'Strike the bells in the glowing chord.';
  }

  function update(dt) {
    if (game.mode !== 'playing') { updateHud(); return; }
    game.time += dt;
    game.fog = Math.min(1, game.time * LEVELS[game.level].fogRate / 20);
    if (game.activeGate >= game.gates.length) {
      finishGame('won', 'THE DOCKS RESONATE\nAll acoustic gates are open. Press R to play again.');
      updateHud();
      return;
    }
    if (game.time >= LEVELS[game.level].time || game.fog >= 0.98) {
      finishGame('lost', 'LOST IN THE FOG\nThe target tones are gone. Press R to retry.');
      updateHud();
      return;
    }
    updateCable(dt);
    for (let i = game.waves.length - 1; i >= 0; i--) {
      const wave = game.waves[i];
      wave.radius += 100 * dt;
      wave.life -= dt;
      if (wave.life <= 0) game.waves.splice(i, 1);
    }
    for (let i = game.particles.length - 1; i >= 0; i--) {
      const particle = game.particles[i];
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.life -= dt;
      if (particle.life <= 0) game.particles.splice(i, 1);
    }
    for (const bell of game.bells) {
      bell.phase += dt * (2 + bell.pitch * 0.1);
      bell.vibration = Math.max(0, bell.vibration - dt * 2.4);
    }
    if (game.targetIndex > 0 && game.time > game.chordDeadline) {
      game.targetIndex = 0;
      status.textContent = 'Chord faded. Begin the sequence again.';
    }
    updateHud();
  }

  function finishGame(result, message) {
    game.mode = result;
    overlay.textContent = message;
    nextButton.hidden = result !== 'won' || game.level >= LEVELS.length - 1;
    status.textContent = result === 'won' ? 'Gate sequence complete.' : 'The sky has hidden the far dock.';
  }

  function updateHud() {
    const level = LEVELS[game.level];
    timerLabel.textContent = `TIME ${Math.max(0, Math.ceil(level.time - game.time))}`;
    fogMeter.value = Math.round(game.fog * 100);
    cableLabel.textContent = game.cable ? `CABLE ${game.cable.state.toUpperCase()} ${Math.round(game.cable.stress * 100)}%` : 'CABLE READY';
    const activeChord = level.targets[game.activeGate] || level.targets[level.targets.length - 1];
    chordLabel.textContent = `CHORD ${Math.min(game.targetIndex, activeChord.length)}/${activeChord.length} | GATES ${game.gates.filter((gate) => gate.open).length}/${game.gates.length}`;
  }

  function updateCable(dt) {
    const cable = game.cable;
    if (!cable) return;
    if (cable.state === 'snapped') {
      if (game.time >= game.snappedUntil) game.cable = null;
      return;
    }
    if (cable.state === 'flying') {
      cable.vy += 360 * dt;
      cable.x += cable.vx * dt;
      cable.y += cable.vy * dt;
      cable.length = Math.hypot(cable.x - cable.anchorX, cable.y - cable.anchorY);
      const struckBell = game.bells.find((bell) => Math.hypot(cable.x - bell.x, cable.y - (bell.y - 8)) < 28);
      if (struckBell) {
        strikeBell(struckBell);
        cable.state = 'retracting';
      }
      if (!struckBell && cable.y >= 485 && cable.x > 320 && cable.x < 610) {
        cable.y = 485;
        cable.state = 'latched';
        cable.restLength = cable.length;
        cable.vx = 0;
        cable.vy = 0;
      } else if (cable.length > cable.maxLength || cable.x < 0 || cable.x > W || cable.y > H) {
        cable.state = 'retracting';
      }
    } else if (cable.state === 'retracting') {
      const dx = cable.anchorX - cable.x;
      const dy = cable.anchorY - cable.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 18) game.cable = null;
      else { cable.x += dx / distance * 360 * dt; cable.y += dy / distance * 360 * dt; }
    } else if (cable.state === 'latched') {
      const distance = Math.hypot(cable.x - cable.anchorX, cable.y - cable.anchorY);
      if (game.keys.has('ArrowUp') || game.keys.has('KeyW')) cable.restLength = Math.max(55, cable.restLength - 150 * dt);
      if (game.keys.has('ArrowDown') || game.keys.has('KeyS')) cable.restLength = Math.min(cable.maxLength, cable.restLength + 150 * dt);
      cable.length = distance;
      cable.tension = Math.max(0, distance - cable.restLength) * 2;
      cable.stress = Math.max(0, Math.min(1, cable.stress + (cable.tension > 36 ? dt * 0.72 : -dt * 0.4)));
      if (cable.stress >= 1) {
        cable.state = 'snapped';
        game.snappedUntil = game.time + 0.9;
        for (let i = 0; i < 10; i++) game.particles.push({ x: cable.x, y: cable.y, vx: (Math.random() - 0.5) * 100, vy: (Math.random() - 0.5) * 100, life: 0.65, color: '#ff896c' });
      }
    }
  }

  function draw() {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#9ed3d3');
    sky.addColorStop(1, '#e1d8b8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    const drift = game.time * 8;
    for (let i = 0; i < 7; i++) {
      const x = ((i * 181 - drift * (i % 2 ? 0.35 : 0.65)) % (W + 240) + W + 240) % (W + 240) - 120;
      const y = 105 + (i % 3) * 58;
      ctx.fillStyle = i % 2 ? '#f2f0dbbb' : '#f8f6e8aa';
      ctx.beginPath();
      ctx.ellipse(x, y, 92, 23, 0, 0, Math.PI * 2);
      ctx.ellipse(x - 34, y + 5, 43, 26, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 33, y + 7, 48, 29, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    drawWhale(735, 180, 1);
    drawWhale(940, 275, 0.58);
    if (game.level === 1) drawDock(250, 395, 520);
    drawDock(0, 485, 330);
    drawDock(610, 485, 350);
    drawWaves();
    drawBells();
    drawGates();
    drawChordTarget();
    drawFog();
    drawGuide();
    drawCable();
    drawParticles();
    drawLauncher();
  }

  function drawCable() {
    if (!game.cable) return;
    ctx.strokeStyle = game.cable.state === 'snapped' ? '#ff896c' : game.cable.state === 'latched' ? '#d9b866' : '#496b68';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(game.cable.anchorX, game.cable.anchorY + 12); ctx.lineTo(game.cable.x, game.cable.y); ctx.stroke();
    ctx.fillStyle = '#283b3c';
    ctx.save(); ctx.translate(game.cable.x, game.cable.y); ctx.rotate(Math.atan2(game.cable.vy, game.cable.vx));
    ctx.fillRect(-10, -3, 18, 6); ctx.beginPath(); ctx.moveTo(8, -5); ctx.lineTo(17, 0); ctx.lineTo(8, 5); ctx.fill(); ctx.restore();
  }

  function drawBells() {
    const palette = ['#e5bd63', '#c4dfbf', '#e88e69', '#e6d9a8', '#91bbb0', '#d2a16a', '#b6d2c8'];
    for (const bell of game.bells) {
      const swing = Math.sin(bell.phase) * bell.vibration * 0.16;
      ctx.strokeStyle = '#725e45';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(bell.x, bell.y - 65); ctx.lineTo(bell.x, bell.y - 22); ctx.stroke();
      ctx.save(); ctx.translate(bell.x, bell.y - 18); ctx.rotate(swing);
      ctx.fillStyle = palette[bell.pitch];
      ctx.beginPath(); ctx.moveTo(-20, -22); ctx.quadraticCurveTo(-17, 7, -25, 10); ctx.lineTo(25, 10); ctx.quadraticCurveTo(17, 7, 20, -22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#6e5d43'; ctx.fillRect(-28, 8, 56, 6); ctx.beginPath(); ctx.arc(0, 15, 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#16313a'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(String(bell.pitch + 1), bell.x, bell.y + 24);
    }
  }

  function drawChordTarget() {
    const targets = LEVELS[game.level].targets;
    const chord = targets[game.activeGate] || targets[targets.length - 1];
    const center = W - 158;
    ctx.fillStyle = '#173640cc'; ctx.fillRect(center - 8, 24, 142, 54);
    ctx.fillStyle = '#f0d182'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('TARGET CHORD', center + 63, 39);
    chord.forEach((note, i) => {
      const x = center + 20 + i * 36;
      ctx.beginPath(); ctx.arc(x, 58, 12, 0, Math.PI * 2);
      ctx.fillStyle = i < game.targetIndex ? '#a7e8c1' : '#f0c66c'; ctx.fill();
      ctx.fillStyle = '#173640'; ctx.font = 'bold 11px sans-serif'; ctx.fillText(String(note + 1), x, 62);
    });
  }

  function drawGates() {
    for (const gate of game.gates) {
      const top = gate.y - 91;
      ctx.strokeStyle = gate.open ? '#a7e8c1' : '#526d69';
      ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(gate.x - 25, gate.y + 55); ctx.lineTo(gate.x - 25, top); ctx.lineTo(gate.x + 25, top); ctx.lineTo(gate.x + 25, gate.y + 55); ctx.stroke();
      if (!gate.open) {
        ctx.strokeStyle = '#e8b960'; ctx.lineWidth = 4;
        for (let bar = -12; bar <= 12; bar += 12) { ctx.beginPath(); ctx.moveTo(gate.x + bar, top); ctx.lineTo(gate.x + bar, gate.y + 52); ctx.stroke(); }
      }
    }
  }

  function drawWaves() {
    for (const wave of game.waves) {
      ctx.globalAlpha = Math.max(0, wave.life);
      ctx.strokeStyle = wave.color;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(wave.x, wave.y, wave.radius, -0.75, 0.75); ctx.stroke();
      ctx.beginPath(); ctx.arc(wave.x, wave.y, wave.radius, Math.PI - 0.75, Math.PI + 0.75); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawParticles() {
    for (const particle of game.particles) {
      ctx.globalAlpha = Math.max(0, particle.life * 1.8);
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x, particle.y, 3, 3);
    }
    ctx.globalAlpha = 1;
  }

  function drawFog() {
    if (game.fog <= 0) return;
    const drift = (game.time * 17) % fogTexture.width;
    const gradient = ctx.createLinearGradient(520 - drift, 0, W, 0);
    gradient.addColorStop(0, `rgba(223,237,221,0)`);
    gradient.addColorStop(0.45, `rgba(223,237,221,${game.fog * 0.28})`);
    gradient.addColorStop(1, `rgba(231,239,222,${game.fog * 0.78})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(500, 0, W - 500, H);
    ctx.globalAlpha = game.fog * 0.32;
    ctx.drawImage(fogTexture, 500 - drift, Math.sin(game.time * 0.28) * 20);
    ctx.drawImage(fogTexture, 1100 - drift, Math.sin(game.time * 0.28 + 1) * 20);
    ctx.globalAlpha = 1;
  }

  function drawGuide() {
    if (game.level !== 0 || game.gates[0]?.open) return;
    const steps = ['Point + click to launch', 'Strike the glowing notes in order', 'Open the acoustic gate'];
    ctx.fillStyle = '#173640d9'; ctx.fillRect(18, H - 48, 575, 32);
    ctx.font = '12px sans-serif'; ctx.textAlign = 'left';
    steps.forEach((text, i) => {
      const x = 30 + i * 190;
      ctx.fillStyle = i < game.guideStep ? '#a7e8c1' : '#f0d182';
      ctx.fillText(`${i < game.guideStep ? 'OK' : `${i + 1}.`} ${text}`, x, H - 28);
    });
  }

  function drawLauncher() {
    const origin = { x: 155, y: 430 };
    ctx.fillStyle = '#294f4c';
    ctx.fillRect(112, 451, 86, 34);
    ctx.fillStyle = '#d7a752';
    ctx.fillRect(125, 441, 60, 10);
    ctx.strokeStyle = '#263d3d';
    ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(origin.x, origin.y + 13); ctx.lineTo(origin.x + (game.aim.x - origin.x) * 0.18, origin.y + (game.aim.y - origin.y) * 0.18); ctx.stroke();
    ctx.fillStyle = '#edc468';
    ctx.beginPath(); ctx.arc(origin.x, origin.y + 12, 12, 0, Math.PI * 2); ctx.fill();
    const dx = game.aim.x - origin.x;
    const dy = game.aim.y - origin.y;
    const distance = Math.max(1, Math.hypot(dx, dy));
    const flightTime = Math.min(1.05, Math.max(0.18, distance / 510));
    const vx = dx / flightTime;
    const vy = dy / flightTime - 180 * flightTime;
    ctx.fillStyle = '#314f50aa';
    for (let t = 0.08; t < Math.min(flightTime, 0.8); t += 0.075) {
      ctx.beginPath(); ctx.arc(origin.x + vx * t, origin.y + vy * t + 180 * t * t, 2, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawWhale(x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#527b79';
    ctx.beginPath();
    ctx.ellipse(0, 0, 120, 39, -0.07, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-92, 7); ctx.lineTo(-145, -19); ctx.lineTo(-129, 10); ctx.lineTo(-151, 34); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#9cc4ae';
    ctx.beginPath(); ctx.ellipse(-5, 22, 57, 14, 0, 0, Math.PI); ctx.fill();
    ctx.fillStyle = '#f1ca73';
    ctx.beginPath(); ctx.arc(87, -7, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawDock(x, y, width) {
    ctx.fillStyle = '#496c64';
    ctx.fillRect(x, y, width, 16);
    ctx.fillStyle = '#c49350';
    ctx.fillRect(x, y + 13, width, 7);
    ctx.strokeStyle = '#647d69';
    ctx.lineWidth = 5;
    for (let post = x + 24; post < x + width; post += 80) {
      ctx.beginPath(); ctx.moveTo(post, y + 15); ctx.lineTo(post, y + 48); ctx.stroke();
    }
  }

  function validateLevelData() {
    const issues = [];
    LEVELS.forEach((level, index) => {
      if (level.targets.length !== level.gates.length) issues.push(`Level ${index + 1}: target and gate counts differ.`);
      if (level.targets.some((target) => target.length !== 3)) issues.push(`Level ${index + 1}: every chord must contain three notes.`);
      const tuned = new Set(level.bells.map((_, bellIndex) => level.targets[0][bellIndex % level.targets[0].length]));
      if (level.targets.some((target) => target.some((pitch) => !tuned.has(pitch)))) issues.push(`Level ${index + 1}: a target note has no tuned bell.`);
      if (index === 1 && level.lanes.length < 2) issues.push('Level 2: split lanes are missing.');
    });
    return issues;
  }

  if (window.location.search.includes('debug=1')) {
    window.__HARPOON_DEBUG__ = {
      validate: validateLevelData,
      reset: resetLevel,
      strike: (pitch) => {
        const bell = game.bells.find((item) => item.pitch === pitch);
        if (!bell) return false;
        strikeBell(bell);
        return true;
      },
      advance: update,
      snapshot: () => ({ mode: game.mode, level: game.level, time: game.time, fog: game.fog, activeGate: game.activeGate, targetIndex: game.targetIndex, gates: game.gates.map((gate) => gate.open) })
    };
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
