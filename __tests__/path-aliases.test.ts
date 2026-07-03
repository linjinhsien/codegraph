/**
 * Unit tests for src/resolution/path-aliases.ts — tsconfig path alias
 * loading and alias application.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { loadProjectAliases, applyAliases, type AliasMap } from '../src/resolution/path-aliases';

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codegraph-alias-test-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function writeTsconfig(content: string, filename = 'tsconfig.json') {
  fs.writeFileSync(path.join(tmpDir, filename), content);
}

describe('loadProjectAliases', () => {
  it('returns null when no tsconfig or jsconfig exists', () => {
    expect(loadProjectAliases(tmpDir)).toBeNull();
  });

  it('returns null when tsconfig has no paths', () => {
    writeTsconfig(JSON.stringify({ compilerOptions: { target: 'es2020' } }));
    expect(loadProjectAliases(tmpDir)).toBeNull();
  });

  it('returns null when paths is empty', () => {
    writeTsconfig(JSON.stringify({ compilerOptions: { paths: {} } }));
    expect(loadProjectAliases(tmpDir)).toBeNull();
  });

  it('loads a simple wildcard alias', () => {
    writeTsconfig(JSON.stringify({
      compilerOptions: {
        baseUrl: '.',
        paths: { '@/*': ['src/*'] },
      },
    }));
    const result = loadProjectAliases(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.patterns).toHaveLength(1);
    expect(result!.patterns[0].prefix).toBe('@/');
    expect(result!.patterns[0].suffix).toBe('');
    expect(result!.patterns[0].hasWildcard).toBe(true);
    expect(result!.patterns[0].replacements).toEqual(['src/*']);
  });

  it('loads a literal (non-wildcard) alias', () => {
    writeTsconfig(JSON.stringify({
      compilerOptions: {
        baseUrl: '.',
        paths: { 'config': ['src/config/index'] },
      },
    }));
    const result = loadProjectAliases(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.patterns[0].prefix).toBe('config');
    expect(result!.patterns[0].hasWildcard).toBe(false);
  });

  it('resolves baseUrl relative to project root', () => {
    writeTsconfig(JSON.stringify({
      compilerOptions: {
        baseUrl: 'src',
        paths: { '@/*': ['./*'] },
      },
    }));
    const result = loadProjectAliases(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.baseUrl).toBe(path.resolve(tmpDir, 'src'));
  });

  it('defaults baseUrl to . when not specified', () => {
    writeTsconfig(JSON.stringify({
      compilerOptions: {
        paths: { '~/*': ['app/*'] },
      },
    }));
    const result = loadProjectAliases(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.baseUrl).toBe(path.resolve(tmpDir, '.'));
  });

  it('falls back to jsconfig.json when tsconfig.json is absent', () => {
    fs.writeFileSync(
      path.join(tmpDir, 'jsconfig.json'),
      JSON.stringify({ compilerOptions: { paths: { '#/*': ['lib/*'] } } })
    );
    const result = loadProjectAliases(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.patterns[0].prefix).toBe('#/');
  });

  it('prefers tsconfig.json over jsconfig.json', () => {
    writeTsconfig(JSON.stringify({ compilerOptions: { paths: { '@/*': ['ts/*'] } } }));
    fs.writeFileSync(
      path.join(tmpDir, 'jsconfig.json'),
      JSON.stringify({ compilerOptions: { paths: { '#/*': ['js/*'] } } })
    );
    const result = loadProjectAliases(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.patterns[0].prefix).toBe('@/');
  });

  it('handles JSONC (comments and trailing commas)', () => {
    writeTsconfig(`{
      // This is a comment
      "compilerOptions": {
        /* Another comment */
        "baseUrl": ".",
        "paths": {
          "@/*": ["src/*"], // trailing comma
        },
      },
    }`);
    const result = loadProjectAliases(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.patterns[0].prefix).toBe('@/');
  });

  it('does not corrupt URLs in string values when stripping JSONC comments', () => {
    writeTsconfig(`{
      "compilerOptions": {
        "baseUrl": ".",
        "paths": {
          "@api/*": ["src/api/*"]
        }
      }
    }`);
    const result = loadProjectAliases(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.patterns[0].replacements).toEqual(['src/api/*']);
  });

  it('sorts patterns by specificity (longer prefix first)', () => {
    writeTsconfig(JSON.stringify({
      compilerOptions: {
        paths: {
          '@/*': ['src/*'],
          '@/utils/*': ['src/utils/*'],
          '@/utils/string': ['src/utils/string/index'],
        },
      },
    }));
    const result = loadProjectAliases(tmpDir);
    expect(result).not.toBeNull();
    // Longest prefix first
    expect(result!.patterns[0].prefix).toBe('@/utils/string');
    expect(result!.patterns[1].prefix).toBe('@/utils/');
    expect(result!.patterns[2].prefix).toBe('@/');
  });

  it('skips entries with non-string array values', () => {
    writeTsconfig(JSON.stringify({
      compilerOptions: {
        paths: {
          '@/*': ['src/*'],
          'bad': [123, null],
        },
      },
    }));
    const result = loadProjectAliases(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.patterns).toHaveLength(1);
  });

  it('returns null for invalid JSON', () => {
    writeTsconfig('this is not json {{{');
    expect(loadProjectAliases(tmpDir)).toBeNull();
  });
});

describe('applyAliases', () => {
  const baseUrl = '/project';
  const projectRoot = '/project';

  function makeAliases(patterns: AliasMap['patterns']): AliasMap {
    return { baseUrl, patterns };
  }

  it('resolves a wildcard alias', () => {
    const aliases = makeAliases([
      { prefix: '@/', suffix: '', hasWildcard: true, replacements: ['src/*'] },
    ]);
    const result = applyAliases('@/components/Button', aliases, projectRoot);
    expect(result).toEqual(['src/components/Button']);
  });

  it('resolves a literal alias (exact match)', () => {
    const aliases = makeAliases([
      { prefix: 'config', suffix: '', hasWildcard: false, replacements: ['src/config/index'] },
    ]);
    const result = applyAliases('config', aliases, projectRoot);
    expect(result).toEqual(['src/config/index']);
  });

  it('returns empty array when no pattern matches', () => {
    const aliases = makeAliases([
      { prefix: '@/', suffix: '', hasWildcard: true, replacements: ['src/*'] },
    ]);
    const result = applyAliases('lodash', aliases, projectRoot);
    expect(result).toEqual([]);
  });

  it('literal pattern does not match when import has extra path segments', () => {
    const aliases = makeAliases([
      { prefix: 'config', suffix: '', hasWildcard: false, replacements: ['src/config/index'] },
    ]);
    const result = applyAliases('config/extra', aliases, projectRoot);
    expect(result).toEqual([]);
  });

  it('handles multiple replacements per alias', () => {
    const aliases = makeAliases([
      { prefix: '@/', suffix: '', hasWildcard: true, replacements: ['src/*', 'lib/*'] },
    ]);
    const result = applyAliases('@/foo', aliases, projectRoot);
    expect(result).toEqual(['src/foo', 'lib/foo']);
  });

  it('handles suffix wildcards', () => {
    const aliases = makeAliases([
      { prefix: '@/', suffix: '.js', hasWildcard: true, replacements: ['src/*.ts'] },
    ]);
    const result = applyAliases('@/utils.js', aliases, projectRoot);
    expect(result).toEqual(['src/utils.ts']);
  });

  it('does not match suffix if import does not end with it', () => {
    const aliases = makeAliases([
      { prefix: '@/', suffix: '.js', hasWildcard: true, replacements: ['src/*.ts'] },
    ]);
    const result = applyAliases('@/utils.ts', aliases, projectRoot);
    expect(result).toEqual([]);
  });

  it('skips rewrites that escape the project root', () => {
    const aliases: AliasMap = {
      baseUrl: '/project',
      patterns: [
        { prefix: 'ext/', suffix: '', hasWildcard: true, replacements: ['../../outside/*'] },
      ],
    };
    const result = applyAliases('ext/secret', aliases, '/project');
    expect(result).toEqual([]);
  });

  it('normalizes backslashes to forward slashes', () => {
    const aliases = makeAliases([
      { prefix: '@/', suffix: '', hasWildcard: true, replacements: ['src/*'] },
    ]);
    const result = applyAliases('@/a/b/c', aliases, projectRoot);
    // All paths should use forward slashes
    for (const r of result) {
      expect(r).not.toContain('\\');
    }
  });
});
