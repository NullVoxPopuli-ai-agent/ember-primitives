import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Prototype.
 *
 * Ember 7.1 added `element` to `@ember/helper`. On older versions, this rewrites
 *
 *   import { element } from "@ember/helper";
 *
 * to import from ember-element-helper instead. On 7.1+ it does nothing.
 *
 * Addons that import `element` don't depend on ember-element-helper, so the
 * rewritten import is an absolute path, resolved from the app.
 *
 * Classic (ember-auto-import) builds don't run the app's Babel plugins on
 * addons. They need this plugin in a webpack rule under `autoImport.webpack`.
 */
export default function elementHelperPolyfill({ types: t }, options, cwd) {
  if (hasNativeElement(cwd)) return { name: "element-helper-polyfill" };

  const polyfill = t.stringLiteral(fileURLToPath(import.meta.resolve("ember-element-helper")));

  function isElement(specifier) {
    if (specifier.importKind === "type") return false;

    const name = specifier.imported ?? specifier.local;

    return (name?.name ?? name?.value) === "element";
  }

  return {
    name: "element-helper-polyfill",
    visitor: {
      Program(program) {
        for (const path of program.get("body")) {
          const isImport = path.isImportDeclaration() && path.node.importKind !== "type";
          const isReExport = path.isExportNamedDeclaration() && path.node.exportKind !== "type";

          if (!isImport && !isReExport) continue;
          if (path.node.source?.value !== "@ember/helper") continue;

          const moved = path.node.specifiers.filter(isElement);

          if (moved.length === 0) continue;

          const kept = path.node.specifiers.filter((specifier) => !moved.includes(specifier));
          const source = t.cloneNode(polyfill);
          const replacement = isImport
            ? t.importDeclaration(moved, source)
            : t.exportNamedDeclaration(null, moved, source);

          if (kept.length === 0) {
            path.replaceWith(replacement);
          } else {
            path.node.specifiers = kept;
            path.insertAfter(replacement);
          }
        }

        // Later plugins look bindings up by their import declaration.
        program.scope.crawl();
      },
    },
  };
}

function hasNativeElement(cwd) {
  const require = createRequire(join(cwd, "package.json"));
  const [major, minor] = require("ember-source/package.json").version.split(".").map(Number);

  return major > 7 || (major === 7 && minor >= 1);
}
