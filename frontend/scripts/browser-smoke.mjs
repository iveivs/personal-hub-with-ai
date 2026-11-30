import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const profile = await mkdtemp(join(tmpdir(), 'personalhub-browser-'));
const output = 'browser-smoke';
const url = 'http://127.0.0.1:4173/';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], { stdio: 'inherit' });
const browser = spawn(process.env.CHROME_BIN || 'google-chrome', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
let socket;
let sequence = 0;
const pending = new Map();

async function waitFor(fn, description) {
  for (let i = 0; i < 100; i++) {
    try { const result = await fn(); if (result) return result; } catch { /* Retry startup/navigation. */ }
    await delay(100);
  }
  throw new Error('Timed out: ' + description);
}

function command(method, params = {}) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, 10000);
    pending.set(id, { resolve, reject, timeout });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const response = await command('Runtime.evaluate', { expression, returnByValue: true });
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
  return response.result.value;
}
async function screenshot(name) {
  const { data } = await command('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(output, name + '.png'), Buffer.from(data, 'base64'));
}
async function viewport(width, height, mobile) {
  await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
}
async function navigate(hash) {
  await command('Page.navigate', { url: url + hash });
  await waitFor(() => evaluate('document.querySelector("main h1")?.textContent'), 'React render');
}

try {
  await mkdir(output, { recursive: true });
  await waitFor(async () => (await fetch(url)).ok, 'Vite preview');
  const port = await waitFor(async () => (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0], 'Chrome');
  const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    const task = pending.get(message.id);
    if (!task) return;
    clearTimeout(task.timeout);
    pending.delete(message.id);
    if (message.error) task.reject(new Error(JSON.stringify(message.error)));
    else task.resolve(message.result);
  });
  await command('Page.enable');
  await viewport(1440, 900, false);
  await navigate('#/');
  assert.equal(await evaluate('document.querySelectorAll("nav a").length'), 14);
  assert.equal(await evaluate('document.querySelector("main input").disabled'), true);
  await evaluate('document.querySelector(\'nav a[href="#/sleep"]\').click()');
  await waitFor(() => evaluate('document.querySelector("main h1").textContent.includes("Сон")'), 'sleep navigation');
  assert.equal(await evaluate('document.querySelector("nav a[aria-current=page]").getAttribute("href")'), '#/sleep');

  // Cycle system -> light -> dark and check the persisted preference.
  await evaluate('document.querySelector(\'button[aria-label^="Тема:"]\').click()');
  await waitFor(() => evaluate('document.documentElement.dataset.theme === "light"'), 'light theme');
  await screenshot('desktop-light');
  await evaluate('document.querySelector(\'button[aria-label^="Тема:"]\').click()');
  await waitFor(() => evaluate('document.documentElement.dataset.theme === "dark"'), 'dark theme');
  assert.equal(await evaluate('localStorage.getItem("hub.theme")'), 'dark');
  await screenshot('desktop-dark');
  await command('Page.reload');
  await waitFor(() => evaluate('document.documentElement.dataset.theme === "dark" && !!document.querySelector("main h1")'), 'theme after reload');

  await viewport(390, 844, true);
  await delay(300);
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
  assert.equal(await evaluate('document.querySelector("nav").scrollWidth > document.querySelector("nav").clientWidth'), true);
  await evaluate('document.querySelector(\'nav a[href="#/nutrition"]\').click()');
  await waitFor(() => evaluate('document.querySelector("main h1").textContent.includes("Питание")'), 'mobile navigation');
  assert.ok(await evaluate('document.querySelector("aside").getBoundingClientRect().height <= 64'), 'Mobile navigation must remain compact');
  await waitFor(() => evaluate('(() => { const nav = document.querySelector("nav").getBoundingClientRect(); const active = document.querySelector("nav a[aria-current=page]").getBoundingClientRect(); return active.left >= nav.left - 1 && active.right <= nav.right + 1; })()'), 'active mobile link visible');
  await screenshot('mobile-dark');
  await evaluate('document.querySelector(\'button[aria-label^="Тема:"]\').click()');
  await waitFor(() => evaluate('localStorage.getItem("hub.theme") === null && !document.documentElement.dataset.theme'), 'system theme reset');
  console.log('Browser smoke: desktop/mobile navigation, capture placeholder, theme switch and reload passed.');
} finally {
  socket?.close();
  browser.kill();
  server.kill();
  await delay(300);
  await rm(profile, { recursive: true, force: true });
}
