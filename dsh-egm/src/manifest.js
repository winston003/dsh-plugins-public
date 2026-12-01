/**
 * Turn the bundled SKILL.md files into `ctx.skills.register()` payloads.
 *
 * Kept free of DSH imports so it can be unit-tested with plain `node --test`.
 * The parsing covers exactly the frontmatter subset the bundled skills use:
 * scalars, quoted scalars, and `>`/`|` block scalars.
 */

const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

/** Parse one frontmatter block. Values are strings; the parser never coerces. */
export function parseFrontmatter(source, file = 'skill') {
  const fields = {};
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (match === null) {
      throw new Error(`${file}: cannot parse frontmatter line ${i + 1}: ${JSON.stringify(line)}`);
    }
    const key = match[1];
    const raw = match[2].trim();
    if (/^[>|][-+]?$/.test(raw)) {
      const block = [];
      while (i + 1 < lines.length) {
        const next = lines[i + 1];
        if (next.trim() === '') { block.push(''); i += 1; continue; }
        if (!/^\s/.test(next)) break;
        block.push(next.trim());
        i += 1;
      }
      const joined = raw.startsWith('|')
        ? block.join('\n')
        : block.filter((part, index) => !(part === '' && index === block.length - 1)).join(' ');
      fields[key] = raw.endsWith('-') ? joined.trim() : `${joined.trim()}\n`;
      continue;
    }
    fields[key] = unquote(raw);
  }
  return fields;
}

function unquote(value) {
  if (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return value.slice(1, -1);
    }
  }
  return value;
}

function boolean(fields, key) {
  const value = fields[key];
  if (value === undefined) return undefined;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`frontmatter field "${key}" must be true or false`);
}

/** Resolve DSH invocation controls from the upstream EGM frontmatter keys. */
export function invocationOf(fields) {
  const disableModel = boolean(fields, 'disable-model-invocation') ?? false;
  const userInvocable = boolean(fields, 'user-invocable') ?? true;
  return { modelInvocable: !disableModel, userInvocable };
}

/**
 * Parse one skill file.
 * @param raw file contents
 * @param options.file label used in error messages
 * @returns name, description, optional whenToUse, invocation, and body
 */
export function parseSkill(raw, options = {}) {
  const file = options.file ?? 'skill';
  const match = FRONTMATTER.exec(raw.replace(/^\uFEFF/, ''));
  if (match === null) throw new Error(`${file}: missing YAML frontmatter`);
  const fields = parseFrontmatter(match[1], file);
  const name = fields.name;
  if (name === undefined || !SKILL_NAME.test(name)) {
    throw new Error(`${file}: name must be kebab-case, got ${JSON.stringify(name)}`);
  }
  const description = (fields.description ?? '').replace(/\s+/g, ' ').trim();
  if (description === '') throw new Error(`${file}: description is required`);
  const whenToUse = fields.whenToUse ?? fields['when-to-use'];
  const content = match[2].trimStart();
  if (content.trim() === '') throw new Error(`${file}: body is empty`);
  return {
    name,
    description,
    ...whenToUse === undefined ? {} : { whenToUse },
    invocation: invocationOf(fields),
    content,
    metadata: { license: fields.license ?? 'Apache-2.0', upstream: 'google/elephant-goldfish-model' },
  };
}

/**
 * Build registration payloads for every bundled skill.
 * @param options.skills directory-relative entries: [{ name, raw, file }]
 * @param options.root plugin root, used as the skills' resource base
 * @returns payloads ready for `ctx.skills.register()`
 */
export function buildRegistrations({ root, entries, source = 'bundled', provider = 'egm' }) {
  return entries.map((entry) => {
    const skill = parseSkill(entry.raw, { file: entry.file });
    if (entry.directory !== undefined && entry.directory !== skill.name) {
      throw new Error(`${entry.file}: name "${skill.name}" does not match directory "${entry.directory}"`);
    }
    return {
      ...skill,
      source,
      provider,
      resourceBase: { kind: 'directory', path: root },
    };
  });
}
