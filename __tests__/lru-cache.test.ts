/**
 * Unit tests for src/resolution/lru-cache.ts — the bounded LRU cache
 * used by ReferenceResolver to prevent OOM on large codebases.
 */

import { describe, it, expect } from 'vitest';
import { LRUCache } from '../src/resolution/lru-cache';

describe('LRUCache', () => {
  describe('constructor', () => {
    it('throws for non-positive max', () => {
      expect(() => new LRUCache(0)).toThrow();
      expect(() => new LRUCache(-1)).toThrow();
    });

    it('throws for non-finite max', () => {
      expect(() => new LRUCache(Infinity)).toThrow();
      expect(() => new LRUCache(NaN)).toThrow();
    });

    it('floors fractional max values', () => {
      const cache = new LRUCache<string, number>(2.9);
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3); // should evict since max is floor(2.9) = 2
      expect(cache.size).toBe(2);
      expect(cache.has('a')).toBe(false);
    });
  });

  describe('basic operations', () => {
    it('stores and retrieves values', () => {
      const cache = new LRUCache<string, number>(10);
      cache.set('x', 42);
      expect(cache.get('x')).toBe(42);
    });

    it('returns undefined for missing keys', () => {
      const cache = new LRUCache<string, number>(10);
      expect(cache.get('nope')).toBeUndefined();
    });

    it('has() returns true for stored keys, false for missing', () => {
      const cache = new LRUCache<string, number>(10);
      cache.set('a', 1);
      expect(cache.has('a')).toBe(true);
      expect(cache.has('b')).toBe(false);
    });

    it('reports size correctly', () => {
      const cache = new LRUCache<string, number>(10);
      expect(cache.size).toBe(0);
      cache.set('a', 1);
      expect(cache.size).toBe(1);
      cache.set('b', 2);
      expect(cache.size).toBe(2);
    });

    it('overwrites existing key without growing size', () => {
      const cache = new LRUCache<string, number>(10);
      cache.set('a', 1);
      cache.set('a', 99);
      expect(cache.size).toBe(1);
      expect(cache.get('a')).toBe(99);
    });
  });

  describe('eviction', () => {
    it('evicts the least recently used entry when full', () => {
      const cache = new LRUCache<string, number>(3);
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      // Cache full: [a, b, c]
      cache.set('d', 4); // evicts 'a'
      expect(cache.has('a')).toBe(false);
      expect(cache.get('b')).toBe(2);
      expect(cache.get('c')).toBe(3);
      expect(cache.get('d')).toBe(4);
      expect(cache.size).toBe(3);
    });

    it('refreshes recency on get()', () => {
      const cache = new LRUCache<string, number>(3);
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      // Access 'a' to refresh it
      cache.get('a');
      // Now LRU order is [b, c, a]
      cache.set('d', 4); // evicts 'b'
      expect(cache.has('b')).toBe(false);
      expect(cache.has('a')).toBe(true);
      expect(cache.get('a')).toBe(1);
    });

    it('refreshes recency on set() of existing key', () => {
      const cache = new LRUCache<string, number>(3);
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      // Update 'a' — refreshes it
      cache.set('a', 100);
      // LRU order: [b, c, a]
      cache.set('d', 4); // evicts 'b'
      expect(cache.has('b')).toBe(false);
      expect(cache.get('a')).toBe(100);
    });

    it('eviction cascades correctly when adding many items', () => {
      const cache = new LRUCache<number, number>(2);
      for (let i = 0; i < 100; i++) {
        cache.set(i, i * 10);
      }
      expect(cache.size).toBe(2);
      // Only the last two survive
      expect(cache.get(98)).toBe(980);
      expect(cache.get(99)).toBe(990);
      expect(cache.has(97)).toBe(false);
    });
  });

  describe('clear', () => {
    it('removes all entries', () => {
      const cache = new LRUCache<string, number>(10);
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      cache.clear();
      expect(cache.size).toBe(0);
      expect(cache.get('a')).toBeUndefined();
      expect(cache.has('b')).toBe(false);
    });

    it('can be reused after clear', () => {
      const cache = new LRUCache<string, number>(2);
      cache.set('a', 1);
      cache.clear();
      cache.set('x', 10);
      cache.set('y', 20);
      expect(cache.size).toBe(2);
      expect(cache.get('x')).toBe(10);
    });
  });

  describe('type flexibility', () => {
    it('works with object keys', () => {
      const cache = new LRUCache<object, string>(5);
      const key1 = { id: 1 };
      const key2 = { id: 2 };
      cache.set(key1, 'first');
      cache.set(key2, 'second');
      expect(cache.get(key1)).toBe('first');
      expect(cache.get(key2)).toBe('second');
    });

    it('works with number keys', () => {
      const cache = new LRUCache<number, string>(3);
      cache.set(1, 'one');
      cache.set(2, 'two');
      expect(cache.get(1)).toBe('one');
    });
  });
});
