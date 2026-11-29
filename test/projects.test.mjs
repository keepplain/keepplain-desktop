// The projects' names in the lists of Sessions, Tasks and Search (src/renderer/projects.js): the full check (finding 10)
// found "project (5)", "project (4)", "repo (1)" five times: different folders, one name, nothing to tell them apart.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distinctNames } from '../src/renderer/projects.js';

const p = (key, name, root) => ({ key, name, root, here: true });

test('projects of one name are told apart by as much of their folders as it takes; a name of its own stays as it is', () => {
    const names = distinctNames([
        p('a', 'project', 'F:\\Temp\\claude\\16b2c9ae75fd7f37\\a6716e29-c615-45cf-bf9a-48f162ebe2e4\\scratchpad\\offer\\project'),
        p('b', 'project', 'F:\\Temp\\claude\\16b2c9ae75fd7f37\\e9592372-7ec3-4e99-9669-1818c0913f2d\\scratchpad\\live\\project'),
        p('c', 'project', 'F:\\Temp\\claude\\9ea6d8af29b651d8\\0620d316-6cdc-4260-a805-80983085641f\\scratchpad\\live\\project'),
        p('d', 'parser', 'E:\\PycharmProjects\\parser'),
        p('e', 'parser', 'F:\\PycharmProjects\\parser'),
        p('f', 'repo', 'E:\\C-moved\\Temp\\kp-live-claude-code-09kNmu\\repo'),
        p('g', 'repo', 'E:\\C-moved\\Temp\\kp-live-claude-code-KDkm1t\\repo'),
        p('h', 'keepplain-desktop', 'F:\\dev\\keepplain-desktop'),
        p('i', 'coders.talk', '/home/me/coders.talk'),
        p('j', 'coders.talk', '/home/me/coders.talk'),
        p('k', null, null),
    ]);
    assert.equal(names.get('a'), 'project · …\\offer');
    // Both are in a folder "live": the session's folder above it tells them apart, its long id cut short.
    assert.equal(names.get('b'), 'project · …\\e9592372…\\scratchpad\\live');
    assert.equal(names.get('c'), 'project · …\\0620d316…\\scratchpad\\live');
    assert.equal(names.get('d'), 'parser · E:\\PycharmProjects');
    assert.equal(names.get('e'), 'parser · F:\\PycharmProjects');
    // Long folder names that start alike stay whole: cut short, they would read the same.
    assert.equal(names.get('f'), 'repo · …\\kp-live-claude-code-09kNmu');
    assert.equal(names.get('g'), 'repo · …\\kp-live-claude-code-KDkm1t');
    assert.equal(names.get('h'), 'keepplain-desktop');
    // One folder, two projects (a repository that got an origin): the start of their keys.
    assert.equal(names.get('i'), 'coders.talk · …/me, key i');
    assert.notEqual(names.get('i'), names.get('j'));
    assert.equal(names.get('k'), 'A project without a name');
    // Every label differs.
    assert.equal(new Set(names.values()).size, names.size);
});
