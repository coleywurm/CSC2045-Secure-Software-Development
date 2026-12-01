import { INFORMATION_TYPES, INFORMATION_LIMITS, INFORMATION_FIELDS, validateInformationData } from '/display-assets/information-data.js';

export function createInformationEditor() {
  const hosts = Object.fromEntries(INFORMATION_TYPES.map((kind) => [kind, document.getElementById(`${kind}-rows`)]));
  const rowTypes = ['hours', 'rankings'];
  const configurations = {
    hours: [['label', 'Day/label', 40], ['hours', 'Hours text', 80]],
    rules: [['text', 'Rule', 120]], rankings: [['team', 'Team', 40], ['points', 'Points', null]],
    signup: [['text', 'Step', 120]], 'news-placeholder': [['text', 'Sample headline', 120]], 'photo-placeholder': [],
  };
  function row(kind, value, index) {
    const group = document.createElement('div'); group.className = 'information-row';
    for (const [field, name, max] of configurations[kind]) {
      const label = document.createElement('label'); label.textContent = `${name} ${index + 1}`;
      const input = document.createElement('input'); input.type = field === 'points' ? 'number' : 'text'; input.dataset.field = field;
      if (field === 'points') { input.min = '0'; input.max = String(INFORMATION_LIMITS.points); input.step = '1'; }
      else input.maxLength = max;
      input.value = rowTypes.includes(kind) ? value[field] : value;
      label.append(input); group.append(label);
    }
    return group;
  }
  function values(kind) {
    return [...hosts[kind].children].map((group) => {
      if (!rowTypes.includes(kind)) return group.querySelector('input').value;
      return Object.fromEntries(configurations[kind].map(([field]) => {
        const value = group.querySelector(`[data-field="${field}"]`).value;
        return [field, field === 'points' ? (value === '' ? NaN : Number(value)) : value];
      }));
    });
  }
  function limits(kind) {
    if (INFORMATION_LIMITS[kind] === 0) return;
    const hidden = document.getElementById(`${kind}-fields`).hidden;
    document.getElementById(`add-${kind}`).disabled = hidden || hosts[kind].children.length >= INFORMATION_LIMITS[kind];
    document.getElementById(`remove-${kind}`).disabled = hidden || hosts[kind].children.length <= 1;
  }
  function set(kind, rows) {
    const fragment = document.createDocumentFragment(); rows.forEach((value, index) => fragment.append(row(kind, value, index)));
    return () => {
      hosts[kind].replaceChildren(fragment);
      const hidden = document.getElementById(`${kind}-fields`).hidden;
      for (const input of hosts[kind].querySelectorAll('input')) { input.disabled = hidden; input.required = !hidden; }
      limits(kind);
    };
  }
  function blankRows(kind) {
    if (kind === 'photo-placeholder') return [];
    return [kind === 'hours' ? { label: '', hours: '' } : kind === 'rankings' ? { team: '', points: '' } : ''];
  }
  for (const kind of INFORMATION_TYPES.filter((type) => INFORMATION_LIMITS[type] > 0)) {
    for (const action of ['add', 'remove']) {
      document.getElementById(`${action}-${kind}`).addEventListener('click', () => {
        const rows = values(kind);
        if (action === 'add' && rows.length < INFORMATION_LIMITS[kind]) rows.push(blankRows(kind)[0]);
        else if (action === 'remove' && rows.length > 1) rows.pop();
        else return;
        set(kind, rows)();
        if (action === 'add') hosts[kind].lastElementChild.querySelector('input').focus();
        hosts[kind].dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    }
  }
  return {
    reset() { for (const kind of INFORMATION_TYPES) set(kind, blankRows(kind))(); },
    show(kind) {
      for (const type of INFORMATION_TYPES) {
        document.getElementById(`${type}-fields`).hidden = kind !== type;
        for (const input of hosts[type].querySelectorAll('input')) { input.disabled = kind !== type; input.required = kind === type; }
        limits(type);
      }
    },
    read(kind) {
      if (!INFORMATION_TYPES.includes(kind)) return undefined;
      return validateInformationData(kind, kind === 'photo-placeholder' ? {} : { [INFORMATION_FIELDS[kind]]: values(kind) });
    },
    prepare(kind, input) {
      const structured = INFORMATION_TYPES.includes(kind);
      if (!structured && input !== undefined && input !== null) throw new Error('Unexpected information data.');
      const data = structured ? validateInformationData(kind, input) : null;
      const apply = INFORMATION_TYPES.map((type) => set(type,
        type === kind && kind !== 'photo-placeholder' ? data[INFORMATION_FIELDS[kind]] : blankRows(type)));
      return () => { for (const action of apply) action(); };
    },
  };
}
