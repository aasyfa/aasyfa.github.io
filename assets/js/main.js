/* Accessible mobile navigation and local project filters. */
(() => {
  'use strict';
  const toggle = document.querySelector('.nav-toggle');
  const nav = document.querySelector('#site-nav');
  const mobile = window.matchMedia('(max-width: 740px)');
  if (toggle && nav) {
    const setOpen = (open) => {
      nav.hidden = mobile.matches && !open;
      toggle.setAttribute('aria-expanded', String(open));
    };
    const syncViewport = () => {
      const wasFocused = nav.contains(document.activeElement);
      toggle.hidden = !mobile.matches;
      setOpen(!mobile.matches);
      if (mobile.matches && wasFocused) toggle.focus();
    };
    toggle.addEventListener('click', () => {
      setOpen(toggle.getAttribute('aria-expanded') !== 'true');
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && mobile.matches && !nav.hidden) {
        setOpen(false);
        toggle.focus();
      }
    });
    if (mobile.addEventListener) mobile.addEventListener('change', syncViewport);
    else mobile.addListener(syncViewport);
    syncViewport();
  }
  const filters = document.querySelector('[data-filters]');
  const grid = document.querySelector('[data-project-grid]');
  const result = document.querySelector('[data-result-count]');
  if (!filters || !grid) return;
  const buttons = Array.from(filters.querySelectorAll('[data-filter]'));
  const cards = Array.from(grid.querySelectorAll('[data-category]'));
  filters.hidden = false;
  function applyFilter(active) {
    const filter = active.dataset.filter;
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button === active)));
    let visible = 0;
    cards.forEach(card => {
      card.hidden = filter !== 'all' && !card.dataset.category.split(/\s+/).includes(filter);
      if (!card.hidden) visible += 1;
    });
    if (result) result.textContent = `Showing ${visible} of ${cards.length} projects`;
  }
  buttons.forEach(button => button.addEventListener('click', () => applyFilter(button)));
})();

/* Optional screenshots: reveal only when the actual file loads. */
(() => {
  document.querySelectorAll('[data-screenshot]').forEach(figure => {
    const image = figure.querySelector('img');
    const placeholder = figure.querySelector('[data-placeholder]');
    if (!image || !placeholder) return;
    const show = () => { image.hidden = false; placeholder.hidden = true; };
    const hide = () => { image.hidden = true; placeholder.hidden = false; };
    image.addEventListener('load', show);
    image.addEventListener('error', hide);
    image.src = image.dataset.src;
    if (image.complete && image.naturalWidth > 0) show();
  });
})();
