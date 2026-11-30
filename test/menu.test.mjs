// SPDX-License-Identifier: MPL-2.0

import test from 'node:test';
import assert from 'node:assert/strict';
import {blockMenuLabels, markCoreMenuItems} from '../dist/menu.js';
import {finalizeTransferMenu} from '../dist/index.js';

const blockly = {ADD_COMMENT: 'コメントを追加', DELETE_BLOCK: 'ブロックを削除', DELETE_X_BLOCKS: '%1 個のブロックを削除',
    EDIT_PROCEDURE: '編集', DUPLICATE: '複製', SHOW_PROCEDURE_DEFINITION: '定義へ移動', HELP: 'ヘルプ'};
const addonMessages = {'editor-devtools/make-space': 'スペースを確保', 'editor-devtools/copy-all': 'すべてコピー',
    'editor-devtools/copy-block': 'ブロックをコピー', 'editor-devtools/cut-block': 'ブロックを切り取り',
    'editor-devtools/swap': 'スプライト内の{var}を一括切り替え', 'editor-devtools/lists': 'リスト',
    'block-switching/operator_subtract': '−', 'block-switching/operator_multiply': '×',
    'blocks2image/export_selected_to_SVG': 'ブロックをSVGとして出力'};
const item = (text, extra = {}) => ({text, enabled: true, callback () {}, ...extra});
const middle = {top: false, last: false};
// The order a block menu reaches the GUI in: Blockly, this package, other packages, then editor-devtools.
const blockMenu = (core, place = middle, extra = []) => {
    const items = core.map(text => item(text));
    markCoreMenuItems(items, blockly);
    return [...items,
        item('このスクリプトをファイルに保存…', {_twPlusMenuRole: 'saveScript'}),
        item('このスクリプトをコピー', {_twPlusMenuRole: 'copyScript', _twPlusMenuLabels: blockMenuLabels('ja'),
            _twPlusMenuBlock: place}),
        ...extra,
        item('スペースを確保', {separator: true}), item('すべてコピー'), item('ブロックをコピー'), item('ブロックを切り取り')];
};
const shown = items => items.map(({text, separator}) => separator ? `--- ${text}` : text);

test('a block in the middle of a script groups this block, from here down, and this script', () => {
    const items = finalizeTransferMenu(blockMenu(['複製', 'コメントを追加', '3 個のブロックを削除']), {addonMessages});
    assert.deepEqual(shown(items), [
        'このブロックを切り取り', 'このブロックをコピー', 'このブロックにコメントを追加',
        '--- ここから下のブロックをコピー', 'ここから下のブロックを複製',
        '--- このスクリプトをコピー', 'このスクリプトをファイルに保存…', 'このスクリプトの下を空けて整列'
    ]);
    assert.deepEqual(items.map(entry => entry.twPlusMenuIcon),
        ['cut', 'copy', 'addComment', 'copy', 'duplicate', 'copy', 'export', 'space']);
});

test('cutting this block replaces deleting it, which stays only without the cut', () => {
    const menu = blockMenu(['ブロックを削除']).filter(entry => entry.text !== 'ブロックを切り取り');
    assert.equal(shown(finalizeTransferMenu(menu, {addonMessages})).at(-1), '--- このブロックを削除');
});

test('from the top of a script, from here down is the script', () => {
    const items = finalizeTransferMenu(blockMenu(['複製', 'ブロックを削除'], {top: true, last: false}), {addonMessages});
    assert.deepEqual(shown(items), [
        'このブロックを切り取り', 'このブロックをコピー',
        '--- このスクリプトをコピー', 'このスクリプトを複製', 'このスクリプトをファイルに保存…', 'このスクリプトの下を空けて整列'
    ]);
});

test('at the end of a script, from here down is this block', () => {
    const extra = [item('ブロックをSVGとして出力', {separator: true})];
    const items = finalizeTransferMenu(blockMenu(['複製'], {top: false, last: true}, extra), {addonMessages});
    assert.deepEqual(shown(items).slice(0, 4),
        ['このブロックを切り取り', 'このブロックをコピー', 'このブロックを複製', 'このブロックをSVG画像で保存']);
    assert.ok(!shown(items).some(text => text.includes('ここから下')));
});

test('other blocks to switch to become one submenu of this block', () => {
    const extra = [item('−', {separator: true}), item('×')];
    const items = finalizeTransferMenu(blockMenu(['コメントを追加'], middle, extra), {addonMessages});
    const switching = items.find(entry => entry.twPlusSubmenu);
    assert.equal(switching.text, 'このブロックを切り替え');
    assert.deepEqual(shown(switching.twPlusSubmenu), ['−', '×']);
    assert.deepEqual(shown(items).slice(0, 4),
        ['このブロックを切り取り', 'このブロックをコピー', 'このブロックを切り替え', 'このブロックにコメントを追加']);
});

test('the arguments of a function to switch to become a submenu by their names', () => {
    const extra = [item('x', {separator: true}), item('y')];
    const items = finalizeTransferMenu(blockMenu([], {top: false, last: true, type: 'argument_reporter_string_number'}, extra),
        {addonMessages});
    assert.deepEqual(shown(items.find(entry => entry.twPlusSubmenu).twPlusSubmenu), ['x', 'y']);
});

test('function items gather after the scripts, and the host definition replaces Blockly’s under one label', () => {
    const extra = [item('この関数を表示', {_twPlusMenuRole: 'showFunction'})];
    const items = finalizeTransferMenu(blockMenu(['定義へ移動', '編集', 'ヘルプ'], middle, extra), {addonMessages});
    assert.deepEqual(shown(items).slice(-2), ['--- 関数の定義を表示', 'この関数を編集']);
    assert.equal(items.filter(entry => entry.text === '関数の定義を表示').length, 1);
    assert.equal(items.find(entry => entry.text === '関数の定義を表示'), extra[0]);
    assert.ok(shown(items).includes('このブロックのヘルプ'));
});

test('items of other packages join the group their role names', () => {
    const extra = [
        item('選択した2個のスクリプトを削除', {_twPlusMenuRole: 'deleteSelection'}),
        item('このブロックにブレークポイントを設定', {_twPlusMenuRole: 'breakpoint'}),
        item('このスクリプトを折りたたむ', {_twPlusMenuRole: 'fold'}),
        item('このスクリプトを個別の画面で編集する', {_twPlusMenuRole: 'scriptEditor'})
    ];
    assert.deepEqual(shown(finalizeTransferMenu(blockMenu([], middle, extra), {addonMessages})), [
        'このブロックを切り取り', 'このブロックをコピー', 'このブロックにブレークポイントを設定',
        '--- ここから下のブロックをコピー',
        '--- このスクリプトをコピー', 'このスクリプトをファイルに保存…', 'このスクリプトの下を空けて整列',
        'このスクリプトを折りたたむ', 'このスクリプトを個別の画面で編集する',
        '--- 選択した2個のスクリプトを削除'
    ]);
});

test('locking changes to this script follows folding it', () => {
    const extra = [
        item('このスクリプトを個別の画面で編集する', {_twPlusMenuRole: 'scriptEditor'}),
        item('このスクリプトの変更をロックする', {_twPlusMenuRole: 'lock'}),
        item('このスクリプトを折りたたむ', {_twPlusMenuRole: 'fold'})
    ];
    const texts = shown(finalizeTransferMenu(blockMenu([], middle, extra), {addonMessages}));
    const fold = texts.indexOf('このスクリプトを折りたたむ');
    assert.notEqual(fold, -1);
    assert.deepEqual(texts.slice(fold, fold + 3),
        ['このスクリプトを折りたたむ', 'このスクリプトの変更をロックする', 'このスクリプトを個別の画面で編集する']);
});

test('variables to switch to and the sprite-wide replacement form the variable group', () => {
    const extra = [item('スプライト内のリストを一括切り替え', {separator: true}),
        item('スコア', {_twPlusMenuRole: 'switchVariableChoice', _twPlusMenuKind: 'list'}),
        item('残り時間', {_twPlusMenuRole: 'switchVariableChoice', _twPlusMenuKind: 'list'})];
    const items = finalizeTransferMenu(blockMenu([], {top: true, last: true}, extra), {addonMessages});
    assert.deepEqual(shown(items).slice(-2), ['--- このリストを切り替え', 'このリストをスプライト内で一括置き換え…']);
    assert.deepEqual(shown(items.at(-2).twPlusSubmenu), ['スコア', '残り時間']);
});

test('items no package names keep their order after the known groups', () => {
    const extra = [item('PNG として保存', {separator: true}), item('別の項目', {separator: true})];
    assert.deepEqual(shown(finalizeTransferMenu(blockMenu([], middle, extra), {addonMessages})).slice(-2),
        ['--- PNG として保存', '別の項目']);
});

test('without the GUI addon strings, editor-devtools items keep their labels after the known groups', () => {
    const items = finalizeTransferMenu(blockMenu(['ブロックを削除']));
    assert.deepEqual(shown(items).slice(-5),
        ['--- スペースを確保', 'すべてコピー', 'ブロックをコピー', 'ブロックを切り取り', '--- このブロックを削除']);
});

test('English labels name what each item acts on', () => {
    const labels = blockMenuLabels('en');
    assert.equal(labels.copyBelow, 'Copy Blocks From Here Down');
    assert.equal(labels.showDefinition, 'Show Function Definition');
});

test('a workspace menu keeps its order and the host paste replaces the addon one of the same name', () => {
    const items = [item('整理する'), item('貼り付け'), item('ファイルから読み込み…'), item('貼り付け', {_twPlusTransfer: true})];
    assert.deepEqual(shown(finalizeTransferMenu(items, {addonMessages})), ['整理する', 'ファイルから読み込み…', '貼り付け']);
});
