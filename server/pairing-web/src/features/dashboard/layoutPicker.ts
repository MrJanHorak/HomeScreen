import {applyLayout, currentLayout, READY_LAYOUTS} from '../../../../functions/src/utils/layouts';
import type {ReadyLayoutId} from '../../../../functions/src/utils/layouts';
import {widgetGridFromRows} from '../../../../functions/src/utils/widgets';
import type {Widget, WidgetLayout} from '../../../../functions/src/utils/widgets';
import {requiredElement} from '../../shared/dom';
import type {Appearance} from './appearanceModel';
import '../../styles/themes.css';

const TILE_LABELS: Record<Widget['kind'], string> = {
  weather: 'Weather', schedule: 'Schedule', activity: 'Activity', media: 'Watching', meal: 'Meals', todo: 'Tasks', poll: 'Poll', feed: 'News',
};

function drawSample(sample: HTMLElement, layout: WidgetLayout) {
  sample.replaceChildren(...(layout.grid || widgetGridFromRows(layout.widgets)).items.map((item) => {
    const tile = document.createElement('span');
    tile.textContent = TILE_LABELS[layout.widgets.find((widget) => widget.id === item.id)!.kind];
    tile.style.gridColumn = `${item.x + 1} / span ${item.width}`;
    tile.style.gridRow = `${item.y + 1} / span ${item.height}`;
    return tile;
  }));
}

/** Moves cards and leaves colors, fonts and photos alone. It edits the draft, so Undo brings the old places back. */
export function createLayoutPicker(root: HTMLElement, update: (change: (appearance: Appearance) => Appearance) => void) {
  root.innerHTML = `
    <p class="field-hint">A layout moves your cards and hides the ones it leaves out. Any theme works with any layout. Movie night shows your schedule until you add a poll, and Morning paper adds BBC World headlines if you have no feed yet.</p>
    <div class="theme-list" role="group" aria-label="Ready-made layouts"></div>`;
  const list = requiredElement(root, '.theme-list');
  const cards = (Object.keys(READY_LAYOUTS) as ReadyLayoutId[]).map((id) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'theme-card';
    button.dataset.layout = id;
    const sample = document.createElement('span'), name = document.createElement('strong'), description = document.createElement('small');
    sample.className = 'layout-sample';
    sample.setAttribute('aria-hidden', 'true');
    name.textContent = READY_LAYOUTS[id].label;
    description.textContent = READY_LAYOUTS[id].description;
    button.append(sample, name, description);
    button.addEventListener('click', () => update((appearance) => applyLayout(appearance, id)));
    list.append(button);
    return {id, button, sample};
  });
  return {render(appearance: Appearance, busy: boolean) {
    const active = currentLayout(appearance);
    for (const {id, button, sample} of cards) {
      button.disabled = busy;
      button.setAttribute('aria-pressed', String(id === active));
      drawSample(sample, applyLayout(appearance, id).widgetLayout!);
    }
  }};
}
