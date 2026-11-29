(() => {
  const root = document.documentElement;
  const preference = matchMedia('(prefers-color-scheme: dark)');
  let selected;
  try { selected = localStorage.getItem('site-theme'); } catch (_) {}
  const apply = () => {
    const dark = selected === 'dark' || (selected !== 'light' && preference.matches);
    root.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('#tool-theme')?.setAttribute('aria-pressed', String(dark));
  };
  apply();
  preference.addEventListener('change', apply);
  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('#tool-theme');
    button.hidden = false;
    button.addEventListener('click', () => {
      selected = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('site-theme', selected); } catch (_) {}
      apply();
    });
    apply();
  });
})();
