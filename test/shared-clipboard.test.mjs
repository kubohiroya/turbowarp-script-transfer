// SPDX-License-Identifier: MPL-2.0

// TR-05〜TR-09 of the workspace-hub detailed design (13.7): the optional shared clipboard that
// TurboWarp Plus Editor passes from its workspace hub. Without it (TR-07), clipboard.test.mjs runs unchanged.
import assert from 'node:assert/strict';
import test from 'node:test';
import {attachScriptTransfer, createScriptClipboard} from '../dist/index.js';
const script = {format: 'turbowarp-script', version: 1, blocks: [], variables: [], extensionURLs: {}};
const other = {...script, extensionURLs: {pen: 'https://example.com/pen.js'}};
const CHANNEL = 'tw-plus-script-clipboard-v1';
const host = (storage, overrides = {}) => ({
    localStorage: {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value)},
    navigator: {clipboard: {async read () { throw new Error('Permission denied'); }, async write () { throw new Error('Permission denied'); }}},
    ...overrides
});
// One hub shared by every tab, as the SharedWorker is.
const hub = () => {
    let entry = null;
    const listeners = new Set();
    const calls = [];
    return {calls, connect (available = () => true) {
        const mine = new Set();
        return {
            available () { calls.push('available'); return available(); },
            latest () { calls.push('latest'); return entry; },
            async put (value) {
                calls.push('put');
                entry = structuredClone(value);
                for (const listener of listeners) if (!mine.has(listener)) listener(structuredClone(value));
            },
            subscribe (listener) { calls.push('subscribe'); listeners.add(listener); mine.add(listener); return () => listeners.delete(listener); }
        };
    }};
};
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

test('TR-05 a copy writes to the hub and to the existing localStorage and BroadcastChannel', async () => {
    const channels = new Set();
    class Channel {
        constructor () { channels.add(this); }
        postMessage (data) { for (const channel of channels) if (channel !== this) channel.onmessage?.({data}); }
        close () { channels.delete(this); }
    }
    const storage = new Map();
    const shared = hub();
    const a = createScriptClipboard(host(storage, {BroadcastChannel: Channel}), shared.connect());
    const plain = createScriptClipboard(host(new Map(), {BroadcastChannel: Channel}));
    await a.copy(script, 'hello');
    await settle();
    assert.ok(shared.calls.includes('put'));
    assert.deepEqual(JSON.parse(storage.get(CHANNEL)).script, script);
    // A tab without the hub still receives it over the BroadcastChannel.
    assert.deepEqual(plain.peek(), script);
    a.dispose(); plain.dispose();
});

test('TR-06 paste and peek take the newer of the hub copy and the existing channel', async () => {
    const shared = hub();
    const storage = new Map();
    const a = createScriptClipboard(host(new Map()), shared.connect());
    await a.copy(other, 'other');
    await settle();
    // The local channel has an older script than the hub.
    storage.set(CHANNEL, JSON.stringify({time: 1, script}));
    const b = createScriptClipboard(host(storage), shared.connect());
    assert.deepEqual(b.peek(), other);
    assert.deepEqual(await b.read(), other);
    // And a newer local one wins over the hub.
    storage.set(CHANNEL, JSON.stringify({time: Date.now() + 60_000, script}));
    assert.deepEqual(b.peek(), script);
    assert.deepEqual(await b.read(), script);
    a.dispose(); b.dispose();
});

test('TR-06 a copy in another tab arrives through the hub subscription; an unavailable hub is not read', async () => {
    const shared = hub();
    let up = true;
    const a = createScriptClipboard(host(new Map()), shared.connect());
    const b = createScriptClipboard(host(new Map()), shared.connect(() => up));
    await a.copy(script, 'hello');
    await settle();
    assert.deepEqual(b.peek(), script);
    up = false;
    const c = createScriptClipboard(host(new Map()), shared.connect(() => false));
    assert.equal(c.peek(), null);
    a.dispose(); b.dispose(); c.dispose();
});

test('TR-06 a failing hub does not break copying or pasting over the existing channel', async () => {
    const storage = new Map();
    const broken = {available () { return true; }, latest () { throw new Error('gone'); },
        put () { return Promise.reject(new Error('gone')); }, subscribe () { throw new Error('gone'); }};
    const a = createScriptClipboard(host(storage), broken);
    await a.copy(script, 'hello');
    const b = createScriptClipboard(host(storage), broken);
    assert.deepEqual(await b.read(), script);
    a.dispose(); b.dispose();
});

test('TR-08 with projectTransfer the shared clipboard is not used', async () => {
    const shared = hub();
    const listeners = new Map();
    const document = {defaultView: {alert () {}, addEventListener () {}, removeEventListener () {}},
        addEventListener (type, listener) { listeners.set(type, listener); },
        removeEventListener (type) { listeners.delete(type); }};
    const workspace = {getMetrics: () => ({viewLeft: 0, viewTop: 0}), scale: 1};
    const ScratchBlocks = {BlockSvg: {prototype: {showContextMenu_ () {}}}, WorkspaceSvg: {prototype: {showContextMenu_ () {}}},
        ContextMenu: {show () {}}, Msg: {}, getMainWorkspace: () => workspace, onKeyDown_ () {}};
    let reads = 0;
    const projectTransfer = {async read () { reads++; return null; }, async copy () {}};
    const vm = {editingTarget: {blocks: {getBlock: () => null}}};
    const attached = attachScriptTransfer({vm, workspace, ScratchBlocks, document, projectTransfer,
        sharedClipboard: shared.connect()});
    // The workspace menu names the script and Ctrl+V pastes, both through projectTransfer.
    ScratchBlocks.WorkspaceSvg.prototype.showContextMenu_.call(workspace);
    listeners.get('keydown')({key: 'v', ctrlKey: true, preventDefault () {}, stopImmediatePropagation () {}, target: null});
    await settle();
    assert.ok(reads >= 2);
    assert.deepEqual(shared.calls, []);
    attached.dispose();
});

test('TR-09 a script too large for localStorage reaches another tab through the hub', async () => {
    const shared = hub();
    const full = {getItem: () => null, setItem () { throw new DOMException('quota', 'QuotaExceededError'); }};
    const big = {...script, blocks: [{id: 'a', opcode: 'looks_say', inputs: {}, fields: {}, topLevel: true, x: 0, y: 0,
        comment: 'x'.repeat(6 * 1024 * 1024)}]};
    const a = createScriptClipboard(host(new Map(), {localStorage: full}), shared.connect());
    await a.copy(big, 'big');
    await settle();
    const b = createScriptClipboard(host(new Map(), {localStorage: full}), shared.connect());
    assert.deepEqual(await b.read(), big);
    a.dispose(); b.dispose();
});
