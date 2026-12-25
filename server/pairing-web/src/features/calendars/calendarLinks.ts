import {createApiClient} from '../../shared/apiClient';
import {requiredElement, statusWriter} from '../../shared/dom';
import '../../styles/calendars.css';

interface CalendarLink {id: string; name: string; color: string; host: string; status: 'ok' | 'unavailable' | 'waiting'}
interface CalendarList {calendars: CalendarLink[]; colors: string[]; eventCount?: number}

const COLOR_NAMES: Record<string, string> = {'#33b679': 'Green', '#f6bf26': 'Yellow', '#8e24aa': 'Purple', '#f4511e': 'Orange',
  '#039be5': 'Blue', '#e67c73': 'Pink', '#0b8043': 'Dark green', '#7986cb': 'Lavender'};
const STATUS_TEXT = {ok: '', waiting: ' · Waiting for the first update', unavailable: ' · Could not be read last time. Check that it is still shared'};
const MAX_CALENDARS = 8;

/** Calendars added by address. The site never receives a saved address back, only the name of its website. */
export function createCalendarLinks(root: HTMLElement, apiUrl: string, getToken: () => Promise<string | null>) {
  let calendars: CalendarLink[] = [];
  let colors: string[] = [];
  let generation = 0;
  let busy = false;
  root.innerHTML = `<h2>Calendars by link</h2>
    <p class="meal-copy">Show a school, sports, Apple, Outlook or other shared calendar beside your Google Calendar. No extra Google permission is needed.</p>
    <div class="calendar-content" hidden>
      <div class="location-list calendar-list" aria-label="Your calendar links"></div>
      <form class="calendar-form"><div class="settings-fields">
        <div><label class="field-label" for="calendar-url">CALENDAR ADDRESS</label><input id="calendar-url" type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="2048" required placeholder="https:// or webcal://" aria-describedby="calendar-help" /></div>
        <div><label class="field-label" for="calendar-name">NAME (OPTIONAL)</label><input id="calendar-name" type="text" maxlength="40" placeholder="School" /></div>
      </div><p id="calendar-help" class="field-hint">Use the iCal or ICS address, not the page you see in the browser. Treat it like a password: anyone who has it can read that calendar. It is stored encrypted.</p>
      <button class="button button-primary" type="submit">Add calendar</button></form>
    </div><p class="status" role="status" aria-live="polite">Sign in to manage calendars.</p>`;
  const content = requiredElement(root, '.calendar-content');
  const list = requiredElement(root, '.calendar-list');
  const form = requiredElement<HTMLFormElement>(root, '.calendar-form');
  const url = requiredElement<HTMLInputElement>(root, '#calendar-url');
  const name = requiredElement<HTMLInputElement>(root, '#calendar-name');
  const message = statusWriter(requiredElement(root, '.status'));
  const request = createApiClient(apiUrl, getToken, {signIn: 'Sign in to manage calendars.', failure: 'Could not update your calendars.'});

  function row(calendar: CalendarLink) {
    const item = document.createElement('div');
    item.className = 'location-row calendar-row';
    const swatch = document.createElement('span');
    swatch.className = 'calendar-swatch';
    swatch.style.background = calendar.color;
    swatch.setAttribute('aria-hidden', 'true');
    const title = document.createElement('div');
    title.className = 'location-title';
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 40;
    input.value = calendar.name;
    input.setAttribute('aria-label', `Name of ${calendar.name}`);
    const hint = document.createElement('span');
    hint.textContent = `${calendar.host}${STATUS_TEXT[calendar.status]}`;
    if (calendar.status === 'unavailable') hint.className = 'calendar-problem';
    title.append(input, hint);
    const actions = document.createElement('div');
    actions.className = 'device-actions';
    const color = document.createElement('select');
    color.setAttribute('aria-label', `Color of ${calendar.name}`);
    color.append(...colors.map((value) => new Option(COLOR_NAMES[value] || value, value, false, value === calendar.color)));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button button-text';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove ${calendar.name}`);
    const save = () => {
      const next = input.value.trim();
      if (!next) { input.value = calendar.name; message('Enter a name for this calendar.', 'error'); return; }
      if (next !== calendar.name || color.value !== calendar.color) void change({action: 'update', id: calendar.id, name: next, color: color.value}, 'Calendar updated.');
    };
    input.onchange = save;
    color.onchange = save;
    remove.onclick = () => {
      if (window.confirm(`Remove ${calendar.name}? Its events leave your TVs, and its saved address is deleted.`)) void change({action: 'remove', id: calendar.id}, `${calendar.name} removed.`);
    };
    actions.append(color, remove);
    item.append(swatch, title, actions);
    return item;
  }

  function render() {
    list.replaceChildren(...calendars.map(row));
    root.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>('input, button, select').forEach((control) => { control.disabled = busy; });
    if (calendars.length >= MAX_CALENDARS) form.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button').forEach((control) => { control.disabled = true; });
  }

  /** Every request returns the whole list, so the page always shows what the TVs will use. */
  async function run(progress: string, action: () => Promise<CalendarList>, done: (result: CalendarList) => string): Promise<boolean> {
    if (busy) return false;
    const current = generation;
    busy = true;
    render();
    message(progress);
    try {
      const result = await action();
      if (current !== generation) return false;
      ({calendars, colors} = result);
      content.hidden = false;
      message(done(result), 'success');
      return true;
    } catch (error) {
      if (current === generation) message(error instanceof Error ? error.message : 'Could not update your calendars.', 'error');
      return false;
    } finally {
      if (current === generation) { busy = false; render(); }
    }
  }
  const change = (body: object, done: string) => run('Saving…', () => request<CalendarList>('calendarLinks', 'POST', body), () => done);

  async function load() {
    generation++;
    busy = false;
    await run('Loading calendars…', () => request<CalendarList>('calendarLinks'), ({calendars: loaded}) =>
      loaded.length ? 'Changes reach running TVs within a few minutes.' : 'No calendar links yet. Add one below.');
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (busy || !form.reportValidity()) return;
    const body = {action: 'add', url: url.value.trim(), name: name.value.trim(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone};
    void run('Checking the calendar…', () => request<CalendarList>('calendarLinks', 'POST', body), ({calendars: saved, eventCount}) =>
      `${saved[saved.length - 1].name} added. ${eventCount ? `Found ${eventCount} upcoming ${eventCount === 1 ? 'event' : 'events'}.` : 'It has no events in the next few weeks.'}`)
      .then((added) => { if (added) { form.reset(); url.focus(); } });
  });

  function clear() {
    generation++;
    busy = false;
    calendars = [];
    list.replaceChildren();
    form.reset();
    content.hidden = true;
    message('Sign in to manage calendars.');
  }
  return {load, clear};
}
