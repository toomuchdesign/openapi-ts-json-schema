import type {
  IdMapper,
  ImportExtension,
  RefHandling,
  SchemaMetaData,
  SchemaMetaDataMap,
} from '../../types.js';
import { formatTypeScript } from '../index.js';
import { emitTsSchema } from './emitTsSchema.js';

export async function makeTsJsonSchema({
  metaData,
  schemaMetaDataMap,
  circularImportsById,
  refHandling,
  idMapper,
  importExtension,
  circularRefMaxDepth,
}: {
  metaData: SchemaMetaData;
  schemaMetaDataMap: SchemaMetaDataMap;
  circularImportsById: Map<string, Set<string>>;
  refHandling: RefHandling;
  idMapper: IdMapper;
  importExtension: ImportExtension;
  circularRefMaxDepth: number;
}): Promise<string> {
  const { originalSchema, absoluteDirName, openApiDefinition } = metaData;

  const isDeprecated =
    openApiDefinition !== undefined &&
    'deprecated' in openApiDefinition &&
    openApiDefinition.deprecated === true;

  const { body, imports, isImportAlias } = emitTsSchema({
    rootSchema: originalSchema,
    refHandling,
    schemaMetaDataMap,
    absoluteDirName,
    importExtension,
    idMapper,
    circularImports: new Set(circularImportsById.get(metaData.id)),
    circularRefMaxDepth,
  });

  const deprecatedComment = isDeprecated ? '/** @deprecated */' : '';
  // Skip "as const" when the file just re-exports an imported identifier
  const constSuffix = isImportAlias ? '' : ' as const';

  const tsSchema = `${imports}
    ${deprecatedComment}
    const schema = ${body}${constSuffix};
    export default schema;`;

  return formatTypeScript(tsSchema);
}
