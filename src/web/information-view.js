import { INFORMATION_TYPES, validateInformationData } from './information-data.js';
const signatures = new WeakMap();
function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}
const notices = {
  hours: 'Course demo · Sample hours, not official operating information.',
  rules: 'Course demo · Sample guidance, not official lab policy.',
  rankings: 'Course demo · Fictional teams and staff-entered points, not official standings. Order as entered.',
  signup: 'Course demo · Information only. No registration collection or destination is connected.',
  'news-placeholder': 'Course demo · Fictional sample headlines. RSS NOT CONNECTED — placeholder only.',
  'photo-placeholder': 'Course demo · Photo placeholder. Uploads NOT CONNECTED — no student photos or submissions accepted.',
};
/** Literal DOM only. Validate/build completely before changing the rendered fragment. */
export function renderInformation(container, kind, input, offset = 0, noticeOnly = false) {
  if (typeof noticeOnly !== 'boolean') throw new TypeError('Invalid content page notice mode.');
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 10) throw new TypeError('Invalid content page offset.');
  if (!INFORMATION_TYPES.includes(kind)) {
    if (container.childNodes.length) container.replaceChildren();
    container.hidden = true; signatures.delete(container); return;
  }
  const data = validateInformationData(kind, input);
  const signature = JSON.stringify([kind, data, offset, noticeOnly]);
  if (signatures.get(container) === signature) return;
  const fragment = document.createDocumentFragment();
  const notice = element('p', notices[kind]); notice.className = 'information-notice'; fragment.append(notice);
  if (noticeOnly) {
    container.replaceChildren(fragment); container.hidden = false;
    signatures.set(container, signature); return;
  }
  if (kind === 'hours' || kind === 'rankings') {
    const table = element('table');
    table.append(element('caption', kind === 'hours' ? 'Lab hours · Display text only' : 'Sample team rankings · Entered order, not live scores'));
    const head = element('thead'); const headings = element('tr');
    for (const text of kind === 'hours' ? ['Day / label', 'Hours'] : ['Rank', 'Team', 'Points']) {
      const th = element('th', text); th.scope = 'col'; headings.append(th);
    }
    head.append(headings); table.append(head); const body = element('tbody');
    data.rows.forEach((row, index) => {
      const tr = element('tr'); const label = element('th', kind === 'hours' ? row.label : String(offset + index + 1));
      label.scope = 'row'; tr.append(label);
      if (kind === 'hours') tr.append(element('td', row.hours));
      else { tr.append(element('td', row.team), element('td', String(row.points))); }
      body.append(tr);
    });
    table.append(body); fragment.append(table);
  } else if (kind === 'photo-placeholder') {
    const placeholder = element('div', 'PHOTO PLACEHOLDER · No images or uploads connected');
    placeholder.className = 'photo-placeholder'; placeholder.setAttribute('role', 'img');
    placeholder.setAttribute('aria-label', 'Illustrative placeholder only. No student photo.'); fragment.append(placeholder);
  } else {
    const list = element(kind === 'news-placeholder' ? 'ul' : 'ol');
    if (kind !== 'news-placeholder') list.start = offset + 1;
    const entries = kind === 'rules' ? data.rules : kind === 'signup' ? data.steps : data.headlines;
    for (const entry of entries) list.append(element('li', entry));
    fragment.append(list);
  }
  container.replaceChildren(fragment); container.hidden = false;
  signatures.set(container, signature);
}
