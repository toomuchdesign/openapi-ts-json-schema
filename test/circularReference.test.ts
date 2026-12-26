import fs from 'fs/promises';
import path from 'path';

import { describe, expect, it } from 'vitest';

import { openapiToTsJsonSchema } from '../src/index.js';
import {
  fixturesPath,
  importNativeEsm,
  makeTestOutputPath,
} from './test-utils/index.js';

type EmptySchema = Record<string, never>;
type UserSchema = {
  type: 'object';
  properties: { friend: UserSchema | EmptySchema };
};
type CalendarSchema = {
  type: 'object';
  properties: { owner: UserSchema };
};

describe('Circular reference', () => {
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

        const user = (friend: UserSchema | EmptySchema): UserSchema => ({
          type: 'object',
          properties: { friend },
        });

        const userWithOneExpansion = user({});
        const userWithTwoExpansions = user(userWithOneExpansion);
        const userWithThreeExpansions = user(userWithTwoExpansions);
        const userWithFourExpansions = user(userWithThreeExpansions);
        const actualUserSchema = (await importNativeEsm({
          outputPath,
          schemaPath: 'components/schemas/User',
        })) as UserSchema;
        const expectedUserSchema: UserSchema = userWithFourExpansions;
        expect(actualUserSchema).toEqual(expectedUserSchema);

        const actualCalendarSchema = (await importNativeEsm({
          outputPath,
          schemaPath: 'components/schemas/Calendar',
        })) as CalendarSchema;
        const expectedCalendarSchema: CalendarSchema = {
          type: 'object',
          properties: {
            // The imported User module's unmarked root does not count toward its recursion depth.
            owner:
              refHandling === 'import'
                ? userWithFourExpansions
                : userWithThreeExpansions,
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

  describe('"refHandling" option', () => {
    describe('inline', () => {
      it('Truncates the recursion at the repeating ref-marked schema', async () => {
        const { outputPath } = await openapiToTsJsonSchema({
          openApiDocument: path.resolve(
            fixturesPath,
            'circular-reference/specs.yaml',
          ),
          outputPath: makeTestOutputPath('circular-inline'),
          targets: {
            collections: ['components.schemas'],
          },
          refHandling: 'inline',
          silent: true,
        });

        const januarySchema = await import(
          path.resolve(outputPath, 'components/schemas/January')
        );

        // Parsed schema expectations
        expect(januarySchema.default).toEqual({
          description: 'January description',
          type: 'object',
          properties: {
            nextMonth: {
              description: 'February description',
              type: 'object',
              properties: {
                previousMonth: {
                  description: 'January description',
                  type: 'object',
                  properties: {
                    nextMonth: {},
                    nextMonthTwo: {},
                    nextMonthThree: {},
                  },
                },
              },
            },
            nextMonthTwo: {
              description: 'February description',
              type: 'object',
              properties: {
                previousMonth: {
                  description: 'January description',
                  type: 'object',
                  properties: {
                    nextMonth: {},
                    nextMonthTwo: {},
                    nextMonthThree: {},
                  },
                },
              },
            },
            nextMonthThree: {
              description: 'February description',
              type: 'object',
              properties: {
                previousMonth: {
                  description: 'January description',
                  type: 'object',
                  properties: {
                    nextMonth: {},
                    nextMonthTwo: {},
                    nextMonthThree: {},
                  },
                },
              },
            },
          },
        });

        // Inline comments expectations
        const februarySchemaAsText = await fs.readFile(
          path.resolve(outputPath, 'components/schemas/February.ts'),
          {
            encoding: 'utf8',
          },
        );

        const expectedInlinedRef = `
    previousMonth: {
      // $ref: "#/components/schemas/January"
      description: "January description",
      type: "object",
      properties: {
        nextMonth: {
          // $ref: "#/components/schemas/February"
          description: "February description",
          type: "object",
          properties: {
            previousMonth: {
              // $ref: "#/components/schemas/January"
              // Circular recursion interrupted
            },
          },
        },
        nextMonthTwo: {
          // $ref: "#/components/schemas/February"
          description: "February description",
          type: "object",
          properties: {
            previousMonth: {
              // $ref: "#/components/schemas/January"
              // Circular recursion interrupted
            },
          },
        },
        nextMonthThree: {
          // $ref: "#/components/schemas/February"
          description: "February description",
          type: "object",
          properties: {
            previousMonth: {
              // $ref: "#/components/schemas/January"
              // Circular recursion interrupted
            },
          },
        },
      },
    },`;

        expect(februarySchemaAsText).toEqual(
          expect.stringContaining(expectedInlinedRef),
        );
      });

      it('Counts an inlined self-reference from its first occurrence', async () => {
        const { outputPath } = await openapiToTsJsonSchema({
          openApiDocument: path.resolve(
            fixturesPath,
            'circular-reference/self-reference.yaml',
          ),
          outputPath: makeTestOutputPath('circular-inline-self'),
          targets: {
            collections: ['components.schemas'],
          },
          refHandling: 'inline',
          silent: true,
        });

        // One level less than "import", where Calendar imports User.ts,
        // whose own root doesn't count towards the truncation
        expect(
          await importNativeEsm({
            outputPath,
            schemaPath: 'components/schemas/Calendar',
          }),
        ).toEqual({
          type: 'object',
          properties: {
            owner: { type: 'object', properties: { friend: {} } },
          },
        });
      });
    });

    describe('import', () => {
      it('Inlines refs that would be circular imports and loads in native ESM', async () => {
        const { outputPath } = await openapiToTsJsonSchema({
          openApiDocument: path.resolve(
            fixturesPath,
            'circular-reference/specs.yaml',
          ),
          outputPath: makeTestOutputPath('circular-import'),
          targets: {
            collections: ['components.schemas'],
          },
          refHandling: 'import',
          silent: true,
        });

        const truncatedFebruary = {
          description: 'February description',
          type: 'object',
          properties: {
            previousMonth: {
              description: 'January description',
              type: 'object',
              properties: {
                nextMonth: {},
                nextMonthTwo: {},
                nextMonthThree: {},
              },
            },
          },
        };

        expect(
          await importNativeEsm({
            outputPath,
            schemaPath: 'components/schemas/January',
          }),
        ).toEqual({
          description: 'January description',
          type: 'object',
          properties: {
            nextMonth: truncatedFebruary,
            nextMonthTwo: truncatedFebruary,
            nextMonthThree: truncatedFebruary,
          },
        });

        const actualJanuarySchemaAsText = await fs.readFile(
          path.resolve(outputPath, 'components/schemas/January.ts'),
          { encoding: 'utf8' },
        );
        const expectedJanuarySchemaAsText = `const schema = {
  description: "January description",
  type: "object",
  properties: {
    nextMonth: {
      description: "February description",
      type: "object",
      properties: {
        previousMonth: {
          description: "January description",
          type: "object",
          properties: {
            nextMonth: {
              // Circular recursion interrupted
            },
            nextMonthTwo: {
              // Circular recursion interrupted
            },
            nextMonthThree: {
              // Circular recursion interrupted
            },
          },
        },
      },
    },
    nextMonthTwo: {
      description: "February description",
      type: "object",
      properties: {
        previousMonth: {
          description: "January description",
          type: "object",
          properties: {
            nextMonth: {
              // Circular recursion interrupted
            },
            nextMonthTwo: {
              // Circular recursion interrupted
            },
            nextMonthThree: {
              // Circular recursion interrupted
            },
          },
        },
      },
    },
    nextMonthThree: {
      description: "February description",
      type: "object",
      properties: {
        previousMonth: {
          description: "January description",
          type: "object",
          properties: {
            nextMonth: {
              // Circular recursion interrupted
            },
            nextMonthTwo: {
              // Circular recursion interrupted
            },
            nextMonthThree: {
              // Circular recursion interrupted
            },
          },
        },
      },
    },
  },
} as const;
export default schema;
`;
        expect(actualJanuarySchemaAsText).toBe(expectedJanuarySchemaAsText);
      });

      it('Inlines self-references and keeps imports from outside the cycle', async () => {
        const { outputPath } = await openapiToTsJsonSchema({
          openApiDocument: path.resolve(
            fixturesPath,
            'circular-reference/self-reference.yaml',
          ),
          outputPath: makeTestOutputPath('circular-import-self'),
          targets: {
            collections: ['components.schemas'],
          },
          refHandling: 'import',
          silent: true,
        });

        const truncatedUser = {
          type: 'object',
          properties: {
            friend: { type: 'object', properties: { friend: {} } },
          },
        };

        expect(
          await importNativeEsm({
            outputPath,
            schemaPath: 'components/schemas/User',
          }),
        ).toEqual(truncatedUser);

        expect(
          await importNativeEsm({
            outputPath,
            schemaPath: 'components/schemas/Calendar',
          }),
        ).toEqual({ type: 'object', properties: { owner: truncatedUser } });

        const calendarSchemaAsText = await fs.readFile(
          path.resolve(outputPath, 'components/schemas/Calendar.ts'),
          { encoding: 'utf8' },
        );
        expect(calendarSchemaAsText).toContain(
          'import componentsSchemasUser from "./User.js"',
        );

        const userAliasSchemaAsText = await fs.readFile(
          path.resolve(outputPath, 'components/schemas/UserAlias.ts'),
          { encoding: 'utf8' },
        );
        expect(userAliasSchemaAsText).toContain(
          'const schema = componentsSchemasUser;',
        );
      });
    });

    describe('keep', () => {
      it('Generates expected schema', async () => {
        const { outputPath } = await openapiToTsJsonSchema({
          openApiDocument: path.resolve(
            fixturesPath,
            'circular-reference/specs.yaml',
          ),
          outputPath: makeTestOutputPath('circular-keep'),
          targets: {
            collections: ['components.schemas'],
          },
          refHandling: 'keep',
          silent: true,
        });

        const januarySchema = await import(
          path.resolve(outputPath, 'components/schemas/January')
        );

        expect(januarySchema.default).toEqual({
          description: 'January description',
          type: 'object',
          properties: {
            nextMonth: {
              $ref: '/components/schemas/February',
            },
            nextMonthTwo: {
              $ref: '/components/schemas/February',
            },
            nextMonthThree: {
              $ref: '/components/schemas/February',
            },
          },
        });
      });
    });
  });
});
