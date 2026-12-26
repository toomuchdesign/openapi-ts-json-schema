---
'openapi-ts-json-schema': minor
---

With `refHandling: "import"`, inline the refs that would create a circular module import and replace the repeating ref with `{}`, as `inline` does. Generated modules for circular schemas no longer throw `ReferenceError: Cannot access '...' before initialization` in native ESM.

Generated output changes for schemas in a circular reference:

- their types are inferred instead of resolving to `any`, which may surface new type errors in consuming code
- the generated files are larger, as each one inlines its circular refs; output grows exponentially for schemas that all reference each other
