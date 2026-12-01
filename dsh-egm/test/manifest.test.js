import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';

import { apply, buildRegistrations, parseFrontmatter, parseSkill, readBundledSkills, root } from '../src/index.js';

const entries = readBundledSkills();
const skills = buildRegistrations({ root, entries });

test('bundles the router plus the eight stage skills', () => {
  assert.equal(skills.length, 9);
  assert.deepEqual(skills.map((skill) => skill.name), [
    'egm',
    'egm-bootstrap',
    'egm-brainstorm',
    'egm-draft',
    'egm-drift-report',
    'egm-lite',
    'egm-resolve',
    'egm-review',
    'egm-review-loop',
  ]);
});

test('every registration satisfies the runtime skill contract', () => {
  for (const skill of skills) {
    assert.match(skill.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(skill.description.length > 0, `${skill.name} needs a description`);
    assert.equal(typeof skill.content, 'string');
    assert.ok(skill.content.trim().length > 0);
    assert.equal(skill.provider, 'egm');
    assert.equal(skill.source, 'bundled');
    assert.deepEqual(skill.resourceBase, { kind: 'directory', path: root });
    assert.ok(!skill.content.startsWith('---'), `${skill.name} leaked frontmatter into the body`);
  }
});

test('stage skills stay hidden from the model catalog, the router stays visible', () => {
  const router = skills.find((skill) => skill.name === 'egm');
  assert.equal(router.invocation.modelInvocable, true);
  for (const skill of skills.filter((entry) => entry.name !== 'egm')) {
    assert.equal(skill.invocation.modelInvocable, false, `${skill.name} should not auto-invoke`);
    assert.equal(skill.invocation.userInvocable, true, `${skill.name} must stay user-invocable`);
  }
});

test('asset references inside a skill body exist next to the plugin root', () => {
  // Only plugin assets. A `docs/...` path inside a skill can name a location in
  // the target project (docs/designs/SITEMAP.md), so it is not an asset claim.
  const references = new Set();
  for (const skill of skills) {
    for (const match of skill.content.matchAll(/((?:agents|resources)\/[A-Za-z0-9_./-]+\.md)/g)) {
      references.add(match[1]);
    }
  }
  assert.ok(references.size >= 8, `expected the skills to reference bundled assets, found ${references.size}`);
  for (const reference of references) {
    assert.ok(existsSync(join(root, reference)), `missing bundled asset: ${reference}`);
  }
  assert.ok(existsSync(join(root, 'docs', 'dsh.md')), 'the host contract must ship with the plugin');
});

test('skill-local references resolve inside their own directory', () => {
  for (const entry of entries) {
    const skill = parseSkill(entry.raw, { file: entry.file });
    const directory = dirname(entry.file);
    for (const match of skill.content.matchAll(/`(references\/[A-Za-z0-9_./-]+)`/g)) {
      const target = resolve(directory, match[1]);
      const candidates = [target, `${target}.md`];
      assert.ok(candidates.some((candidate) => existsSync(candidate)), `missing ${match[1]} for ${skill.name}`);
    }
  }
});

test('frontmatter parser handles folded scalars and quotes', () => {
  const fields = parseFrontmatter('name: demo\ndescription: >-\n  one\n  two\nlicense: MIT');
  assert.equal(fields.name, 'demo');
  assert.equal(fields.description, 'one two');
  assert.equal(fields.license, 'MIT');
  assert.equal(parseFrontmatter('description: "  spaced  "').description, '  spaced  ');
});

test('invalid frontmatter is rejected with a file label', () => {
  assert.throws(() => parseSkill('no frontmatter', { file: 'x/SKILL.md' }), /x\/SKILL\.md: missing YAML frontmatter/);
  assert.throws(() => parseSkill('---\nname: Bad_Name\ndescription: d\n---\nbody\n'), /kebab-case/);
  assert.throws(() => parseSkill('---\nname: ok\n---\nbody\n'), /description is required/);
  assert.throws(
    () => parseSkill('---\nname: ok\ndescription: d\ndisable-model-invocation: maybe\n---\nbody\n'),
    /must be true or false/,
  );
});

test('apply registers every skill and returns removable disposers', () => {
  const registered = [];
  const disposed = [];
  const fakeCtx = {
    skills: {
      register(skill) {
        registered.push(skill);
        return () => disposed.push(skill.name);
      },
    },
  };
  const disposers = apply(fakeCtx);
  assert.equal(registered.length, 9);
  assert.equal(disposers.length, 9);
  assert.equal(registered[0].resourceBase.path, root);
  for (const dispose of disposers) dispose();
  assert.equal(disposed.length, 9);
});

test('dryRun touches no registry', () => {
  const fakeCtx = { skills: { register() { throw new Error('should not register'); } } };
  assert.doesNotThrow(() => apply(fakeCtx, { dryRun: true }));
});

test('the router points at the host contract that ships with the plugin', () => {
  const router = skills.find((skill) => skill.name === 'egm');
  assert.match(router.content, /docs\/dsh\.md/);
  assert.ok(existsSync(join(root, 'docs', 'dsh.md')));
  assert.match(readFileSync(join(root, 'docs', 'dsh.md'), 'utf8'), /Goldfish/);
});

test('no bundled skill still names a foreign host', () => {
  for (const skill of skills) {
    assert.doesNotMatch(skill.content, /Claude Code|Antigravity|spawn_agent|CLAUDE_PLUGIN_ROOT/, skill.name);
  }
});

test('skill bodies stay in one language', () => {
  // The upstream bodies are English; host-specific edits must not leave Chinese
  // fragments behind. docs/ and the root README are allowed to be Chinese.
  const cjk = /[\u4e00-\u9fff]/u;
  for (const skill of skills) {
    const line = skill.content.split('\n').find((candidate) => cjk.test(candidate));
    assert.equal(line, undefined, `${skill.name} has a CJK line: ${line}`);
  }
});

test('apply returns a cordis-collectable effect: an iterable of disposers', () => {
  // cordis collects an array return as one effect per entry (_execute: Symbol.iterator branch).
  // Pinning it here so a refactor to a single function does not silently change unload behavior.
  const ctx = { skills: { register: () => () => {} } };
  const effect = apply(ctx);
  assert.ok(effect !== null && typeof effect === 'object');
  assert.equal(typeof effect[Symbol.iterator], 'function');
  assert.equal([...effect].every((item) => typeof item === 'function'), true);
});
