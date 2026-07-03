/**
 * Unit tests for src/errors.ts — error classes and logger utilities.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  CodeGraphError,
  FileError,
  ParseError,
  DatabaseError,
  SearchError,
  VectorError,
  ConfigError,
  defaultLogger,
  silentLogger,
  setLogger,
  getLogger,
  logDebug,
  logWarn,
  logError,
} from '../src/errors';

describe('Error classes', () => {
  describe('CodeGraphError', () => {
    it('sets message, code, and context', () => {
      const err = new CodeGraphError('something broke', 'TEST_ERROR', { key: 'val' });
      expect(err.message).toBe('something broke');
      expect(err.code).toBe('TEST_ERROR');
      expect(err.context).toEqual({ key: 'val' });
      expect(err.name).toBe('CodeGraphError');
      expect(err).toBeInstanceOf(Error);
    });

    it('works without context', () => {
      const err = new CodeGraphError('no context', 'NO_CTX');
      expect(err.context).toBeUndefined();
    });

    it('has a proper stack trace', () => {
      const err = new CodeGraphError('stack test', 'STACK');
      expect(err.stack).toBeDefined();
      expect(err.stack).toContain('stack test');
    });
  });

  describe('FileError', () => {
    it('stores filePath and code FILE_ERROR', () => {
      const err = new FileError('not found', '/path/to/file.ts');
      expect(err.filePath).toBe('/path/to/file.ts');
      expect(err.code).toBe('FILE_ERROR');
      expect(err.name).toBe('FileError');
      expect(err).toBeInstanceOf(CodeGraphError);
    });

    it('preserves the cause when provided', () => {
      const cause = new Error('ENOENT');
      const err = new FileError('read failed', '/a/b.ts', cause);
      expect(err.cause).toBe(cause);
      expect(err.context).toEqual({ filePath: '/a/b.ts', cause: 'ENOENT' });
    });

    it('works without cause', () => {
      const err = new FileError('permission denied', '/x.ts');
      expect(err.cause).toBeUndefined();
    });
  });

  describe('ParseError', () => {
    it('stores filePath, line, and column', () => {
      const err = new ParseError('unexpected token', '/src/x.ts', { line: 10, column: 5 });
      expect(err.filePath).toBe('/src/x.ts');
      expect(err.line).toBe(10);
      expect(err.column).toBe(5);
      expect(err.code).toBe('PARSE_ERROR');
      expect(err.name).toBe('ParseError');
      expect(err).toBeInstanceOf(CodeGraphError);
    });

    it('preserves cause in options', () => {
      const cause = new Error('internal');
      const err = new ParseError('bad syntax', '/f.py', { cause });
      expect(err.cause).toBe(cause);
    });

    it('works with no options', () => {
      const err = new ParseError('parse failed', '/z.go');
      expect(err.line).toBeUndefined();
      expect(err.column).toBeUndefined();
    });
  });

  describe('DatabaseError', () => {
    it('stores operation and code DATABASE_ERROR', () => {
      const err = new DatabaseError('lock timeout', 'INSERT');
      expect(err.operation).toBe('INSERT');
      expect(err.code).toBe('DATABASE_ERROR');
      expect(err.name).toBe('DatabaseError');
      expect(err).toBeInstanceOf(CodeGraphError);
    });

    it('preserves cause', () => {
      const cause = new Error('busy');
      const err = new DatabaseError('locked', 'WRITE', cause);
      expect(err.cause).toBe(cause);
    });
  });

  describe('SearchError', () => {
    it('stores query and code SEARCH_ERROR', () => {
      const err = new SearchError('no results', 'kind:function auth');
      expect(err.query).toBe('kind:function auth');
      expect(err.code).toBe('SEARCH_ERROR');
      expect(err.name).toBe('SearchError');
      expect(err).toBeInstanceOf(CodeGraphError);
    });

    it('preserves cause', () => {
      const cause = new Error('FTS5 error');
      const err = new SearchError('FTS failed', 'test', cause);
      expect(err.cause).toBe(cause);
    });
  });

  describe('VectorError', () => {
    it('stores code VECTOR_ERROR', () => {
      const err = new VectorError('dimension mismatch', 'embed');
      expect(err.code).toBe('VECTOR_ERROR');
      expect(err.name).toBe('VectorError');
      expect(err).toBeInstanceOf(CodeGraphError);
    });

    it('preserves cause', () => {
      const cause = new Error('OOM');
      const err = new VectorError('failed', 'index', cause);
      expect(err.cause).toBe(cause);
    });
  });

  describe('ConfigError', () => {
    it('stores code CONFIG_ERROR and optional details', () => {
      const err = new ConfigError('bad config', { setting: 'foo' });
      expect(err.code).toBe('CONFIG_ERROR');
      expect(err.name).toBe('ConfigError');
      expect(err.context).toEqual({ setting: 'foo' });
      expect(err).toBeInstanceOf(CodeGraphError);
    });

    it('works without details', () => {
      const err = new ConfigError('missing');
      expect(err.context).toBeUndefined();
    });
  });
});

describe('Logger', () => {
  beforeEach(() => {
    setLogger(defaultLogger);
  });

  describe('silentLogger', () => {
    it('has all methods that do nothing', () => {
      expect(() => silentLogger.debug('test')).not.toThrow();
      expect(() => silentLogger.warn('test')).not.toThrow();
      expect(() => silentLogger.error('test')).not.toThrow();
    });
  });

  describe('defaultLogger', () => {
    it('logs warnings to console.warn', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      defaultLogger.warn('test warning', { detail: 1 });
      expect(spy).toHaveBeenCalledWith('[CodeGraph] test warning', { detail: 1 });
      spy.mockRestore();
    });

    it('logs errors to console.error', () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      defaultLogger.error('test error');
      expect(spy).toHaveBeenCalledWith('[CodeGraph] test error', '');
      spy.mockRestore();
    });

    it('logs debug only when CODEGRAPH_DEBUG is set', () => {
      const spy = vi.spyOn(console, 'debug').mockImplementation(() => {});
      const origDebug = process.env.CODEGRAPH_DEBUG;

      delete process.env.CODEGRAPH_DEBUG;
      defaultLogger.debug('should not log');
      expect(spy).not.toHaveBeenCalled();

      process.env.CODEGRAPH_DEBUG = '1';
      defaultLogger.debug('should log');
      expect(spy).toHaveBeenCalledWith('[CodeGraph] should log', '');

      if (origDebug === undefined) delete process.env.CODEGRAPH_DEBUG;
      else process.env.CODEGRAPH_DEBUG = origDebug;
      spy.mockRestore();
    });
  });

  describe('setLogger / getLogger', () => {
    it('swaps the current logger', () => {
      setLogger(silentLogger);
      expect(getLogger()).toBe(silentLogger);
      setLogger(defaultLogger);
      expect(getLogger()).toBe(defaultLogger);
    });
  });

  describe('logDebug / logWarn / logError', () => {
    it('delegates to the current logger', () => {
      const mock = { debug: vi.fn(), warn: vi.fn(), error: vi.fn() };
      setLogger(mock);

      logDebug('d', { x: 1 });
      logWarn('w', { y: 2 });
      logError('e', { z: 3 });

      expect(mock.debug).toHaveBeenCalledWith('d', { x: 1 });
      expect(mock.warn).toHaveBeenCalledWith('w', { y: 2 });
      expect(mock.error).toHaveBeenCalledWith('e', { z: 3 });
    });
  });
});
