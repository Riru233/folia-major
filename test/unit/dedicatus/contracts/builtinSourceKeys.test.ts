import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// test/unit/dedicatus/contracts/builtinSourceKeys.test.ts
// D507：内建音源的可信表（electron/modSystem/builtinSources.cjs 的 storeKeys）写的键，就是各平台自己的常量。
// 表里的键是手写的：平台改了常量而表没跟着改，这个平台的会话就不再算它自己的。

const require = createRequire(import.meta.url);
const ROOT = path.resolve(__dirname, '../../../..');
const { BUILTIN_SOURCE_TABLE } = require('../../../../electron/modSystem/builtinSources.cjs');

const constant = (file: string, name: string) => {
    const value = new RegExp(`const ${name} = '([^']+)'`).exec(readFileSync(path.join(ROOT, file), 'utf8'))?.[1];
    if (!value) throw new Error(`D507：${file} 里找不到常量 ${name}：改名了就把这里和 builtinSources.cjs 一起改`);
    return value;
};

/** 每个平台的键在哪个文件的哪个常量里。只查随包的音源：外部的和退役的行没有内置副本，也就没有常量可对。 */
const KEY_CONSTANTS: Record<string, Array<[file: string, name: string]>> = {
    kugou: [['sources/kugou/main/kugouApiBridge.cjs', 'SESSION_KEY'], ['sources/kugou/main/kugouApiBridge.cjs', 'LEGACY_SESSION_KEY']],
    qq: [['sources/qq/main/qqAuthSessionRepository.cjs', 'SESSION_KEY']],
    // 已退役的内建音源：移除提示读、清的是同样两个键。
    qishui: [['electron/qishuiRetiredNotice.cjs', 'QISHUI_SESSION_KEY'], ['electron/qishuiRetiredNotice.cjs', 'QISHUI_DEVICE_KEY']],
};

describe('D507: the built-in source table names the store keys the platforms use', () => {
    it.each(Object.entries(KEY_CONSTANTS))('%s', (modId, constants) => {
        expect(BUILTIN_SOURCE_TABLE[modId].storeKeys, `D507：builtinSources.cjs 里 ${modId} 的 storeKeys 和平台自己的常量对不上`)
            .toEqual(constants.map(([file, name]) => constant(file, name)));
    });

    it('covers every carried source in the table that has store keys, and the retired rows', () => {
        // 外部的行（受信表里标 external 的）留着旧键给接管副本核对 claims，但它们的内置副本已经不在仓库里，
        // 没有常量可对；带 storeKeys 又不在登记里的只允许是这些。
        const unlisted = Object.keys(BUILTIN_SOURCE_TABLE).filter(modId => (
            BUILTIN_SOURCE_TABLE[modId].storeKeys?.length && !Object.hasOwn(KEY_CONSTANTS, modId)
        ));
        expect(unlisted.filter(modId => !BUILTIN_SOURCE_TABLE[modId].external).sort(), 'D507：表里新加了带 storeKeys 的音源，在这里登记它的常量').toEqual([]);
        expect(Object.keys(KEY_CONSTANTS).sort()).toEqual(Object.keys(BUILTIN_SOURCE_TABLE)
            .filter(modId => BUILTIN_SOURCE_TABLE[modId].storeKeys?.length && !BUILTIN_SOURCE_TABLE[modId].external)
            .sort());
    });
});
