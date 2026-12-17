import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

function browserCandidates(): string[] {
    if (process.env.ACM_GATE_CHROMIUM) { return [process.env.ACM_GATE_CHROMIUM]; }
    switch (process.platform) {
        case 'darwin':
            return [
                '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
                '/Applications/Chromium.app/Contents/MacOS/Chromium',
                '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            ];
        case 'win32': {
            const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA];
            return ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']
                .flatMap(relative => roots.flatMap(root => root ? [join(root, relative)] : []));
        }
        default:
            // Ubuntu CI can also have a chromium snap shim without a working sandbox.
            return ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
    }
}

export const chrome = browserCandidates().find(file => existsSync(file));
if (!chrome && (process.env.ACM_GATE_CHROMIUM || process.env.CI)) {
    throw new Error('Offline browser tests require Chrome, Chromium or Edge. Set ACM_GATE_CHROMIUM to the browser executable.');
}

// Desktop Chrome can clamp --window-size. An iframe gives the panel the actual target viewport.
export function renderOffline(html: string, width: number, height = 800, virtualTimeMs?: number): string {
    if (!chrome) { throw new Error('No local Chromium executable found'); }
    const dir = mkdtempSync(join(tmpdir(), 'acm-browser-'));
    try {
        const path = join(dir, 'panel.html');
        const srcdoc = html.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
        writeFileSync(path, `<!doctype html><body><iframe width="${width}" height="${height}" srcdoc="${srcdoc}"></iframe>`);
        return execFileSync(chrome, [
            // These assertions read layout and DOM state. Use the same software
            // rendering path on desktop and hosted runners without a display.
            '--headless', '--disable-gpu',
            '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
            '--disable-component-update', '--host-resolver-rules=MAP * ~NOTFOUND', '--use-mock-keychain',
            '--password-store=basic', '--user-data-dir=' + join(dir, 'profile'),
            ...(virtualTimeMs ? ['--virtual-time-budget=' + virtualTimeMs] : []),
            '--dump-dom', pathToFileURL(path).href,
        ], { encoding: 'utf8', timeout: 17_000, maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } finally {
        rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    }
}
