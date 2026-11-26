{
const b = document.body, h = document.documentElement;
let mode = 'auto';
try { mode = localStorage.getItem('rf-mode') || 'auto'; } catch (e) {}
const mq = matchMedia('(prefers-color-scheme: dark)');
function apply() {
  const dark = mode === 'dark' || (mode === 'auto' && (h.dataset.theme ? h.dataset.theme === 'dark' : mq.matches));
  b.classList.toggle('theme-dark', dark); b.classList.toggle('theme-light', !dark);
  document.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-pressed', x.dataset.mode === mode));
}
mq.addEventListener('change', apply);
new MutationObserver(apply).observe(h, { attributes: true, attributeFilter: ['data-theme'] });
document.querySelectorAll('[data-mode]').forEach(x => x.addEventListener('click', () => { mode = x.dataset.mode; try { localStorage.setItem('rf-mode', mode); } catch (e) {} apply(); }));
document.querySelectorAll('[data-skin]').forEach(x => x.addEventListener('click', () => {
  b.classList.toggle('skin-minimal', x.dataset.skin === 'minimal');
  document.querySelectorAll('[data-skin]').forEach(y => y.setAttribute('aria-pressed', y === x));
}));
document.getElementById('phone').addEventListener('change', e => b.classList.toggle('phone', e.target.checked));
document.getElementById('reset').addEventListener('click', () => RF.load(RF.sample()));
document.getElementById('empty').addEventListener('click', () => RF.load({ title: 'New recipe', serves: '', ings: [], steps: [] }));
document.getElementById('copy').addEventListener('click', async e => {
  const t = e.currentTarget;
  try { await navigator.clipboard.writeText(document.getElementById('src').textContent); t.textContent = 'Copied'; }
  catch (err) { t.textContent = 'Select and copy'; }
  setTimeout(() => { t.textContent = 'Copy'; }, 1500);
});
apply();
}
