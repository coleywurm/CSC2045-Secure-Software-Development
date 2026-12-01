/** In-memory navigation of already validated public snapshots; no clock or IO. */
export class AnnouncementPlaylist {
  #items = [];
  #index = 0;
  #playing;
  constructor({ playing = true } = {}) { this.#playing = playing; }
  get current() { return this.#items[this.#index] ?? null; }
  get index() { return this.#index; }
  get length() { return this.#items.length; }
  get playing() { return this.#playing; }
  replace(items) {
    const before = JSON.stringify(this.current);
    const id = this.current?.id;
    this.#items = items.slice();
    const retained = this.#items.findIndex((item) => item.id === id);
    this.#index = retained >= 0 ? retained : 0;
    if (this.length === 0) this.pause();
    return before !== JSON.stringify(this.current);
  }
  move(direction, { manual = true } = {}) {
    if (direction !== 1 && direction !== -1) throw new TypeError('Direction must be 1 or -1.');
    if (manual) this.pause();
    if (this.length > 0) this.#index = (this.#index + direction + this.length) % this.length;
  }
  pause() { this.#playing = false; }
  resume() { if (this.length > 0) this.#playing = true; }
  clear() { this.#items = []; this.#index = 0; this.pause(); }
}
