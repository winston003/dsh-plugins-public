import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildRegistrations } from './manifest.js';

export * from './manifest.js';

export const name = 'egm';

/** The skills registry is the only service this plugin writes to. */
export const inject = ['skills'];

/** Plugin root: the directory that ships `skills/`, `agents/`, and `resources/`. */
export const root = fileURLToPath(new URL('..', import.meta.url));

/**
 * Read every bundled skill entry (`skills/DIR/SKILL.md`) in a stable order.
 * @param skillsDir directory holding one subdirectory per skill
 * @returns entries accepted by `buildRegistrations`
 */
export function readBundledSkills(skillsDir = join(root, 'skills')) {
  return readdirSync(skillsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .flatMap((directory) => {
      const file = join(skillsDir, directory, 'SKILL.md');
      try {
        if (!statSync(file).isFile()) return [];
      } catch {
        return [];
      }
      return [{ directory, file, raw: readFileSync(file, 'utf8') }];
    });
}

/**
 * Cordis plugin entry point.
 *
 * Registers the bundled EGM skills as runtime contributions. `resourceBase` is
 * the plugin root, so every `agents/…` and `resources/…` path inside a skill
 * body resolves against this package instead of the caller's workspace.
 *
 * @param ctx cordis context
 * @param config optional overrides: `skillsDir`, `source`, `provider`, `dryRun`
 * @returns disposers for the registrations, so unmounting the plugin unloads the skills
 */
export function apply(ctx, config = {}) {
  const entries = readBundledSkills(config.skillsDir ?? join(root, 'skills'));
  const registrations = buildRegistrations({
    root: config.root ?? root,
    entries,
    source: config.source ?? 'bundled',
    provider: config.provider ?? 'egm',
  });

  if (config.dryRun === true) return () => {};

  return registrations.map((registration) => ctx.skills.register(registration));
}
