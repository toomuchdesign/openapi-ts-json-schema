import type {
  IdMapper,
  ImportExtension,
  RefHandling,
  SchemaMetaDataMap,
} from '../types.js';
import { makeTsJsonSchema } from './index.js';
import { findCircularImports } from './makeTsJsonSchema/findCircularImports.js';

/**
 * Generate the file content of all expected JSON Schema files
 */
export async function makeSchemaFileContents({
  schemaMetaDataMap,
  refHandling,
  idMapper,
  importExtension,
  circularRefMaxDepth,
}: {
  schemaMetaDataMap: SchemaMetaDataMap;
  refHandling: RefHandling;
  idMapper: IdMapper;
  importExtension: ImportExtension;
  circularRefMaxDepth: number;
}) {
  const circularImportsById = findCircularImports(schemaMetaDataMap);

  for (const [_, metaData] of schemaMetaDataMap) {
    if (metaData.shouldBeGenerated) {
      const fileContent = await makeTsJsonSchema({
        metaData,
        schemaMetaDataMap,
        circularImportsById,
        refHandling,
        idMapper,
        importExtension,
        circularRefMaxDepth,
      });

      metaData.fileContent = fileContent;
    }
  }
}
