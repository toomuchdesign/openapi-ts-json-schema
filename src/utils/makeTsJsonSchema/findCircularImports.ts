import { Graph, alg } from '@dagrejs/graphlib';

import { isObject } from '../index.js';
import { getId } from './getId.js';

/**
 * Collect the ids of the $ref targets a dereferenced schema points to
 * directly: every ref-marked node, without descending into it.
 */
function collectRefIds(node: unknown, ids: Set<string>): Set<string> {
  const id = getId(node);
  if (id) {
    ids.add(id);
  } else if (Array.isArray(node)) {
    for (const item of node) {
      collectRefIds(item, ids);
    }
  } else if (isObject(node)) {
    for (const value of Object.values(node)) {
      collectRefIds(value, ids);
    }
  }
  return ids;
}

/**
 * Map every schema id to the ids it can't import without creating a circular
 * ES module import, itself included: its strongly connected component in the
 * $ref graph (Tarjan's algorithm), the schemas that reference each other
 * directly or transitively.
 */
export function findCircularImports(
  schemas: ReadonlyMap<string, { originalSchema: unknown }>,
): Map<string, Set<string>> {
  const graph = new Graph();
  for (const [id, { originalSchema }] of schemas) {
    graph.setNode(id);
    for (const target of collectRefIds(originalSchema, new Set())) {
      graph.setEdge(id, target);
    }
  }

  return new Map(
    alg.tarjan(graph).flatMap((ids) => {
      const cycle = new Set(ids);
      return ids.map((id) => [id, cycle] as const);
    }),
  );
}
