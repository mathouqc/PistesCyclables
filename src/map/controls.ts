import type { IControl, Map as MapLibreMap } from 'maplibre-gl';
import type { Basemap } from './basemaps';
import { h, icon } from '../ui/dom';
import { icons } from '../ui/icons';

/** Simple button styled like MapLibre's controls. */
export class ButtonControl implements IControl {
  #container?: HTMLElement;
  #button?: HTMLButtonElement;
  #pressed: boolean | undefined;

  /** `pressed` makes it a toggle button (updated with `setPressed`). */
  constructor(private readonly options: { title: string; icon: string; onClick: () => void; pressed?: boolean }) {
    this.#pressed = options.pressed;
  }

  onAdd(): HTMLElement {
    this.#button = h('button', {
      type: 'button',
      title: this.options.title,
      'aria-label': this.options.title,
      'aria-pressed': this.#pressed === undefined ? undefined : String(this.#pressed),
    });
    this.#button.append(icon(this.options.icon));
    this.#button.addEventListener('click', this.options.onClick);
    this.#container = h('div', { class: 'maplibregl-ctrl maplibregl-ctrl-group' }, this.#button);
    return this.#container;
  }

  onRemove(): void {
    this.#container?.remove();
  }

  setPressed(pressed: boolean): void {
    this.#pressed = pressed;
    this.#button?.setAttribute('aria-pressed', String(pressed));
  }
}

/** A layer drawn over the basemap, switched on and off from the basemap picker. */
export interface OverlayToggle {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** Basemap picker, followed by the overlays' checkboxes. */
export class BasemapControl implements IControl {
  #container?: HTMLElement;
  #menu?: HTMLElement;
  #toggle?: HTMLButtonElement;
  #current: string;

  constructor(
    private readonly basemaps: Basemap[],
    current: string,
    private readonly onChange: (id: string) => void,
    private readonly overlays: OverlayToggle[] = [],
  ) {
    this.#current = current;
  }

  onAdd(_map: MapLibreMap): HTMLElement {
    const title = this.overlays.length > 0 ? 'Fond de carte et superpositions' : 'Fond de carte';
    this.#toggle = h('button', {
      type: 'button',
      title,
      'aria-label': title,
      'aria-haspopup': 'true',
      'aria-expanded': 'false',
    });
    this.#toggle.append(icon(icons.layers));
    this.#toggle.addEventListener('click', () => this.#setOpen(this.#toggle!.getAttribute('aria-expanded') !== 'true'));

    const basemapGroup = h('div', { class: 'basemap-group', role: 'radiogroup', 'aria-label': 'Fond de carte' });
    for (const basemap of this.basemaps) {
      const input = h('input', { type: 'radio', name: 'basemap', value: basemap.id });
      input.checked = basemap.id === this.#current;
      input.addEventListener('change', () => {
        this.#current = basemap.id;
        this.onChange(basemap.id);
        this.#setOpen(false);
      });
      basemapGroup.append(h('label', { class: 'basemap-option' }, input, h('span', {}, basemap.label)));
    }
    this.#menu = h('div', { class: 'basemap-menu', hidden: true }, basemapGroup);

    // Unlike a basemap, an overlay leaves the menu open: the map shows the change beside it.
    if (this.overlays.length > 0) {
      const overlayGroup = h('div', { class: 'basemap-group', role: 'group', 'aria-label': 'Superpositions' });
      for (const overlay of this.overlays) {
        const input = h('input', { type: 'checkbox' });
        input.checked = overlay.checked;
        input.addEventListener('change', () => overlay.onChange(input.checked));
        overlayGroup.append(h('label', { class: 'basemap-option' }, input, h('span', {}, overlay.label)));
      }
      this.#menu.append(overlayGroup);
    }

    this.#container = h('div', { class: 'maplibregl-ctrl maplibregl-ctrl-group basemap-ctrl' }, this.#toggle, this.#menu);
    document.addEventListener('pointerdown', this.#onDocumentPointerDown);
    document.addEventListener('keydown', this.#onKeyDown);
    return this.#container;
  }

  onRemove(): void {
    document.removeEventListener('pointerdown', this.#onDocumentPointerDown);
    document.removeEventListener('keydown', this.#onKeyDown);
    this.#container?.remove();
  }

  #setOpen(open: boolean): void {
    this.#menu!.hidden = !open;
    this.#toggle!.setAttribute('aria-expanded', String(open));
  }

  #onDocumentPointerDown = (event: PointerEvent) => {
    if (!this.#container?.contains(event.target as Node)) this.#setOpen(false);
  };

  #onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !this.#menu?.hidden) {
      event.preventDefault(); // Keeps the key from also deselecting the trail.
      this.#setOpen(false);
      this.#toggle?.focus();
    }
  };
}
