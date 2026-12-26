import { describe, expect, it } from 'vitest';

import { REFERENCED_SCHEMA_ID_SYMBOL } from '../../src/constants.js';
import { findCircularImports } from '../../src/utils/makeTsJsonSchema/findCircularImports.js';

function ref(id: string, schema: object = {}) {
  return { ...schema, [REFERENCED_SCHEMA_ID_SYMBOL]: id };
}

function makeSchemas(schemas: Record<string, unknown>) {
  return new Map(
    Object.entries(schemas).map(([id, originalSchema]) => [
      id,
      { originalSchema },
    ]),
  );
}

describe('findCircularImports', () => {
  it('puts mutually referencing schemas in the same cycle, leaving their importers out', () => {
    const actual = findCircularImports(
      makeSchemas({
        A: { properties: { b: ref('B') } },
        B: { properties: { a: ref('A') } },
        C: { properties: { a: ref('A') } },
      }),
    );
    const expected: ReturnType<typeof findCircularImports> = new Map([
      ['A', new Set(['A', 'B'])],
      ['B', new Set(['A', 'B'])],
      ['C', new Set(['C'])],
    ]);
    expect(actual).toEqual(expected);
  });

  it('keeps a self-referencing schema apart from its importers', () => {
    const actual = findCircularImports(
      makeSchemas({
        User: { properties: { friend: ref('User') } },
        Calendar: { properties: { start: ref('User') } },
      }),
    );
    const expected: ReturnType<typeof findCircularImports> = new Map([
      ['User', new Set(['User'])],
      ['Calendar', new Set(['Calendar'])],
    ]);
    expect(actual).toEqual(expected);
  });

  it('finds cycles through arrays and nested keywords', () => {
    const actual = findCircularImports(
      makeSchemas({
        A: { anyOf: [{ items: ref('B') }] },
        B: { allOf: [ref('A')] },
      }),
    );
    const expected: ReturnType<typeof findCircularImports> = new Map([
      ['A', new Set(['A', 'B'])],
      ['B', new Set(['A', 'B'])],
    ]);
    expect(actual).toEqual(expected);
  });

  it('stops at referenced nodes, so self-containing dereferenced schemas terminate', () => {
    // Dereferencing a circular schema yields an object containing itself
    const friend: Record<PropertyKey, unknown> = ref('User');
    friend['properties'] = { friend };

    const actual = findCircularImports(
      makeSchemas({
        User: { properties: { friend } },
        Calendar: { properties: { owner: friend } },
      }),
    );
    const expected: ReturnType<typeof findCircularImports> = new Map([
      ['User', new Set(['User'])],
      ['Calendar', new Set(['Calendar'])],
    ]);
    expect(actual).toEqual(expected);
  });

  it('follows the marker on an alias root', () => {
    const actual = findCircularImports(
      makeSchemas({
        A: ref('B'),
        B: { properties: { a: ref('A') } },
      }),
    );
    const expected: ReturnType<typeof findCircularImports> = new Map([
      ['A', new Set(['A', 'B'])],
      ['B', new Set(['A', 'B'])],
    ]);
    expect(actual).toEqual(expected);
  });

  it('keeps refs to schemas missing from the map out of any cycle', () => {
    const actual = findCircularImports(
      makeSchemas({
        A: { properties: { x: ref('Missing') } },
      }),
    );
    const expected: ReturnType<typeof findCircularImports> = new Map([
      ['A', new Set(['A'])],
      ['Missing', new Set(['Missing'])],
    ]);
    expect(actual).toEqual(expected);
  });
});
