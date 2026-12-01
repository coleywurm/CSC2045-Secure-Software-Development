import test from 'node:test';
import assert from 'node:assert/strict';
import { AnnouncementPlaylist } from '../src/web/announcement-playlist.js';
const a = { id: 'a', title: 'A', body: 'A' };
const b = { id: 'b', title: 'B', body: 'B' };
const c = { id: 'c', title: 'C', body: 'C' };
function fixture() { const p = new AnnouncementPlaylist(); p.replace([a, b, c]); return p; }
test('empty and single-item moves are safe and clear forgets cached snapshots and playing state', () => {
  const p = new AnnouncementPlaylist();
  assert.equal(p.current, null);
  p.move(-1); assert.equal(p.index, 0);
  p.resume(); assert.equal(p.playing, false);
  p.replace([a]); p.resume(); p.move(1, { manual: false });
  assert.equal(p.current, a); assert.equal(p.playing, true);
  p.clear(); assert.equal(p.current, null); assert.equal(p.length, 0); assert.equal(p.playing, false);
});
test('automatic movement wraps forward/backward without pausing; manual movement pauses', () => {
  const p = fixture();
  p.move(-1, { manual: false }); assert.equal(p.current, c); assert.equal(p.playing, true);
  p.move(1, { manual: false }); assert.equal(p.current, a);
  p.move(1); assert.equal(p.current, b); assert.equal(p.playing, false);
  p.resume(); assert.equal(p.playing, true);
  p.pause(); assert.equal(p.playing, false);
});
test('unchanged feed and membership changes retain selected ID and do not claim a new dwell', () => {
  const p = fixture(); p.move(1);
  assert.equal(p.replace([{ ...a }, { ...b }, { ...c }]), false);
  assert.equal(p.index, 1);
  assert.equal(p.replace([c, { ...b }]), false);
  assert.equal(p.current.id, 'b'); assert.equal(p.playing, false);
});
test('removing selection chooses first remaining and replacing its content starts a new dwell', () => {
  const p = fixture(); p.move(1);
  assert.equal(p.replace([a, c]), true); assert.equal(p.current, a);
  assert.equal(p.replace([{ ...a, body: 'New published text' }, c]), true);
  assert.equal(p.current.body, 'New published text');
});
test('empty replacement pauses and later recovery cannot silently restart rotation', () => {
  const p = fixture(); assert.equal(p.replace([]), true);
  assert.equal(p.playing, false); assert.equal(p.current, null);
  p.replace([a, b]); assert.equal(p.playing, false);
  p.resume(); assert.equal(p.playing, true);
});
test('initial reduced-motion preference can disable autoplay without disabling manual navigation', () => {
  const p = new AnnouncementPlaylist({ playing: false }); p.replace([a, b]);
  assert.equal(p.playing, false); p.move(1); assert.equal(p.current, b);
});
test('navigation directions are explicit and an invalid move cannot change selection or play state', () => {
  const p = fixture();
  for (const direction of [0, 2, NaN, '1', null]) assert.throws(() => p.move(direction));
  assert.equal(p.current, a); assert.equal(p.playing, true);
});
