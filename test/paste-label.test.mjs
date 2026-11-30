// SPDX-License-Identifier: MPL-2.0

import assert from 'node:assert/strict';
import test from 'node:test';
import {createScriptClipboard, finalizeTransferMenu, pasteLabel, summarizeScript} from '../dist/index.js';

const block = (id, extra = {}) => ({id, opcode: 'motion_movesteps', inputs: {}, fields: {}, next: null, parent: null, ...extra});
const script = blocks => ({format: 'turbowarp-script', version: 1, blocks, variables: [], extensionURLs: {}});

// One stack of three blocks with a shadow number input, and a function definition it calls.
const twoScripts = script([
    block('a', {topLevel: true, next: 'b', inputs: {STEPS: {name: 'STEPS', block: 's', shadow: 's'}}}),
    block('s', {opcode: 'math_number', parent: 'a', shadow: true}),
    block('b', {parent: 'a', next: 'c'}),
    block('c', {parent: 'b', opcode: 'procedures_call', mutation: {children: [], proccode: 'jump'}}),
    block('d', {topLevel: true, opcode: 'procedures_definition'})
]);

test('a transfer counts its top-level scripts and every block that is not a shadow', () => {
    assert.deepEqual(summarizeScript(twoScripts), {scripts: 2, blocks: 4});
    assert.deepEqual(summarizeScript(script([])), {scripts: 0, blocks: 0});
});

test('the paste label names what the clipboard holds, and stays plain without a script', () => {
    assert.equal(pasteLabel(twoScripts, 'ja'), '貼り付け：2つのスクリプト（計4個のブロック）');
    assert.equal(pasteLabel(script([block('a', {topLevel: true})]), 'ja'), '貼り付け：1つのスクリプト（1個のブロック）');
    assert.equal(pasteLabel(twoScripts, 'en'), 'Paste: 2 scripts (4 blocks in all)');
    assert.equal(pasteLabel(script([block('a', {topLevel: true})]), 'en'), 'Paste: 1 script (1 block)');
    assert.equal(pasteLabel(null, 'ja'), '貼り付け');
    assert.equal(pasteLabel(script([]), 'en'), 'Paste');
});

test('the same-origin clipboard can be read at once for a menu', async () => {
    const storage = new Map();
    const host = {localStorage: {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value)},
        navigator: {clipboard: {async write () { throw new Error('denied'); }}}};
    const clipboard = createScriptClipboard(host);
    assert.equal(clipboard.peek(), null);
    await clipboard.copy(twoScripts, 'move');
    assert.deepEqual(clipboard.peek(), twoScripts);
    clipboard.dispose();
});

test('an addon paste under the plain label gives way to the host paste that names its contents', () => {
    const host = {_twPlusTransfer: true, _twPlusPasteLabel: '貼り付け', text: '貼り付け：1つのスクリプト（3個のブロック）',
        enabled: true, callback () {}};
    const addon = {text: '貼り付け', enabled: true, callback () {}};
    assert.deepEqual(finalizeTransferMenu([addon, host]), [host]);
});
