import { searchCountries } from './lookup.js';
import { countries, hasData } from './data.js';
import { countryName, capitalName } from './i18n/names.js';
import { t } from './i18n/index.js';

/** Combobox search: input + listbox, keyboard accessible, localized. */
export function createSearch({ input, list, onPick }) {
  let items = [];
  let active = -1;

  const close = () => {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  };

  function render() {
    list.innerHTML = '';
    if (!items.length) {
      if (input.value.trim()) {
        const li = document.createElement('li');
        li.className = 'empty';
        li.textContent = t('search.empty');
        list.append(li);
        list.hidden = false;
        input.setAttribute('aria-expanded', 'true');
      } else close();
      return;
    }
    items.forEach((id, i) => {
      const li = document.createElement('li');
      li.id = `result-${i}`;
      li.role = 'option';
      li.dataset.id = id;
      li.setAttribute('aria-selected', String(i === active));
      li.innerHTML = `<span class="r-name"></span><span class="r-meta"></span>`;
      li.querySelector('.r-name').textContent = countryName(id);
      li.querySelector('.r-meta').textContent = capitalName(id) || (hasData(id) ? '' : t('search.noData'));
      list.append(li);
    });
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }

  function pick(id) {
    onPick(id);
    input.value = '';
    items = [];
    close();
    input.blur();
  }

  function run() {
    items = searchCountries(input.value);
    active = items.length ? 0 : -1;
    render();
    if (active >= 0) input.setAttribute('aria-activedescendant', `result-${active}`);
  }

  input.addEventListener('input', run);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!items.length) return;
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      render();
      input.setAttribute('aria-activedescendant', `result-${active}`);
      list.children[active]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      if (items[active]) {
        e.preventDefault();
        pick(items[active]);
      }
    } else if (e.key === 'Escape') {
      input.value = '';
      items = [];
      close();
    }
  });
  // mousedown (not click) so it fires before the input's blur closes the list
  list.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li[data-id]');
    if (li) {
      e.preventDefault();
      pick(li.dataset.id);
    }
  });
  input.addEventListener('blur', () => setTimeout(close, 100));
  input.addEventListener('focus', () => {
    if (input.value) run();
  });

  return {
    setPlaceholder: (text) => (input.placeholder = text),
    focus: () => input.focus(),
    /** Language changed: keep the typed query, re-run it so open results switch language. */
    refresh: () => {
      if (input.value.trim() && !list.hidden) run();
    },
  };
}
