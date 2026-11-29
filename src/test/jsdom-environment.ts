import Module from "node:module";
import { builtinEnvironments } from "vitest/runtime";

type NodeModuleLoader = typeof Module & {
  _resolveFilename: (
    request: string,
    parent: NodeModule | undefined,
    isMain: boolean,
    options?: unknown,
  ) => string;
};

const nodeModule = Module as NodeModuleLoader;
const jsdomEnvironment = builtinEnvironments.jsdom;

/**
 * jsdom treats the canvas package as optional, but this workspace's old canvas 2.x
 * optional peer is installed without its Node 22 native binary. Make that broken
 * optional peer behave as absent; the editor tests mock Fabric's canvas renderer.
 */
export default {
  ...jsdomEnvironment,
  async setup(global: typeof globalThis, options: Parameters<typeof jsdomEnvironment.setup>[1]) {
    const originalResolve = nodeModule._resolveFilename;
    nodeModule._resolveFilename = function resolveWithoutBrokenOptionalCanvas(
      request,
      parent,
      isMain,
      resolveOptions,
    ) {
      if (
        request === "canvas" &&
        parent?.filename?.replaceAll("\\", "/").endsWith("/jsdom/lib/jsdom/utils.js")
      ) {
        const error = new Error(
          "Optional canvas native binding is unavailable in this test environment.",
        ) as NodeJS.ErrnoException;
        error.code = "MODULE_NOT_FOUND";
        throw error;
      }
      return originalResolve.call(this, request, parent, isMain, resolveOptions);
    };
    try {
      return await jsdomEnvironment.setup(global, options);
    } finally {
      nodeModule._resolveFilename = originalResolve;
    }
  },
};
