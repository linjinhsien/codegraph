/**
 * Unit tests for src/resolution/workspace-packages.ts — monorepo workspace
 * member resolution (npm/yarn/pnpm workspaces).
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import {
  loadWorkspacePackages,
  resolveWorkspaceImport,
  type WorkspacePackages,
} from '../src/resolution/workspace-packages';

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codegraph-ws-test-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function writePackageJson(dir: string, content: object) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(content));
}

describe('loadWorkspacePackages', () => {
  it('returns null when no package.json exists', () => {
    expect(loadWorkspacePackages(tmpDir)).toBeNull();
  });

  it('returns null when package.json has no workspaces', () => {
    writePackageJson(tmpDir, { name: 'root', version: '1.0.0' });
    expect(loadWorkspacePackages(tmpDir)).toBeNull();
  });

  it('returns null when workspaces is empty', () => {
    writePackageJson(tmpDir, { name: 'root', workspaces: [] });
    expect(loadWorkspacePackages(tmpDir)).toBeNull();
  });

  it('loads npm/yarn-style workspaces array with glob', () => {
    writePackageJson(tmpDir, { name: 'root', workspaces: ['packages/*'] });
    // Create member packages
    writePackageJson(path.join(tmpDir, 'packages', 'ui'), { name: '@scope/ui' });
    writePackageJson(path.join(tmpDir, 'packages', 'core'), { name: '@scope/core' });

    const result = loadWorkspacePackages(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.byName.get('@scope/ui')).toBe('packages/ui');
    expect(result!.byName.get('@scope/core')).toBe('packages/core');
  });

  it('handles yarn workspaces object form { packages: [...] }', () => {
    writePackageJson(tmpDir, {
      name: 'root',
      workspaces: { packages: ['apps/*'] },
    });
    writePackageJson(path.join(tmpDir, 'apps', 'web'), { name: 'web-app' });

    const result = loadWorkspacePackages(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.byName.get('web-app')).toBe('apps/web');
  });

  it('handles exact directory patterns (no glob)', () => {
    writePackageJson(tmpDir, { name: 'root', workspaces: ['tools/build'] });
    writePackageJson(path.join(tmpDir, 'tools', 'build'), { name: 'build-tool' });

    const result = loadWorkspacePackages(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.byName.get('build-tool')).toBe('tools/build');
  });

  it('skips directories without a package.json', () => {
    writePackageJson(tmpDir, { name: 'root', workspaces: ['packages/*'] });
    writePackageJson(path.join(tmpDir, 'packages', 'valid'), { name: 'valid-pkg' });
    // Create a dir without package.json
    fs.mkdirSync(path.join(tmpDir, 'packages', 'no-pkg'), { recursive: true });

    const result = loadWorkspacePackages(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.byName.size).toBe(1);
    expect(result!.byName.has('valid-pkg')).toBe(true);
  });

  it('skips directories starting with dot or named node_modules', () => {
    writePackageJson(tmpDir, { name: 'root', workspaces: ['packages/*'] });
    writePackageJson(path.join(tmpDir, 'packages', 'real'), { name: 'real' });
    writePackageJson(path.join(tmpDir, 'packages', '.hidden'), { name: 'hidden' });
    writePackageJson(path.join(tmpDir, 'packages', 'node_modules'), { name: 'nm' });

    const result = loadWorkspacePackages(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.byName.size).toBe(1);
    expect(result!.byName.has('real')).toBe(true);
  });

  it('skips package.json without a name field', () => {
    writePackageJson(tmpDir, { name: 'root', workspaces: ['packages/*'] });
    writePackageJson(path.join(tmpDir, 'packages', 'noname'), { version: '1.0.0' });

    const result = loadWorkspacePackages(tmpDir);
    expect(result).toBeNull();
  });

  it('first declaration wins for duplicate names', () => {
    writePackageJson(tmpDir, { name: 'root', workspaces: ['a/*', 'b/*'] });
    writePackageJson(path.join(tmpDir, 'a', 'pkg'), { name: 'shared' });
    writePackageJson(path.join(tmpDir, 'b', 'pkg'), { name: 'shared' });

    const result = loadWorkspacePackages(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.byName.get('shared')).toBe('a/pkg');
  });

  it('loads pnpm-workspace.yaml patterns', () => {
    writePackageJson(tmpDir, { name: 'root' });
    fs.writeFileSync(
      path.join(tmpDir, 'pnpm-workspace.yaml'),
      `packages:\n  - 'packages/*'\n  - "apps/*"\n`
    );
    writePackageJson(path.join(tmpDir, 'packages', 'lib'), { name: '@my/lib' });
    writePackageJson(path.join(tmpDir, 'apps', 'web'), { name: '@my/web' });

    const result = loadWorkspacePackages(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.byName.get('@my/lib')).toBe('packages/lib');
    expect(result!.byName.get('@my/web')).toBe('apps/web');
  });

  it('handles pnpm-workspace.yaml with unquoted entries', () => {
    writePackageJson(tmpDir, { name: 'root' });
    fs.writeFileSync(
      path.join(tmpDir, 'pnpm-workspace.yaml'),
      `packages:\n  - packages/*\n`
    );
    writePackageJson(path.join(tmpDir, 'packages', 'foo'), { name: 'foo' });

    const result = loadWorkspacePackages(tmpDir);
    expect(result).not.toBeNull();
    expect(result!.byName.has('foo')).toBe(true);
  });

  it('returns null when glob pattern directory does not exist', () => {
    writePackageJson(tmpDir, { name: 'root', workspaces: ['nonexistent/*'] });
    expect(loadWorkspacePackages(tmpDir)).toBeNull();
  });
});

describe('resolveWorkspaceImport', () => {
  function makeWs(entries: [string, string][]): WorkspacePackages {
    return { byName: new Map(entries) };
  }

  it('resolves bare package name to its directory', () => {
    const ws = makeWs([['@scope/ui', 'packages/ui']]);
    expect(resolveWorkspaceImport('@scope/ui', ws)).toBe('packages/ui');
  });

  it('resolves subpath import', () => {
    const ws = makeWs([['@scope/ui', 'packages/ui']]);
    expect(resolveWorkspaceImport('@scope/ui/widgets', ws)).toBe('packages/ui/widgets');
  });

  it('returns null when no package name matches', () => {
    const ws = makeWs([['@scope/ui', 'packages/ui']]);
    expect(resolveWorkspaceImport('lodash', ws)).toBeNull();
  });

  it('picks longest matching package name', () => {
    const ws = makeWs([
      ['@scope/ui', 'packages/ui'],
      ['@scope/ui/core', 'packages/ui-core'],
    ]);
    expect(resolveWorkspaceImport('@scope/ui/core', ws)).toBe('packages/ui-core');
    expect(resolveWorkspaceImport('@scope/ui/core/deep', ws)).toBe('packages/ui-core/deep');
  });

  it('does not match partial package name without slash separator', () => {
    const ws = makeWs([['@scope/ui', 'packages/ui']]);
    // '@scope/ui-extra' should NOT match '@scope/ui' since it's not followed by /
    expect(resolveWorkspaceImport('@scope/ui-extra', ws)).toBeNull();
  });

  it('collapses duplicate slashes in result', () => {
    const ws = makeWs([['pkg', 'packages/pkg/']]);
    const result = resolveWorkspaceImport('pkg/sub', ws);
    expect(result).not.toContain('//');
  });
});
