// The app's lists on disk: atomic writes and one backup per day for the last 3 days.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const dir = () => {
  const d = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(d, { recursive: true });
  return d;
};
const file = (key, s = '') => path.join(dir(), `${key.replace(/[^a-z0-9]+/gi, '_')}${s}.json`);
const lastDay = {};

function read(key) {
  for (const s of ['', '.bak1', '.bak2', '.bak3']) {
    try {
      const t = fs.readFileSync(file(key, s), 'utf8');
      JSON.parse(t);
      return t;
    } catch {}
  }
  if (fs.existsSync(file(key))) throw new Error('Saved data unreadable');
  return null;
}

function write(key, text) {
  const target = file(key);
  const today = new Date().toDateString();
  if (lastDay[key] !== today && fs.existsSync(target)) {
    lastDay[key] = today;
    try {
      for (let i = 3; i > 1; i--) if (fs.existsSync(file(key, `.bak${i - 1}`))) fs.copyFileSync(file(key, `.bak${i - 1}`), file(key, `.bak${i}`));
      fs.copyFileSync(target, file(key, '.bak1'));
    } catch {}
  }
  const tmp = file(key, '.tmp');
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, target);
}

module.exports = { read, write };
