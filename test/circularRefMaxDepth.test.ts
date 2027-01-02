import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { openapiToTsJsonSchema } from '../src/index.js';
import {
  fixturesPath,
  importNativeEsm,
  makeTestOutputPath,
} from './test-utils/index.js';

describe('circularRefMaxDepth', () => {
  it.each(['import', 'inline'] as const)(
    'expands self references to the configured depth in %s mode',
    async (refHandling) => {
      const { outputPath } = await openapiToTsJsonSchema({
        openApiDocument: path.resolve(
          fixturesPath,
          'circular-reference/self-reference.yaml',
        ),
        outputPath: makeTestOutputPath(`circular-depth-${refHandling}`),
        targets: { collections: ['components.schemas'] },
        refHandling,
        circularRefMaxDepth: 3,
        silent: true,
      });

      const user = (friend: object) => ({
        type: 'object',
        properties: { friend },
      });

      const actualUserSchema = await importNativeEsm({
        outputPath,
        schemaPath: 'components/schemas/User',
      });
      const expectedUserSchema = user(user(user(user({}))));
      expect(actualUserSchema).toEqual(expectedUserSchema);

      const actualCalendarSchema = await importNativeEsm({
        outputPath,
        schemaPath: 'components/schemas/Calendar',
      });
      const expectedCalendarSchema = {
        type: 'object',
        properties: {
          owner:
            // The imported User module's unmarked root doesn't count toward expansion depth.
            refHandling === 'import'
              ? user(user(user(user({}))))
              : user(user(user({}))),
        },
      };
      expect(actualCalendarSchema).toEqual(expectedCalendarSchema);
    },
  );

  it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid depth %s before touching the output',
    async (circularRefMaxDepth) => {
      await expect(
        openapiToTsJsonSchema({
          openApiDocument: 'nonexistent.yaml',
          targets: { collections: ['components.schemas'] },
          circularRefMaxDepth,
          silent: true,
        }),
      ).rejects.toThrow(
        '"circularRefMaxDepth" must be a positive safe integer',
      );
    },
  );

  it('does not expand references in keep mode', async () => {
    const { outputPath } = await openapiToTsJsonSchema({
      openApiDocument: path.resolve(
        fixturesPath,
        'circular-reference/self-reference.yaml',
      ),
      outputPath: makeTestOutputPath('circular-depth-keep'),
      targets: { collections: ['components.schemas'] },
      refHandling: 'keep',
      circularRefMaxDepth: 3,
      silent: true,
    });

    expect(
      await importNativeEsm({
        outputPath,
        schemaPath: 'components/schemas/User',
      }),
    ).toEqual({
      type: 'object',
      properties: { friend: { $ref: '/components/schemas/User' } },
    });
  });
});
