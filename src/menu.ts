// SPDX-License-Identifier: MPL-2.0

import type {MenuItem} from './types.js';

/** The labels a block menu shows, each naming what the item acts on. */
export function blockMenuLabels (locale = 'en') {
    return String(locale).startsWith('ja') ? {
        cutBlock: 'このブロックを切り取り', copyBlock: 'このブロックをコピー', duplicateBlock: 'このブロックを複製',
        switchBlock: 'このブロックを切り替え', addComment: 'このブロックにコメントを追加',
        removeComment: 'このブロックのコメントを削除', help: 'このブロックのヘルプ', deleteBlock: 'このブロックを削除',
        svgBlock: 'このブロックをSVG画像で保存', pngBlock: 'このブロックをPNG画像で保存',
        copyBelow: 'ここから下のブロックをコピー', duplicateBelow: 'ここから下のブロックを複製',
        svgBelow: 'ここから下のブロックをSVG画像で保存', pngBelow: 'ここから下のブロックをPNG画像で保存',
        copyScript: 'このスクリプトをコピー', duplicateScript: 'このスクリプトを複製',
        saveScript: 'このスクリプトをファイルに保存…',
        svgScript: 'このスクリプトをSVG画像で保存', pngScript: 'このスクリプトをPNG画像で保存',
        space: 'このスクリプトの下を空けて整列',
        showDefinition: '関数の定義を表示', editFunction: 'この関数を編集',
        toReporter: 'この関数を値ブロックにする', toStatement: 'この関数を命令ブロックにする',
        switchVariable: 'この変数を切り替え', switchList: 'このリストを切り替え',
        swapVariable: 'この変数をスプライト内で一括置き換え…', swapList: 'このリストをスプライト内で一括置き換え…'
    } : {
        cutBlock: 'Cut This Block', copyBlock: 'Copy This Block', duplicateBlock: 'Duplicate This Block',
        switchBlock: 'Switch This Block', addComment: 'Add Comment to This Block',
        removeComment: 'Remove Comment from This Block', help: 'Help for This Block', deleteBlock: 'Delete This Block',
        svgBlock: 'Save This Block as SVG', pngBlock: 'Save This Block as PNG',
        copyBelow: 'Copy Blocks From Here Down', duplicateBelow: 'Duplicate Blocks From Here Down',
        svgBelow: 'Save Blocks From Here Down as SVG', pngBelow: 'Save Blocks From Here Down as PNG',
        copyScript: 'Copy This Script', duplicateScript: 'Duplicate This Script',
        saveScript: 'Save This Script to File…',
        svgScript: 'Save This Script as SVG', pngScript: 'Save This Script as PNG',
        space: 'Tidy Up, Leaving Room Below This Script',
        showDefinition: 'Show Function Definition', editFunction: 'Edit This Function',
        toReporter: 'Change This Function to a Reporter', toStatement: 'Change This Function to a Stack Block',
        switchVariable: 'Switch This Variable', switchList: 'Switch This List',
        swapVariable: 'Replace This Variable Throughout the Sprite…', swapList: 'Replace This List Throughout the Sprite…'
    };
}
export type MenuLocaleLabels = ReturnType<typeof blockMenuLabels>;

/** Where the block the menu was opened on sits, to tell when two scopes hold the same blocks. */
export interface MenuBlockPlace {
    /** Nothing above or around it: “from here down” is the whole script. */
    top: boolean;
    /** Nothing below it: “from here down” is this block alone. */
    last: boolean;
    type?: string;
}

/**
 * What each item acts on, in the order the menu shows them. Packages that add items to a block
 * menu name them with one of these roles in `_twPlusMenuRole`. Choices of another block or
 * variable take `switchBlockChoice` or `switchVariableChoice` and are gathered into a submenu.
 */
const groups: string[][] = [
    ['cutBlock', 'copyBlock', 'duplicateBlock', 'switchBlock', 'comment', 'breakpoint', 'svgBlock', 'pngBlock', 'help'],
    ['copyBelow', 'duplicateBelow', 'svgBelow', 'pngBelow'],
    ['copyScript', 'duplicateScript', 'saveScript', 'svgScript', 'pngScript', 'space', 'fold', 'lock', 'scriptEditor', 'scriptRelations'],
    ['deleteSelection'],
    ['showDefinition', 'editFunction', 'functionShape'],
    ['switchVariable', 'swapVariable']
];
const order = groups.flat();

const coreMessages: [string, string][] = [
    ['EDIT_PROCEDURE', 'editFunction'], ['ADD_COMMENT', 'addComment'], ['REMOVE_COMMENT', 'removeComment'],
    ['DUPLICATE', 'duplicateBelow'], ['DELETE_BLOCK', 'delete'], ['DELETE_X_BLOCKS', 'delete'],
    ['SHOW_PROCEDURE_DEFINITION', 'showDefinition'], ['PROCEDURES_TO_REPORTER', 'toReporter'],
    ['PROCEDURES_TO_STATEMENT', 'toStatement'], ['HELP', 'help']
];
const addonRoles: [string, string][] = [
    ['editor-devtools/make-space', 'space'], ['editor-devtools/copy-all', 'copyBelow'],
    ['editor-devtools/copy-block', 'copyBlock'], ['editor-devtools/cut-block', 'cutBlock'],
    ['blocks2image/export_selected_to_SVG', 'svgBelow'], ['blocks2image/export_selected_to_PNG', 'pngBelow']
];
/** Where in the order a role with more than one label goes. */
const slots: Record<string, string> = {addComment: 'comment', removeComment: 'comment',
    toReporter: 'functionShape', toStatement: 'functionShape', showFunction: 'showDefinition'};

const icons: Record<string, string> = {
    cutBlock: 'cut', copyBlock: 'copy', copyBelow: 'copy', copyScript: 'copy',
    duplicateBlock: 'duplicate', duplicateBelow: 'duplicate', duplicateScript: 'duplicate',
    switchBlock: 'switch', switchVariable: 'switch', swapVariable: 'switch', toReporter: 'switch', toStatement: 'switch',
    addComment: 'addComment', removeComment: 'removeComment', help: 'help', delete: 'delete',
    svgBlock: 'export', pngBlock: 'export', svgBelow: 'export', pngBelow: 'export', svgScript: 'export', pngScript: 'export',
    saveScript: 'export', space: 'space', showDefinition: 'locate', showFunction: 'locate', editFunction: 'edit'
};

const matches = (text: string, message: unknown, placeholder = '%1') => {
    if (typeof message !== 'string') return false;
    if (text === message) return true;
    const [prefix, suffix] = message.split(placeholder);
    return suffix !== undefined && text.length > prefix.length + suffix.length &&
        text.startsWith(prefix) && text.endsWith(suffix);
};

/** Name Blockly's own block items while their labels are still Blockly's. */
export function markCoreMenuItems (items: MenuItem[], messages: Record<string, unknown> = {}): void {
    for (const item of items) {
        if (item._twPlusMenuRole || typeof item.text !== 'string') continue;
        const role = coreMessages.find(([id]) => matches(item.text, messages[id]))?.[1];
        if (role) item._twPlusMenuRole = role;
    }
}

function roleOf (item: MenuItem, addonMessages: Record<string, unknown>, place: MenuBlockPlace): string | undefined {
    if (typeof item._twPlusMenuRole === 'string') return item._twPlusMenuRole;
    if (typeof item.text !== 'string') return undefined;
    const role = addonRoles.find(([id]) => matches(item.text, addonMessages[id]))?.[1];
    if (role) return role;
    if (matches(item.text, addonMessages['editor-devtools/swap'], '{var}')) return 'swapVariable';
    if (Object.keys(addonMessages).some(id => id.startsWith('block-switching/') && addonMessages[id] === item.text)) {
        return 'switchBlockChoice';
    }
    // block-switching offers the other arguments of a function by their own names.
    return /^argument_reporter_/.test(place.type ?? '') ? 'switchBlockChoice' : undefined;
}

/** The role an item takes when “from here down” holds the same blocks as this block or this script. */
function placeRole (role: string, place: MenuBlockPlace): string | undefined {
    if (!/Below$/.test(role) || (!place.top && !place.last)) return role;
    // Copying from here down is then the block copy or the script copy the menu already has.
    if (role === 'copyBelow') return undefined;
    return role.replace(/Below$/, place.top ? 'Script' : 'Block');
}

/**
 * Put a block menu in groups by what each item acts on: this block, the blocks from here down,
 * this script, the selected scripts, the function, the variable, then items this package does
 * not know. A divider separates the groups and nothing else. Each item is named for what it acts
 * on, and the choices of another block or variable become one item with `twPlusSubmenu`, which
 * the host draws as a submenu. Deleting this block is left out while cutting it, which removes
 * the same blocks, is offered. A menu without this package's block items (a workspace or palette
 * menu) is left as it is.
 */
export function orderBlockMenu<T extends MenuItem> (items: T[], addonMessages: Record<string, unknown> = {}): T[] {
    const owner = items.find(item => item._twPlusMenuLabels);
    if (!owner) return items;
    const labels = owner._twPlusMenuLabels as MenuLocaleLabels;
    const place = (owner._twPlusMenuBlock ?? {top: false, last: false}) as MenuBlockPlace;
    const lists = addonMessages['editor-devtools/lists'];
    const placed: {item: T; slot: string}[] = [];
    const choices = {switchBlockChoice: [] as T[], switchVariableChoice: [] as T[]};
    const others: T[] = [];
    let deletion: T | undefined;
    for (const item of items) {
        const found = roleOf(item, addonMessages, place);
        if (found === 'switchBlockChoice' || found === 'switchVariableChoice') choices[found].push(item);
        else if (found === 'delete') deletion = item;
        else if (!found) others.push(item);
        else {
            const role = placeRole(found, place);
            if (!role) continue;
            const slot = slots[role] ?? role;
            // The host's own way to a definition takes the place of Blockly's, under one label.
            const shown = placed.findIndex(entry => entry.slot === 'showDefinition');
            if (slot === 'showDefinition' && shown >= 0) {
                if (role !== 'showFunction') continue;
                placed.splice(shown, 1);
            }
            const label = role === 'swapVariable' ?
                (typeof lists === 'string' && lists && item.text.includes(lists) ? labels.swapList : labels.swapVariable) :
                labels[(role === 'showFunction' ? 'showDefinition' : role) as keyof MenuLocaleLabels];
            if (label) item.text = label;
            item.twPlusMenuIcon ??= icons[role];
            placed.push({item, slot});
        }
    }
    const submenu = (entries: T[], text: string, slot: string) => {
        if (!entries.length) return;
        for (const entry of entries) entry.separator = false;
        placed.push({slot, item: {text, enabled: true, callback () {}, twPlusMenuIcon: 'switch', twPlusSubmenu: entries} as MenuItem as T});
    };
    submenu(choices.switchBlockChoice, labels.switchBlock, 'switchBlock');
    const variables = choices.switchVariableChoice;
    submenu(variables, variables.some(entry => entry._twPlusMenuKind === 'list') ? labels.switchList : labels.switchVariable,
        'switchVariable');
    placed.sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
    const sections = [...placed.map(({item, slot}) => ({item, section: groups.findIndex(group => group.includes(slot))})),
        ...others.map(item => ({item, section: groups.length}))];
    if (deletion && !placed.some(entry => entry.slot === 'cutBlock')) {
        deletion.text = labels.deleteBlock;
        deletion.twPlusMenuIcon ??= icons.delete;
        sections.push({item: deletion, section: groups.length + 1});
    }
    return sections.map(({item, section}, index) => {
        item.separator = index > 0 && section !== sections[index - 1].section;
        return item;
    });
}
