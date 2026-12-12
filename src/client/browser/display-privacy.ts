import type { WebviewSavedState } from './webview-types';
import type { DisplayPolicy } from '../../core/display-identity';
export type { DisplayPolicy } from '../../core/display-identity';

export interface DisplayPrivacyUpdate {
    displayPolicy?: unknown;
    displayLocalAvailable?: unknown;
    privacyMasked?: unknown;
    masked?: unknown;
}

/** A display-name preference never grants access to account or raw data. */
export function createDisplayPrivacyController(doc: Document, standalone: boolean) {
    const body = doc.body;
    const button = doc.getElementById('displayPrivacyToggle') as HTMLButtonElement | null;
    let available = !standalone && body?.getAttribute('data-display-local-available') === 'true';
    let policy: DisplayPolicy = !standalone && body?.getAttribute('data-display-policy') === 'local'
        && body?.getAttribute('data-display-local-available') !== 'false' ? 'local' : 'strict';
    if (policy === 'local') { available = true; }
    // A first, unpaired SDK document can become local on its first verified snapshot.
    let locked = available && policy === 'strict';
    let pending: DisplayPolicy | undefined;
    let accountLocked = false;

    function render(): void {
        body?.setAttribute('data-display-policy', policy);
        body?.setAttribute('data-display-local-available', String(available));
        if (!button) { return; }
        button.disabled = !available || pending !== undefined;
        button.setAttribute('aria-pressed', String(policy === 'strict'));
        button.setAttribute('aria-busy', String(pending !== undefined));
        button.classList.toggle('active', policy === 'strict');
    }
    render();
    return {
        get policy() { return policy; },
        get pending() { return pending; },
        begin(): DisplayPolicy | undefined {
            if (!available || pending !== undefined) { return undefined; }
            pending = policy === 'local' ? 'strict' : 'local';
            policy = 'strict';
            locked = true;
            accountLocked = true;
            render();
            return pending;
        },
        fail(): void {
            pending = undefined;
            policy = 'strict';
            locked = true;
            render();
        },
        accountAction(masked: boolean): void {
            pending = undefined;
            accountLocked = locked = masked;
            if (masked) { policy = 'strict'; }
            render();
        },
        /** Check the policy *before* allowing any markup or account state to change. */
        accept(update: DisplayPrivacyUpdate): boolean {
            const masked = typeof update.masked === 'boolean' ? update.masked : update.privacyMasked;
            if (accountLocked && masked === false) { return false; }
            if (typeof update.displayLocalAvailable === 'boolean') {
                available = !standalone && update.displayLocalAvailable;
            }
            const next = update.displayPolicy === 'local' ? 'local' : 'strict';
            if (next === 'local' && (!available || (locked && pending !== 'local'))) {
                // A re-bound window may offer the toggle again, never restore names by itself.
                if (available && policy === 'strict') { render(); }
                return false;
            }
            if (pending && (next !== pending || masked !== true)) { return false; }
            if (next === 'strict' && policy === 'local') { locked = true; }
            if (next === 'local') { locked = false; }
            pending = undefined;
            policy = next;
            render();
            return true;
        },
    };
}

/** Clear free text and name-bearing filters, preserving unrelated panel preferences. */
export function clearDisplayFilters(state: WebviewSavedState, doc: Document): void {
    for (const key of ['historySearch', 'historyFilter', 'sessionSearch', 'workspaceFilter', 'sessionFilter',
        'requestSearch', 'requestFilters', 'sessionFilters', 'lentFilter']) {
        delete state[key];
    }
    for (const input of Array.from(doc.querySelectorAll<HTMLInputElement>(
        '#historySearchInput, #reqSearchInput, #ctxItemSearchInput, #tab-sessions input[type="search"], #tab-requests input[type="search"]',
    ))) {
        input.value = '';
    }
}
