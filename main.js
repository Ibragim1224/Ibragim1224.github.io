// Theme toggle (persists choice)
const root = document.documentElement;
document.getElementById('themeToggle').addEventListener('click', () => {
  const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  root.setAttribute('data-theme', next);
  try { localStorage.setItem('theme', next); } catch (e) {}
});

// If the visitor hasn't picked a theme, follow their device when it switches (e.g. auto dark mode at night).
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
darkQuery.addEventListener('change', (e) => {
  let saved = null;
  try { saved = localStorage.getItem('theme'); } catch (err) {}
  if (!saved) root.setAttribute('data-theme', e.matches ? 'dark' : 'light');
});

// Footer year
document.getElementById('year').textContent = new Date().getFullYear();

// Nav border on scroll
const nav = document.querySelector('.nav');
const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 8);
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// Reveal on scroll
const revealEls = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add('is-in');
        io.unobserve(e.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  revealEls.forEach((el) => io.observe(el));
} else {
  revealEls.forEach((el) => el.classList.add('is-in'));
}

// Highlight current section in nav
const links = [...document.querySelectorAll('.nav-links a')];
const sections = links.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
if ('IntersectionObserver' in window) {
  const so = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) {
        links.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + e.target.id));
      }
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  sections.forEach((s) => so.observe(s));
}

// Robot mini game: tap the robot. Catch tasks, dodge token bombs that burn your budget.
(() => {
  const svg = document.getElementById('doodle');
  const btn = document.getElementById('botBtn');
  if (!svg || !btn) return;
  const fig = svg.closest('.hero-art');
  const bot = svg.querySelector('#bot');
  const bubble = svg.querySelector('#bubble');
  const shape = svg.querySelector('#bubbleShape');
  const layer = svg.querySelector('#items');
  const chat = svg.querySelector('#chat');
  const mouth = svg.querySelector('#mouth');
  const note = document.getElementById('botNote');
  const live = document.getElementById('gameStatus');
  const NS = 'http://www.w3.org/2000/svg';
  const SMILE = mouth.getAttribute('d');
  const BIG = 'M196 154 C 204 169, 216 169, 224 153';
  const SAD = 'M200 162 C 206 155, 214 155, 220 162';
  const TASKS = ['fix bug', 'new PR', 'write test', 'code review', 'add docs'];
  const BURNS = ['100k tokens', 'retry loop', 'huge prompt', 'idle agent', '$$$ tokens'];
  const MIN_X = -110, MAX_X = 95, DROP = 74, HOP = -22, ROUND = 30, BUDGET = 2, COST = 0.5;
  const HOME_X = 91, HOME_Y = 120;

  let playing = false, dx = 0, dy = 0, tx = 0, items = [], score = 0, budget = BUDGET;
  let bx = HOME_X, side = -1, t = 0, spawnIn = 0, last = 0, raf = 0, idleRaf = 0;
  let typer = 0, faceTimer = 0, hudTimer = 0;
  let best = 0;
  try { best = Number(localStorage.getItem('botBestTasks')) || 0; } catch (e) {}

  const clamp = (v) => Math.max(MIN_X, Math.min(MAX_X, v));
  const say = (msg) => {
    clearInterval(typer);
    let i = 0;
    chat.textContent = '';
    typer = setInterval(() => {
      chat.textContent = msg.slice(0, ++i);
      if (i >= msg.length) clearInterval(typer);
    }, 45);
  };
  const hud = () => { clearInterval(typer); chat.textContent = `$${budget.toFixed(2)} · ✓${score}`; };
  const face = (d, ms) => {
    mouth.setAttribute('d', d);
    clearTimeout(faceTimer);
    faceTimer = setTimeout(() => mouth.setAttribute('d', SMILE), ms);
  };
  // Draw the robot and the chat bubble. The bubble flips to whichever side of the robot has room.
  const place = (mirror) => {
    bot.setAttribute('transform', `translate(${dx.toFixed(1)} ${dy.toFixed(1)})`);
    bubble.setAttribute('transform', `translate(${(bx - HOME_X).toFixed(1)} 0)`);
    shape.setAttribute('transform', mirror ? `translate(${2 * HOME_X} 0) scale(-1 1)` : '');
  };
  const clearItems = () => { items.forEach((it) => it.el.remove()); items = []; };

  function start() {
    if (playing) return;
    cancelAnimationFrame(idleRaf);
    playing = true;
    score = 0; budget = BUDGET; t = 0; spawnIn = 0; tx = 0; side = -1;
    clearItems();
    fig.classList.remove('ended');
    fig.classList.add('playing');
    note.textContent = 'drag or use ← → to move';
    say('catch tasks ✓');
    clearTimeout(hudTimer);
    hudTimer = setTimeout(() => { if (playing) say('dodge tokens!'); }, 1100);
    setTimeout(() => { if (playing && t > 2.2) hud(); }, 2400);
    live.textContent = 'Game started. Move the robot to catch tasks and dodge token bombs that burn your budget. Use the arrow keys or drag. Escape stops.';
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  function end() {
    playing = false;
    cancelAnimationFrame(raf);
    clearTimeout(hudTimer);
    clearItems();
    best = Math.max(best, score);
    try { localStorage.setItem('botBestTasks', String(best)); } catch (e) {}
    say(budget <= 0 ? 'out of money!' : `${score} tasks done!`);
    note.textContent = `best: ${best} tasks · tap me to replay`;
    live.textContent = budget <= 0
      ? `Game over: the tokens used up your budget. You finished ${score} tasks. Best ${best}.`
      : `Time's up. You finished ${score} tasks with $${budget.toFixed(2)} left. Best ${best}.`;
    fig.classList.remove('playing');
    fig.classList.add('ended');
    const back = () => {
      if (playing) return;
      dx += (0 - dx) * 0.15; dy += (0 - dy) * 0.15; bx += (HOME_X - bx) * 0.15;
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(HOME_X - bx) < 0.5) { dx = 0; dy = 0; bx = HOME_X; }
      place(false);
      if (dx || dy || bx !== HOME_X) idleRaf = requestAnimationFrame(back);
    };
    back();
  }

  function spawn() {
    const burn = Math.random() < 0.35 + Math.min(t, ROUND) * 0.008;
    const list = burn ? BURNS : TASKS;
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', `item ${burn ? 'burn' : 'task'}`);
    const rect = document.createElementNS(NS, 'rect');
    rect.setAttribute('x', '-40'); rect.setAttribute('y', '-11');
    rect.setAttribute('width', '80'); rect.setAttribute('height', '22'); rect.setAttribute('rx', '7');
    const label = document.createElementNS(NS, 'text');
    label.setAttribute('y', '4');
    label.textContent = list[Math.floor(Math.random() * list.length)];
    g.append(rect, label);
    layer.appendChild(g);
    items.push({ el: g, label, burn, x: 105 + Math.random() * 195, y: -14, v: 60 + Math.min(t, ROUND) * 3 + Math.random() * 20 });
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    // Hop up off the Mac mini, then land on the desk.
    const ty = t < 0.3 ? HOP : DROP;
    dy += (ty - dy) * Math.min(1, dt * (t < 0.3 ? 14 : 7));
    dx += (tx - dx) * Math.min(1, dt * 10);
    if (side === -1 && dx < -20) side = 1;
    else if (side === 1 && dx > 20) side = -1;
    bx += (210 + dx + side * 122 - bx) * Math.min(1, dt * 8);
    place(side === -1);

    if (t > 1.6) {
      spawnIn -= dt;
      if (spawnIn <= 0) { spawn(); spawnIn = Math.max(0.45, 1.05 - t * 0.02); }
    }

    const cx = 210 + dx, top = 95 + dy;
    for (const it of items) {
      if (it.done) continue;
      it.y += it.v * dt;
      it.el.setAttribute('transform', `translate(${it.x.toFixed(1)} ${it.y.toFixed(1)})`);
      if (it.y + 11 >= top && it.y < top + 30 && Math.abs(it.x - cx) < 64) {
        it.done = true;
        it.el.classList.add('hit');
        if (it.burn) {
          budget = Math.max(0, budget - COST);
          it.label.textContent = `−$${COST.toFixed(2)}`;
          face(SAD, 600);
        } else {
          score++;
          it.label.textContent = 'done ✓';
          face(BIG, 400);
        }
        hud();
        setTimeout(() => it.el.remove(), 450);
      } else if (it.y >= 306) {
        it.done = true;
        it.el.classList.add('gone');
        setTimeout(() => it.el.remove(), 350);
      }
    }
    items = items.filter((it) => !it.done);

    if (budget <= 0 || t >= ROUND) { end(); return; }
    raf = requestAnimationFrame(loop);
  }

  const aim = (e) => {
    if (!playing) return;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    tx = clamp(p.x - 210);
  };
  btn.addEventListener('click', start);
  fig.addEventListener('pointerdown', aim);
  fig.addEventListener('pointermove', aim);
  document.addEventListener('keydown', (e) => {
    if (!playing) return;
    if (e.key === 'ArrowLeft') { tx = clamp(tx - 35); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { tx = clamp(tx + 35); e.preventDefault(); }
    else if (e.key === 'Escape') end();
  });
})();
