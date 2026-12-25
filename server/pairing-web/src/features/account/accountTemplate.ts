import {ACTIVITY_ENABLED} from '../../shared/features';

export function accountTemplate(): string {
  return `<section id="account-controls" class="account-controls" aria-labelledby="account-controls-title" hidden>
        <h2 id="account-controls-title" class="sr-only">Manage your TVs and account</h2>
        <p class="meal-copy">Your linked TVs share dashboard design, weather cities, photos, and Google connections. Favorite apps are specific to each TV.</p>
        <section id="device-manager" class="device-manager" aria-label="Linked TVs"></section>
        <h2>Connected services</h2>
        <div id="connection-status" class="connection-status" aria-live="polite">Checking connected services…</div>
        <p class="field-hint">${ACTIVITY_ENABLED ? 'Calendar and activity use' : 'Calendar uses'} read access. Tasks access also lets the TV complete tasks. Sheets access is read-only; Google Photos uses only photos you select.</p>
        <a class="mode-link" href="/calendars">Connect or disconnect Calendar & Tasks</a><br/>
        <a class="mode-link" href="https://myaccount.google.com/connections" target="_blank" rel="noopener noreferrer">Review Google permissions ↗</a>
        <details class="help-panel account-danger"><summary>Disconnect services or remove account data</summary><p>These actions can sign out linked TVs. You’ll see the exact effect before confirming.</p><div class="account-actions">
          <button id="disconnect-photos-button" class="button button-text" type="button">Remove saved photos and sign out TVs</button>
          <button id="disconnect-google-button" class="button button-text" type="button">Disconnect ${ACTIVITY_ENABLED ? 'Calendar, Tasks and activity' : 'Calendar and Tasks'}; sign out TVs</button>
          <button id="revoke-button" class="button button-text" type="button">Sign out on every device</button>
          <button id="delete-account-button" class="button button-text danger" type="button">Delete account and saved data</button>
        </div></details>
        <p id="account-status" class="status" role="status" aria-live="polite"></p>
      </section>`;
}
