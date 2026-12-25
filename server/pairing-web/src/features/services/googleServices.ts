import {ACTIVITY_ENABLED} from '../../shared/features';
import {createApiClient} from '../../shared/apiClient';
import {requiredElement, statusWriter} from '../../shared/dom';
import {googleAuthorizationUrl} from '../../shared/googleAuthorization';
import '../../styles/calendars.css';

type Service = 'calendar' | 'tasks' | 'activity';
type Connections = Partial<Record<Service, boolean>>;

const SERVICES: Record<Service, {name: string; purpose: string; removal: string}> = {
  calendar: {name: 'Google Calendar', purpose: 'Shows your events. HomeScreen can only read them.', removal: 'Your Google events leave your TVs. Calendars added by link stay.'},
  tasks: {name: 'Google Tasks', purpose: 'Shows your to-do lists and lets the TV mark a task done.', removal: 'Your tasks leave your TVs. Nothing in Google Tasks changes.'},
  activity: {name: 'Google Fit', purpose: 'Shows your steps and distance. HomeScreen can only read them.', removal: 'Your activity leaves your TVs.'},
};
const OFFERED: Service[] = ACTIVITY_ENABLED ? ['calendar', 'tasks', 'activity'] : ['calendar', 'tasks'];

/** What to say after Google's permission screen, or null when the page was opened normally. */
export function serviceResult(params: URLSearchParams): {text: string; kind: 'success' | 'error'} | null {
  const name = SERVICES[params.get('service') as Service]?.name;
  if (!name) return null;
  switch (params.get('result')) {
    case 'service_connected': return {text: `${name} is connected. It appears on your TVs within a few minutes.`, kind: 'success'};
    case 'service_denied': return {text: `${name} was not allowed, so nothing changed. To add it, connect again and tick its box if Google shows one.`, kind: 'error'};
    case 'service_error': return {text: `${name} could not be connected. Use the Google account you are signed in with here, then try again.`, kind: 'error'};
    default: return null;
  }
}

/** One row for each Google service, connected or removed on its own. */
export function createGoogleServices(root: HTMLElement, apiUrl: string, getToken: () => Promise<string | null>, params = new URLSearchParams()) {
  let connections: Connections = {};
  let generation = 0;
  let busy = false;
  root.innerHTML = `<h2>From your Google account</h2>
    <p class="meal-copy">Add only what you want on your TV. Google asks about each one separately.</p>
    <div class="location-list service-list" aria-label="Google services" hidden></div>
    <p class="status" role="status" aria-live="polite">Sign in to connect your Google account.</p>`;
  const list = requiredElement(root, '.service-list');
  const message = statusWriter(requiredElement(root, '.status'));
  const request = createApiClient(apiUrl, getToken, {signIn: 'Sign in to connect your Google account.', failure: 'Could not reach your connections.'});
  let result = serviceResult(params);

  function row(service: Service) {
    const {name, purpose, removal} = SERVICES[service];
    const connected = Boolean(connections[service]);
    const item = document.createElement('div');
    item.className = 'location-row';
    const title = document.createElement('div');
    title.className = 'location-title';
    const heading = document.createElement('strong');
    heading.textContent = name;
    const hint = document.createElement('span');
    hint.textContent = connected ? `Connected · ${purpose}` : purpose;
    title.append(heading, hint);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `button ${connected ? 'button-text' : 'button-primary'}`;
    button.textContent = connected ? 'Disconnect' : 'Connect';
    button.setAttribute('aria-label', `${button.textContent} ${name}`);
    button.disabled = busy;
    button.onclick = () => {
      if (!connected) void run(async (current) => {
        const url = googleAuthorizationUrl(await request('googleServices', 'POST', {action: 'connect', service}), 'The server returned an invalid Google permission URL.');
        if (current()) window.location.assign(url);
        return `Opening Google for ${name}…`;
      }, `Opening Google for ${name}…`);
      else if (window.confirm(`Disconnect ${name}? ${removal}`)) void run(async (current) => {
        const saved = await request<{services: Connections}>('googleServices', 'POST', {action: 'disconnect', service});
        if (current()) connections = saved.services;
        return `${name} disconnected.`;
      }, 'Disconnecting…');
    };
    item.append(title, button);
    return item;
  }
  const render = () => {list.replaceChildren(...OFFERED.map(row));};

  async function run(action: (current: () => boolean) => Promise<string>, progress: string) {
    if (busy) return;
    const operation = generation;
    const current = () => operation === generation;
    busy = true;
    render();
    message(progress);
    try {
      const done = await action(current);
      if (current()) message(done, 'success');
    } catch (error) {
      if (current()) message(error instanceof Error ? error.message : 'Could not update this connection.', 'error');
    } finally {
      if (current()) {busy = false; render();}
    }
  }

  async function load() {
    const operation = ++generation;
    busy = false;
    message('Checking your connections…');
    try {
      const saved = await request<{services: Connections}>('googleServices');
      if (operation !== generation) return;
      connections = saved.services;
      list.hidden = false;
      render();
      message(result?.text || '', result?.kind);
      result = null;
    } catch (error) {
      if (operation === generation) message(error instanceof Error ? error.message : 'Could not reach your connections.', 'error');
    }
  }
  function clear() {
    generation++;
    busy = false;
    connections = {};
    list.hidden = true;
    list.replaceChildren();
    message('Sign in to connect your Google account.');
  }
  return {load, clear};
}
