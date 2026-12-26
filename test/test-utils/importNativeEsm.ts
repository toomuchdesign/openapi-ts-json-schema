import { execFile } from 'node:child_process';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Load a generated schema module the way Node.js loads it outside of tests,
 * and return its default export.
 *
 * @remarks
 * The project is ESM, but test code doesn't run on Node's ESM loader: Vitest
 * transforms modules before running them. With that transform, circular
 * imports between generated modules evaluate to `undefined` instead of
 * throwing the native ESM `ReferenceError: Cannot access '...' before
 * initialization` (temporal dead zone). This helper imports the module in a
 * separate Node.js process, so native ESM rules apply.
 *
 * Node.js 20 can't import `.ts` files, so every generated `.ts` file under
 * `outputPath` is first copied next to itself as `.js` with ` as const;`
 * stripped, the only TypeScript syntax generated files contain. The copies
 * resolve each other because generated files import `./Schema.js` (default
 * `importExtension: "js"`), and they load as ESM because the repository
 * `package.json` sets `"type": "module"`.
 *
 * The default export crosses the process boundary via `JSON.stringify`:
 * `undefined` values are dropped, and a circular object makes the child
 * process fail.
 *
 * @param outputPath - Root folder of the generated schemas
 * @param schemaPath - Schema module path relative to `outputPath`, without extension. Eg: `"components/schemas/User"`
 * @returns The module's default export, parsed from JSON
 * @throws When the module fails to load or serialize in Node.js. The error message includes the child process stderr, such as the temporal dead zone `ReferenceError`
 */
export async function importNativeEsm({
  outputPath,
  schemaPath,
}: {
  outputPath: string;
  schemaPath: string;
}): Promise<unknown> {
  for (const file of await readdir(outputPath, { recursive: true })) {
    if (!file.endsWith('.ts')) continue;
    const source = await readFile(path.join(outputPath, file), 'utf8');
    await writeFile(
      path.join(outputPath, file.replace(/\.ts$/, '.js')),
      source.replaceAll(' as const;', ';'),
    );
  }

  const url = pathToFileURL(path.join(outputPath, `${schemaPath}.js`)).href;
  const { stdout } = await execFileAsync(process.execPath, [
    '--input-type=module',
    '--eval',
    `const { default: schema } = await import(${JSON.stringify(url)});
    process.stdout.write(JSON.stringify(schema));`,
  ]);
  return JSON.parse(stdout);
}
