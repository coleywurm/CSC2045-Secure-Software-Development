import { INFORMATION_TYPES, INFORMATION_LIMITS, validateInformationData } from '/display-assets/information-data.js';

export function createInformationEditor() {
  const hosts = { hours: document.getElementById('hours-rows'), rules: document.getElementById('rules-rows') };
  const fields = { hours: ['label', 'hours'], rules: ['rule'] };
  function row(kind, value, index) {
    const group = document.createElement('div'); group.className = 'information-row';
    for (const field of fields[kind]) {
      const label = document.createElement('label');
      label.textContent = `${field === 'label' ? 'Day/label' : field === 'hours' ? 'Hours text' : 'Rule'} ${index + 1}`;
      const input = document.createElement('input'); input.type = 'text';
      input.dataset.field = field;
      input.maxLength = field === 'label' ? INFORMATION_LIMITS.label : field === 'hours' ? INFORMATION_LIMITS.hoursText : INFORMATION_LIMITS.rule;
      input.value = kind === 'hours' ? value[field] : value;
      label.append(input); group.append(label);
    }
    return group;
  }
  function values(kind) {
    return [...hosts[kind].children].map((group) => kind === 'rules' ? group.querySelector('input').value
      : { label: group.querySelector('[data-field="label"]').value, hours: group.querySelector('[data-field="hours"]').value });
  }
  function set(kind, rows) {
    const fragment = document.createDocumentFragment();
    rows.forEach((value, index) => fragment.append(row(kind, value, index)));
    return () => {
      hosts[kind].replaceChildren(fragment);
      const hidden = document.getElementById(`${kind}-fields`).hidden;
      for (const input of hosts[kind].querySelectorAll('input')) { input.disabled = hidden; input.required = !hidden; }
      limits(kind);
    };
  }
  function limits(kind) {
    const hidden = document.getElementById(`${kind}-fields`).hidden;
    document.getElementById(`add-${kind}`).disabled = hidden || hosts[kind].children.length >= INFORMATION_LIMITS[kind];
    document.getElementById(`remove-${kind}`).disabled = hidden || hosts[kind].children.length <= 1;
  }
  function blank(kind) { return kind === 'hours' ? { label: '', hours: '' } : ''; }
  for (const kind of INFORMATION_TYPES) {
    for (const action of ['add', 'remove']) {
      document.getElementById(`${action}-${kind}`).addEventListener('click', () => {
        const rows = values(kind);
        if (action === 'add' && rows.length < INFORMATION_LIMITS[kind]) rows.push(blank(kind));
        else if (action === 'remove' && rows.length > 1) rows.pop();
        else return;
        set(kind, rows)();
        if (action === 'add') hosts[kind].lastElementChild.querySelector('input').focus();
        hosts[kind].dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    }
  }
  return {
    reset() { for (const kind of INFORMATION_TYPES) set(kind, [blank(kind)])(); },
    show(kind) {
      for (const type of INFORMATION_TYPES) {
        document.getElementById(`${type}-fields`).hidden = kind !== type;
        for (const input of hosts[type].querySelectorAll('input')) { input.disabled = kind !== type; input.required = kind === type; }
        limits(type);
      }
    },
    read(kind) {
      if (!INFORMATION_TYPES.includes(kind)) return undefined;
      const entries = values(kind);
      return validateInformationData(kind, kind === 'hours' ? { rows: entries } : { rules: entries });
    },
    prepare(kind, input) {
      const structured = INFORMATION_TYPES.includes(kind);
      if (!structured && input !== undefined && input !== null) throw new Error('Unexpected information data.');
      const data = structured ? validateInformationData(kind, input) : null;
      const apply = INFORMATION_TYPES.map((type) => set(type,
        type === kind ? (kind === 'hours' ? data.rows : data.rules) : [blank(type)]));
      return () => { for (const action of apply) action(); };
    },
  };
}
