import { build } from 'esbuild';
import { resolve } from 'node:path';

/** Bundle a worker into main.js so community installs need no extra asset. */
export const workerSourcePlugin = {
  name: 'worker-source',
  setup(plugin) {
    plugin.onResolve({ filter: /\?worker$/ }, args => ({
      path: resolve(args.resolveDir, args.path.slice(0, -'?worker'.length)),
      namespace: 'worker-source',
    }));
    plugin.onLoad({ filter: /.*/, namespace: 'worker-source' }, async args => {
      const result = await build({
        entryPoints: [args.path],
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'iife',
        target: 'es2018',
        metafile: true,
        logLevel: 'silent',
      });
      return {
        contents: result.outputFiles[0].text,
        loader: 'text',
        watchFiles: Object.keys(result.metafile.inputs).map(file => resolve(file)),
      };
    });
  },
};
