import { INFORMATION_TYPES, validateInformationData } from './information-data.js';
const signatures = new WeakMap();
/** Literal DOM only. Validate/build completely before changing the rendered fragment. */
export function renderInformation(container, kind, input) {
  if (!INFORMATION_TYPES.includes(kind)) {
    if (container.childNodes.length) container.replaceChildren();
    container.hidden = true;
    signatures.delete(container);
    return;
  }
  const data = validateInformationData(kind, input);
  const signature = JSON.stringify([kind, data]);
  if (signatures.get(container) === signature) return;
  const fragment = document.createDocumentFragment();
  const notice = document.createElement('p');
  notice.className = 'information-notice';
  notice.textContent = kind === 'hours' ? 'Course demo · Sample hours, not official operating information.'
    : 'Course demo · Sample guidance, not official lab policy.';
  fragment.append(notice);
  if (kind === 'hours') {
    const table = document.createElement('table');
    const caption = document.createElement('caption'); caption.textContent = 'Lab hours · Display text only'; table.append(caption);
    const head = document.createElement('thead'); const headings = document.createElement('tr');
    for (const text of ['Day / label', 'Hours']) {
      const th = document.createElement('th'); th.scope = 'col'; th.textContent = text; headings.append(th);
    }
    head.append(headings); table.append(head);
    const body = document.createElement('tbody');
    for (const row of data.rows) {
      const tr = document.createElement('tr'); const label = document.createElement('th');
      label.scope = 'row'; label.textContent = row.label;
      const hours = document.createElement('td'); hours.textContent = row.hours;
      tr.append(label, hours); body.append(tr);
    }
    table.append(body); fragment.append(table);
  } else {
    const list = document.createElement('ol');
    for (const rule of data.rules) { const li = document.createElement('li'); li.textContent = rule; list.append(li); }
    fragment.append(list);
  }
  container.replaceChildren(fragment); container.hidden = false;
  signatures.set(container, signature);
}
