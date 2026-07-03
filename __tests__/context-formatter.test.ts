/**
 * Unit tests for src/context/formatter.ts — markdown/JSON/tree formatting
 * and helper utilities.
 */

import { describe, it, expect } from 'vitest';
import {
  formatContextAsMarkdown,
  formatContextAsJson,
  formatSubgraphTree,
  formatBytes,
} from '../src/context/formatter';
import type { Node, Edge, TaskContext, Subgraph } from '../src/types';

function makeNode(overrides: Partial<Node> & { id: string; name: string }): Node {
  return {
    kind: 'function',
    qualifiedName: overrides.name,
    filePath: 'src/index.ts',
    language: 'typescript',
    startLine: 1,
    endLine: 10,
    isExported: false,
    isAsync: false,
    isStatic: false,
    ...overrides,
  };
}

function makeEdge(overrides: Partial<Edge> & { source: string; target: string }): Edge {
  return {
    kind: 'calls',
    ...overrides,
  };
}

describe('formatContextAsMarkdown', () => {
  it('includes query header', () => {
    const ctx: TaskContext = {
      query: 'how does auth work',
      summary: '',
      entryPoints: [],
      subgraph: { nodes: new Map(), edges: [], roots: [] },
      codeBlocks: [],
      relatedFiles: [],
      stats: { nodesSearched: 0, edgesTraversed: 0, maxDepthReached: 0, duration: 0 },
    };
    const md = formatContextAsMarkdown(ctx);
    expect(md).toContain('## Code Context');
    expect(md).toContain('**Query:** how does auth work');
  });

  it('lists entry points with signature and location', () => {
    const node = makeNode({
      id: 'n1',
      name: 'authenticate',
      filePath: 'src/auth.ts',
      startLine: 42,
      signature: '(user: string, pass: string): boolean',
    });
    const ctx: TaskContext = {
      query: 'auth',
      summary: '',
      entryPoints: [node],
      subgraph: { nodes: new Map([['n1', node]]), edges: [], roots: ['n1'] },
      codeBlocks: [],
      relatedFiles: [],
      stats: { nodesSearched: 1, edgesTraversed: 0, maxDepthReached: 0, duration: 5 },
    };
    const md = formatContextAsMarkdown(ctx);
    expect(md).toContain('### Entry Points');
    expect(md).toContain('**authenticate** (function) - src/auth.ts:42');
    expect(md).toContain('`(user: string, pass: string): boolean`');
  });

  it('sorts generated files after hand-written files in entry points', () => {
    const hand = makeNode({ id: 'h', name: 'Send', filePath: 'src/msg.go', startLine: 1 });
    const gen = makeNode({ id: 'g', name: 'Send', filePath: 'src/msg.pb.go', startLine: 1 });
    const ctx: TaskContext = {
      query: 'Send',
      summary: '',
      entryPoints: [gen, hand], // generated first in input
      subgraph: { nodes: new Map([['h', hand], ['g', gen]]), edges: [], roots: [] },
      codeBlocks: [],
      relatedFiles: [],
      stats: { nodesSearched: 2, edgesTraversed: 0, maxDepthReached: 0, duration: 1 },
    };
    const md = formatContextAsMarkdown(ctx);
    const handIdx = md.indexOf('src/msg.go');
    const genIdx = md.indexOf('src/msg.pb.go');
    expect(handIdx).toBeLessThan(genIdx);
  });

  it('includes code blocks with language fence', () => {
    const node = makeNode({ id: 'n1', name: 'foo', filePath: 'src/foo.ts' });
    const ctx: TaskContext = {
      query: 'foo',
      summary: '',
      entryPoints: [node],
      subgraph: { nodes: new Map([['n1', node]]), edges: [], roots: ['n1'] },
      codeBlocks: [
        {
          filePath: 'src/foo.ts',
          startLine: 1,
          endLine: 3,
          language: 'typescript',
          content: 'function foo() { return 1; }',
          node,
        },
      ],
      relatedFiles: [],
      stats: { nodesSearched: 1, edgesTraversed: 0, maxDepthReached: 0, duration: 1 },
    };
    const md = formatContextAsMarkdown(ctx);
    expect(md).toContain('### Code');
    expect(md).toContain('```typescript');
    expect(md).toContain('function foo() { return 1; }');
    expect(md).toContain('```');
  });

  it('shows related symbols grouped by file', () => {
    const entry = makeNode({ id: 'e1', name: 'main', filePath: 'src/main.ts', startLine: 1 });
    const related1 = makeNode({ id: 'r1', name: 'helper', filePath: 'src/utils.ts', startLine: 5 });
    const related2 = makeNode({ id: 'r2', name: 'parse', filePath: 'src/utils.ts', startLine: 20 });
    const nodes = new Map([['e1', entry], ['r1', related1], ['r2', related2]]);
    const ctx: TaskContext = {
      query: 'main',
      summary: '',
      entryPoints: [entry],
      subgraph: { nodes, edges: [], roots: ['e1'] },
      codeBlocks: [],
      relatedFiles: [],
      stats: { nodesSearched: 3, edgesTraversed: 0, maxDepthReached: 0, duration: 1 },
    };
    const md = formatContextAsMarkdown(ctx);
    expect(md).toContain('### Related Symbols');
    expect(md).toContain('src/utils.ts: helper:5, parse:20');
  });
});

describe('formatContextAsJson', () => {
  it('produces valid JSON with all fields', () => {
    const node = makeNode({ id: 'n1', name: 'foo', filePath: 'src/foo.ts' });
    const ctx: TaskContext = {
      query: 'foo',
      summary: 'test summary',
      entryPoints: [node],
      subgraph: { nodes: new Map([['n1', node]]), edges: [], roots: ['n1'] },
      codeBlocks: [
        {
          filePath: 'src/foo.ts',
          startLine: 1,
          endLine: 5,
          language: 'typescript',
          content: 'code here',
          node,
        },
      ],
      relatedFiles: ['src/bar.ts'],
      stats: { nodesSearched: 1, edgesTraversed: 0, maxDepthReached: 0, duration: 2 },
    };
    const json = formatContextAsJson(ctx);
    const parsed = JSON.parse(json);
    expect(parsed.query).toBe('foo');
    expect(parsed.summary).toBe('test summary');
    expect(parsed.entryPoints).toHaveLength(1);
    expect(parsed.entryPoints[0].name).toBe('foo');
    expect(parsed.nodes).toHaveLength(1);
    expect(parsed.codeBlocks).toHaveLength(1);
    expect(parsed.codeBlocks[0].content).toBe('code here');
    expect(parsed.relatedFiles).toEqual(['src/bar.ts']);
  });

  it('serializes edges with source, target, kind, line, column', () => {
    const n1 = makeNode({ id: 'a', name: 'a', filePath: 'x.ts' });
    const n2 = makeNode({ id: 'b', name: 'b', filePath: 'x.ts' });
    const edge = makeEdge({ source: 'a', target: 'b', kind: 'calls', line: 10, column: 3 });
    const ctx: TaskContext = {
      query: 'test',
      summary: '',
      entryPoints: [n1],
      subgraph: { nodes: new Map([['a', n1], ['b', n2]]), edges: [edge], roots: ['a'] },
      codeBlocks: [],
      relatedFiles: [],
      stats: { nodesSearched: 2, edgesTraversed: 1, maxDepthReached: 1, duration: 1 },
    };
    const parsed = JSON.parse(formatContextAsJson(ctx));
    expect(parsed.edges[0]).toEqual({ source: 'a', target: 'b', kind: 'calls', line: 10, column: 3 });
  });
});

describe('formatSubgraphTree', () => {
  it('prints an entry point as a tree root', () => {
    const node = makeNode({ id: 'n1', name: 'main', filePath: 'src/main.ts', startLine: 1 });
    const subgraph: Subgraph = { nodes: new Map([['n1', node]]), edges: [], roots: ['n1'] };
    const tree = formatSubgraphTree(subgraph, [node]);
    expect(tree).toContain('function: main (src/main.ts:1)');
  });

  it('shows outgoing edges grouped by kind', () => {
    const parent = makeNode({ id: 'p', name: 'handler', filePath: 'api.ts', startLine: 5 });
    const child = makeNode({ id: 'c', name: 'validate', filePath: 'api.ts', startLine: 20 });
    const edge = makeEdge({ source: 'p', target: 'c', kind: 'calls' });
    const subgraph: Subgraph = {
      nodes: new Map([['p', parent], ['c', child]]),
      edges: [edge],
      roots: ['p'],
    };
    const tree = formatSubgraphTree(subgraph, [parent]);
    expect(tree).toContain('calls');
    expect(tree).toContain('validate');
  });

  it('shows remaining (unreachable) nodes', () => {
    const entry = makeNode({ id: 'e', name: 'entry', filePath: 'a.ts', startLine: 1 });
    const orphan = makeNode({ id: 'o', name: 'orphan', filePath: 'b.ts', startLine: 10, kind: 'class' });
    const subgraph: Subgraph = {
      nodes: new Map([['e', entry], ['o', orphan]]),
      edges: [],
      roots: ['e'],
    };
    const tree = formatSubgraphTree(subgraph, [entry]);
    expect(tree).toContain('Other relevant symbols');
    expect(tree).toContain('class: orphan');
  });

  it('summarizes many unreachable nodes', () => {
    const entry = makeNode({ id: 'e', name: 'entry', filePath: 'a.ts', startLine: 1 });
    const nodes = new Map<string, Node>([['e', entry]]);
    for (let i = 0; i < 12; i++) {
      const n = makeNode({ id: `n${i}`, name: `node${i}`, filePath: 'x.ts', startLine: i });
      nodes.set(n.id, n);
    }
    const subgraph: Subgraph = { nodes, edges: [], roots: ['e'] };
    const tree = formatSubgraphTree(subgraph, [entry]);
    expect(tree).toContain('... and 12 more related symbols');
  });

  it('summarizes when more than 3 edges of the same kind', () => {
    const parent = makeNode({ id: 'p', name: 'main', filePath: 'a.ts', startLine: 1 });
    const nodes = new Map<string, Node>([['p', parent]]);
    const edges: Edge[] = [];
    for (let i = 0; i < 5; i++) {
      const child = makeNode({ id: `c${i}`, name: `fn${i}`, filePath: 'a.ts', startLine: i + 10 });
      nodes.set(child.id, child);
      edges.push(makeEdge({ source: 'p', target: child.id, kind: 'calls' }));
    }
    const subgraph: Subgraph = { nodes, edges, roots: ['p'] };
    const tree = formatSubgraphTree(subgraph, [parent]);
    expect(tree).toContain('and 2 more');
  });
});

describe('formatBytes', () => {
  it('formats bytes', () => {
    expect(formatBytes(500)).toBe('500 bytes');
  });

  it('formats kilobytes', () => {
    expect(formatBytes(2048)).toBe('2.0 KB');
  });

  it('formats megabytes', () => {
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('handles boundary at 1024', () => {
    expect(formatBytes(1024)).toBe('1.0 KB');
  });

  it('handles boundary at 1MB', () => {
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB');
  });
});
