import { normalizePaletteView, parsePaletteFile, type PaletteDraft, type PaletteView } from '../../core/palette-profile';
import { paletteCss } from '../../core/palette-resolver';
import { createPaletteEditor } from './palette-editor';
import type { AcmHostBridgeLike, VsCodeApiLike } from './webview-types';

/** Replace the settings siblings without detaching the live editor or its ancestors.
 * Moving even the same input out of the document closes native pickers and loses focus. */
export function patchPaletteSettings(pane: HTMLElement, staging: DocumentFragment): boolean {
    function slot(root: ParentNode): Element | null {
        const nodes = root.querySelectorAll('#settingsGroupDisplay,#paletteEditor');
        const editor = nodes[1];
        return nodes.length === 2 && editor.matches('div.stg-categories > div.stg-column > details#settingsGroupDisplay[data-settings-group="display-language"] > div#paletteEditor')
            && editor.parentElement?.parentElement?.parentElement?.parentNode === root ? editor : null;
    }
    let current = slot(pane), next = slot(staging);
    if (!current || !next) { return false; }
    // Both paths are complete and unique. Discard the incoming editor subtree.
    while (next) {
        while (current.previousSibling) { current.previousSibling.remove(); }
        while (current.nextSibling) { current.nextSibling.remove(); }
        while (next.previousSibling) { current.before(next.parentNode!.firstChild!); }
        while (next.nextSibling) { current.after(next.parentNode!.lastChild!); }
        current = current.parentElement!;
        next = next.parentElement;
    }
    return true;
}

export function createPaletteBridge(options: {
    bridge: AcmHostBridgeLike | null;
    vscode: VsCodeApiLike;
    language(): 'zh' | 'en' | 'both';
    sendBridgeOrPost(
        message: Record<string, unknown>,
        result: (data: Record<string, unknown> | null) => void,
        failed: () => void,
    ): void;
    download(filename: string, json: string, mime: string): boolean;
}) {
    const { bridge, vscode } = options;
    const app = bridge && bridge.surface !== 'vscode';
    const style = document.getElementById('acm-palette');
    let initial: unknown;
    try { initial = JSON.parse(style?.getAttribute('data-view') || 'null'); } catch { /* use the default */ }
    let confirmed = normalizePaletteView(initial);
    let draft: PaletteDraft | null = null;
    let visible = false;
    let editor: ReturnType<typeof createPaletteEditor> | undefined;

    function paint(): void {
        if (style) { style.textContent = paletteCss(visible && draft ? draft : confirmed); }
    }

    function commit(view: PaletteView): void {
        if (view.rev <= confirmed.rev) { return; }
        confirmed = view;
        // A replacement client on this document starts from the last receipt, never a draft.
        style?.setAttribute('data-view', JSON.stringify(view));
        if (!visible || !draft) { paint(); }
        if (visible) { editor?.sync(view); }
    }

    function receive(data: Record<string, unknown>): void {
        const view = editor?.receive(data, confirmed);
        if (view) { commit(view); }
    }

    function mount(): void {
        if (!visible) { return; }
        editor ??= createPaletteEditor({
            language: options.language,
            preview(value) { draft = value; paint(); },
            download(json) {
                if (!parsePaletteFile(json)) { return false; }
                if (!app) {
                    vscode.postMessage({ command: 'exportPalette', json });
                    return true;
                }
                const filename = 'acm-palette-v1.json';
                const mime = 'application/json;charset=utf-8';
                return bridge.downloadFile?.(filename, json, mime) ?? options.download(filename, json, mime);
            },
            send(message) {
                const { requestId } = message;
                const failed = () => receive({ type: 'paletteResult', requestId, error: 'storage' });
                options.sendBridgeOrPost(app ? message : { command: 'palette', ...message }, result => {
                    if (result?.requestId === requestId && result.type === 'paletteResult') { receive(result); }
                    else { failed(); }
                }, failed);
            },
        });
        editor.sync(confirmed);
        editor.mount();
    }

    return {
        receive,
        get hasDraft() { return editor?.hasDraft; },
        sync(value: unknown) {
            if (value !== undefined) { commit(normalizePaletteView(value)); }
        },
        show(settings: boolean) {
            // Standalone receives only the active view and has no library channel.
            const next = settings && bridge?.surface !== 'standalone' && !!document.getElementById('paletteEditor');
            if (visible !== next) {
                visible = next;
                if (draft) { paint(); }
            }
            mount();
        },
        dispose() {
            editor?.dispose();
            editor = undefined;
            if (draft) { visible = false; paint(); }
        },
    };
}
