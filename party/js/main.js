// ============================================================
// 진입점 — ?room=XXXX 이면 컨트롤러(폰), 아니면 Host(큰 화면)
// ============================================================
import { HostApp } from './host.js';
import { ControllerApp } from './controller.js';

function initBgSnow() {
  const box = document.getElementById('bgSnow');
  if (!box) return;
  for (let i = 0; i < 36; i++) {
    const el = document.createElement('i');
    const size = 2 + Math.random() * 5;
    el.style.left = `${Math.random() * 100}%`;
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.animationDuration = `${7 + Math.random() * 12}s`;
    el.style.animationDelay = `${-Math.random() * 16}s`;
    el.style.setProperty('--dx', `${(Math.random() - 0.5) * 160}px`);
    box.appendChild(el);
  }
}

initBgSnow();

const params = new URLSearchParams(location.search);
const room = (params.get('room') || '').trim().toUpperCase();

if (room && /^[A-Z0-9]{4}$/.test(room)) {
  const app = new ControllerApp(room);
  window.__ctrl = app;
} else {
  const app = new HostApp();
  window.__party = app;
}
