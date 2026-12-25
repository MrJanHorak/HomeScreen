import {displayFont, normalizeLook} from '../../../../functions/src/utils/look';
import {normalizeReading} from '../../../../functions/src/utils/reading';
import {applyTheme, clearCardStyles, currentTheme, styledCardCount, THEMES} from '../../../../functions/src/utils/themes';
import type {ThemeId} from '../../../../functions/src/utils/themes';
import {requiredElement} from '../../shared/dom';
import {normalizeAppearance} from './appearanceModel';
import type {Appearance} from './appearanceModel';
import {previewBackground, previewLook} from './preview/lookPreview';
import '../../styles/themes.css';

function themeCard(id: ThemeId): HTMLButtonElement {
  const theme = THEMES[id], appearance = applyTheme(normalizeAppearance(null), id);
  const look = previewLook(appearance), choices = normalizeLook(appearance.look);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'theme-card';
  button.dataset.theme = id;
  const sample = document.createElement('span');
  sample.className = 'theme-sample';
  sample.setAttribute('aria-hidden', 'true');
  sample.style.background = previewBackground(appearance);
  sample.style.fontFamily = displayFont(normalizeReading(null), choices).css;
  for (const text of ['5:30', '68°']) {
    const tile = document.createElement('span');
    tile.textContent = text;
    tile.style.background = look?.background || choices.surface || '';
    tile.style.borderColor = look?.border || '#ffffff24';
    tile.style.borderRadius = `${Math.round((choices.radius ?? 20) / 2.5)}px`;
    sample.append(tile);
  }
  (sample.firstElementChild as HTMLElement).style.color = theme.accent;
  const name = document.createElement('strong');
  name.textContent = theme.label;
  const description = document.createElement('small');
  description.textContent = theme.description;
  button.append(sample, name, description);
  return button;
}

/** One choice sets colors, font, card look and background. It edits the draft, so Undo brings the old look back. */
export function createThemePicker(root: HTMLElement, update: (change: (appearance: Appearance) => Appearance) => void) {
  root.innerHTML = `
    <p class="field-hint">A theme sets the colors, font, card look and background together. Your cards and layout stay where they are, and you can change any part afterwards. Fonts & reading choices such as OpenDyslexic take priority.</p>
    <div id="theme-list" class="theme-list" role="group" aria-label="Themes"></div>
    <div id="theme-styled" hidden><p class="field-hint"></p><button id="theme-follow" class="button button-text" type="button">Use the theme on all cards</button></div>`;
  const list = requiredElement(root, '#theme-list'), styled = requiredElement(root, '#theme-styled');
  const follow = requiredElement<HTMLButtonElement>(root, '#theme-follow');
  const cards = (Object.keys(THEMES) as ThemeId[]).map((id) => {
    const card = themeCard(id);
    card.addEventListener('click', () => update((appearance) => applyTheme(appearance, id)));
    list.append(card);
    return card;
  });
  follow.addEventListener('click', () => update(clearCardStyles));
  return {render(appearance: Appearance, busy: boolean) {
    const active = currentTheme(appearance), count = styledCardCount(appearance);
    for (const card of cards) {
      card.disabled = busy;
      card.setAttribute('aria-pressed', String(card.dataset.theme === active));
    }
    follow.disabled = busy;
    styled.hidden = count === 0;
    requiredElement(styled, 'p').textContent = `${count === 1 ? '1 card has its own style and does' : `${count} cards have their own style and do`} not follow the theme.`;
  }};
}
