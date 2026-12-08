// SPDX-License-Identifier: MPL-2.0

import type {
    BrowserHost, ContextMenuMethod, MenuItem, RenderedBlock, ScratchBlocksPort,
    ScriptTransferContext, StageMenus, StageTransferContext, WorkspacePort
} from './types.js';
export type * from './types.js';
import {exportScript, importScript, importScriptWithReceipt, parseScript, summarizeScript, MAX_BYTES} from './format.js';
import type {ScriptFile} from './types.js';
import {createScriptClipboard, scratchblocksText} from './clipboard.js';
import {installScriptDrag} from './script-drag.js';
import {exportStage, importStage} from './stage.js';
import {blockMenuLabels, markCoreMenuItems, orderBlockMenu, type MenuBlockPlace} from './menu.js';
export {blockMenuLabels, type MenuBlockPlace, type MenuLocaleLabels} from './menu.js';
export * from './format.js';
export * from './clipboard.js';
export * from './stage.js';
export * from './project-json-transfer.js';

const labels = (locale = 'en') => String(locale).startsWith('ja') ? {
    import: 'ファイルから読み込み…', paste: '貼り付け',
    exportStage: 'ステージを書き出し', importStage: 'ステージを読み込み（追加）', error: '読み込み・書き出しに失敗しました'
} : {import: 'Load from File…', paste: 'Paste',
    exportStage: 'Export Stage', importStage: 'Import Stage (add)', error: 'Transfer failed'};

/**
 * The paste item's label, naming what the clipboard holds: "貼り付け：2つのスクリプト（計10個のブロック）".
 * Without a known script it is the plain label.
 */
export function pasteLabel (script: ScriptFile | null | undefined, locale = 'en'): string {
    const plain = labels(locale).paste;
    if (!script) return plain;
    const {scripts, blocks} = summarizeScript(script);
    if (!scripts) return plain;
    if (String(locale).startsWith('ja')) {
        return `${plain}：${scripts}つのスクリプト（${scripts > 1 ? '計' : ''}${blocks}個のブロック）`;
    }
    const stacks = scripts === 1 ? '1 script' : `${scripts} scripts`;
    const count = blocks === 1 ? '1 block' : `${blocks} blocks`;
    return `${plain}: ${stacks} (${scripts > 1 ? `${count} in all` : count})`;
}

function download (host: BrowserHost, data: Blob | string, filename: string, type?: string): void {
    const blob = data instanceof host.Blob ? data : new host.Blob([data], {type});
    const url = host.URL.createObjectURL(blob);
    const link = host.document.createElement('a');
    link.href = url;
    link.download = filename;
    host.document.body.append(link);
    link.click();
    link.remove();
    host.setTimeout(() => host.URL.revokeObjectURL(url), 1000);
}

function pick (host: BrowserHost, accept: string, read: (file: File) => Promise<void>, onError: (error: unknown) => void): void {
    const input = host.document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';
    input.onchange = () => {
        const file = input.files?.[0];
        input.remove();
        if (file) Promise.resolve().then(() => read(file)).catch(onError);
    };
    input.oncancel = () => input.remove();
    host.document.body.append(input);
    input.click();
}

type MenuOwner = RenderedBlock | WorkspacePort;
interface MenuContext {menu(owner: MenuOwner, items: MenuItem[], isBlock: boolean): void}
interface MenuInstallation {
    contexts: Map<WorkspacePort, MenuContext>;
    release(): void;
}
const installations = new WeakMap<ScratchBlocksPort, MenuInstallation>();
function installMenus (ScratchBlocks: ScratchBlocksPort): MenuInstallation {
    if (installations.has(ScratchBlocks)) return installations.get(ScratchBlocks)!;
    const contexts = new Map<WorkspacePort, MenuContext>();
    const originals: (() => void)[] = [];
    const wrap = (object: {showContextMenu_: ContextMenuMethod}, name: 'showContextMenu_', isBlock: boolean) => {
        const original = object[name];
        const wrapped: ContextMenuMethod = function (this: MenuOwner, ...args: unknown[]) {
            const context = contexts.get(isBlock ? (this as RenderedBlock).workspace : this as WorkspacePort);
            if (!context) return original.apply(this, args);
            const show = ScratchBlocks.ContextMenu.show;
            const owner = this;
            ScratchBlocks.ContextMenu.show = function (this: ScratchBlocksPort['ContextMenu'], event: Event, items: MenuItem[], rtl?: boolean) {
                context.menu(owner, items, isBlock);
                return show.call(this, event, items, rtl);
            };
            try { return original.apply(this, args); }
            finally { ScratchBlocks.ContextMenu.show = show; }
        };
        object[name] = wrapped;
        originals.push(() => { if (object[name] === wrapped) object[name] = original; });
    };
    wrap(ScratchBlocks.BlockSvg.prototype, 'showContextMenu_', true);
    wrap(ScratchBlocks.WorkspaceSvg.prototype, 'showContextMenu_', false);
    const installed = {contexts, release () {
        if (contexts.size) return;
        for (const restore of originals) restore();
        installations.delete(ScratchBlocks);
    }};
    installations.set(ScratchBlocks, installed);
    return installed;
}

export function attachScriptTransfer ({vm, workspace, ScratchBlocks, document, locale = 'en',
    canUse = () => true, projectTransfer, sharedClipboard, onError = () => {}}: ScriptTransferContext): {dispose(): void} {
    const host = document.defaultView as unknown as BrowserHost;
    const text = labels(locale);
    const report = (error: unknown) => { onError(error); host.alert(`${text.error}: ${error instanceof Error ? error.message : String(error)}`); };
    const clipboard = projectTransfer ? null : createScriptClipboard(host, sharedClipboard);
    let disposed = false;
    // The OS clipboard can only be read asynchronously, so the menu names the script last seen there:
    // read again whenever the window comes back to the front, and after every copy and paste here.
    let seen: ScriptFile | null = null;
    const look = () => {
        if (!projectTransfer || disposed) return;
        projectTransfer.read().then(raw => { seen = raw === null ? null : parseScript(raw); }, () => { seen = null; });
    };
    if (projectTransfer) {
        look();
        host.addEventListener?.('focus', look);
    }
    const known = () => projectTransfer ? seen : clipboard!.peek();
    const run = (action: () => unknown) => () => { Promise.resolve().then(action).catch(report); };
    const copy = (block: RenderedBlock) => {
        const script = exportScript(vm, vm.editingTarget, block.id);
        const plain = scratchblocksText(block.getRootBlock());
        if (!projectTransfer) return clipboard!.copy(script, plain);
        seen = script;
        return projectTransfer.copy(JSON.stringify(script), plain).catch(error => { look(); throw error; });
    };
    const position = () => {
        const metrics = workspace.getMetrics();
        return {x: (metrics.viewLeft + 30) / workspace.scale, y: (metrics.viewTop + 30) / workspace.scale};
    };
    const paste = async () => {
        const target = vm.editingTarget;
        const script = projectTransfer ? await projectTransfer.read().then(raw => raw === null ? null : parseScript(raw)) :
            await clipboard!.read();
        if (projectTransfer) seen = script;
        if (disposed || target !== vm.editingTarget || !canUse()) return true;
        if (!script) return false;
        if (projectTransfer) await receive(target, script);
        else await importScript(vm, target, script, {position: position()});
        return true;
    };
    const receive = (target: ScriptTransferContext['vm']['editingTarget'], script: ReturnType<typeof parseScript>) =>
        importScriptWithReceipt(vm, target, script, {position: position(),
            canCommit: () => !disposed && target === vm.editingTarget && canUse()});
    const detachDrag = projectTransfer && installScriptDrag({vm, workspace, ScratchBlocks, document, locale,
        canUse, projectTransfer}, receive, report);
    const install = installMenus(ScratchBlocks);
    install.contexts.set(workspace, {menu (owner, items, isBlock) {
        const block = owner as RenderedBlock;
        if (!canUse()) return;
        if (isBlock) {
            if (block.isInFlyout || block.isShadow() || !vm.editingTarget.blocks.getBlock(block.id)) return;
            markCoreMenuItems(items, ScratchBlocks.Msg);
            const menu = blockMenuLabels(locale);
            const place: MenuBlockPlace = {top: !block.getParent?.(), last: !block.getNextBlock?.(), type: block.type};
            items.push({text: menu.saveScript, enabled: true, _twPlusMenuRole: 'saveScript', twPlusMenuIcon: 'export',
                callback: run(() => {
                    const data = exportScript(vm, vm.editingTarget, block.id);
                    download(host, JSON.stringify(data, null, 2), 'script.blocks3', 'application/json');
                })});
            items.push({text: menu.copyScript, enabled: true, _twPlusMenuRole: 'copyScript', twPlusMenuIcon: 'copy',
                _twPlusMenuLabels: menu, _twPlusMenuBlock: place, callback: run(() => copy(block))});
        } else {
            items.push({text: text.import, enabled: true, twPlusMenuIcon: 'import', callback: () => {
                const target = vm.editingTarget;
                pick(host, '.blocks3', async file => {
                    if (file.size > MAX_BYTES) throw new Error('Script is too large');
                    const script = parseScript(await file.text());
                    if (!disposed && target === vm.editingTarget && canUse()) await importScript(vm, target, script, {position: position()});
                }, report);
            }});
            items.push({_twPlusTransfer: true, _twPlusPasteLabel: text.paste,
                text: pasteLabel(known(), locale), enabled: true, twPlusMenuIcon: 'paste', callback: run(paste)});
        }
    }});
    const onKey = (event: KeyboardEvent) => {
        if (disposed || !canUse() || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey) || event.repeat) return;
        if ((event.target as Element | null)?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
        if (ScratchBlocks.getMainWorkspace() !== workspace) return;
        const key = (event.key || '').toLowerCase();
        const block = ScratchBlocks.selected;
        if (key === 'c' && block?.workspace === workspace && !block.isInFlyout && vm.editingTarget.blocks.getBlock(block.id)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            // Begin the OS write in the user gesture, before yielding.
            copy(block).catch(report);
        } else if (key === 'v') {
            event.preventDefault();
            event.stopImmediatePropagation();
            paste().then(handled => { if (!handled && !disposed) ScratchBlocks.onKeyDown_(event); }).catch(report);
        }
    };
    document.addEventListener('keydown', onKey, true);
    return {dispose () {
        disposed = true;
        document.removeEventListener('keydown', onKey, true);
        host.removeEventListener?.('focus', look);
        clipboard?.dispose();
        detachDrag?.();
        install.contexts.delete(workspace);
        install.release();
    }};
}

export function stageTransferMenu ({vm, locale, document, deserializeBlocks, Zip, onError = () => {}}: StageTransferContext): StageMenus {
    const host = document.defaultView as unknown as BrowserHost;
    const text = labels(locale);
    const report = (error: unknown) => { onError(error); host.alert(`${text.error}: ${error instanceof Error ? error.message : String(error)}`); };
    return {
        contextItems: [{label: text.exportStage, onClick: () => {
            exportStage(vm, vm.runtime.getTargetForStage(), {Zip})
                .then(blob => download(host, blob, 'stage.stage3')).catch(report);
        }}],
        backdropItems: [{label: text.importStage, onClick: event => {
            event.stopPropagation();
            pick(host, '.stage3', async file => {
                if (file.size > 64 * 1024 * 1024) throw new Error('Stage file is too large');
                await importStage(vm, await file.arrayBuffer(), {Zip, deserializeBlocks});
            }, report);
        }}]
    };
}


// The GUI calls this after its addons have offered their menu items. Keep the host's script
// paste when an addon also offers the window-local clipboard under the plain paste label, and put a
// block menu in order. `addonMessages` are the GUI's addon strings, to know editor-devtools' items.
export function finalizeTransferMenu<T extends MenuItem> (items: T[],
    {addonMessages}: {addonMessages?: Record<string, unknown>} = {}): T[] {
    const labels = new Set(items.filter(item => item._twPlusTransfer).map(item => item._twPlusPasteLabel ?? item.text));
    return orderBlockMenu(items.filter(item => item._twPlusTransfer || !labels.has(item.text)), addonMessages);
}

export {createAssetTransferPanel, type ProjectAssetTransferPort} from './asset-transfer.js';
