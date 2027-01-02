import { exec } from 'node:child_process'
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import dts from 'vite-plugin-dts'
import tsconfigPaths from 'vite-tsconfig-paths'
import { defineConfig } from 'vitest/config'

import { flattenPropertiesLayer } from './scripts/flatten-layers'
import svgIcon from './src/plugins/vite-svg-icon'

const execAsync = promisify(exec)

export default defineConfig({
  optimizeDeps: {
    exclude: ['vue-demi'],
  },
  plugins: [
    svgIcon(),
    vue(),
    tailwindcss(),
    tsconfigPaths(),
    dts({
      include: ['src/**/*.ts', 'src/**/*.vue', 'src/**/*.d.ts'],
      outDir: 'dist',
      rollupTypes: true,
      copyDtsFiles: true,
      afterBuild: async () => {
        for (const entry of ['index', 'tailwind.preset', 'ocelot']) {
          const types = `dist/${entry}.d.ts`
          // The plugin writes `export { }` and reports success when it does not find the sources' types
          // eslint-disable-next-line security/detect-non-literal-fs-filename -- from the list above
          if (!/^export declare /m.test(await readFile(types, 'utf8'))) {
            throw new Error(`${types} declares nothing`)
          }
          // Generate .d.cts files for CJS compatibility
          await copyFile(types, `dist/${entry}.d.cts`)
        }
      },
    }),
    // Build CSS separately using Tailwind CLI
    {
      name: 'build-css',
      // Not at the end of a Vitest run, which exits while this writes and leaves an empty file
      apply: 'build',
      closeBundle: async () => {
        await execAsync('npx @tailwindcss/cli -i src/styles/index.css -o dist/style.css --minify')
        await writeFile(
          'dist/style.css',
          flattenPropertiesLayer(await readFile('dist/style.css', 'utf8')),
        )
      },
    },
  ],
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        'tailwind.preset': resolve(__dirname, 'src/tailwind.preset.ts'),
        ocelot: resolve(__dirname, 'src/ocelot/index.ts'),
      },
    },
    rollupOptions: {
      // clsx/tailwind-merge/@floating-ui/dom are real `dependencies` (not bundled-only), so
      // consuming apps always get their own copy transitively. Bundling a
      // second, independently-minified copy of them into dist here risks a
      // Rollup "Identifier has already been declared" error in any app that
      // also depends on them directly and ends up merging both copies into
      // the same chunk (hit by the maintenance app, which does).
      external: ['vue', 'vue-demi', 'tailwindcss', 'clsx', 'tailwind-merge', '@floating-ui/dom'],
      output: [
        {
          format: 'es',
          entryFileNames: '[name].mjs',
          chunkFileNames: '[name]-[hash].mjs',
          assetFileNames: '[name].[ext]',
          globals: { vue: 'Vue', 'vue-demi': 'VueDemi' },
        },
        {
          format: 'cjs',
          entryFileNames: '[name].cjs',
          chunkFileNames: '[name]-[hash].cjs',
          assetFileNames: '[name].[ext]',
          globals: { vue: 'Vue', 'vue-demi': 'VueDemi' },
        },
      ],
    },
    cssCodeSplit: false,
    sourcemap: true,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    include: [
      'src/**/*.{test,spec}.{js,ts}',
      'scripts/component-api.spec.ts',
      'scripts/custom-css.spec.ts',
      'scripts/flatten-layers.spec.ts',
      'scripts/literal-colours.spec.ts',
      'scripts/no-library-text.spec.ts',
    ],
    exclude: ['src/**/*.visual.spec.ts', 'src/plugins/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'json-summary', 'html'],
      include: [
        'src/**/*.{ts,vue}',
        'scripts/component-api.ts',
        'scripts/custom-css.ts',
        'scripts/flatten-layers.ts',
        'scripts/literal-colours.ts',
        'scripts/no-library-text.ts',
      ],
      exclude: [
        'src/**/*.d.ts',
        'src/**/*.{test,spec}.ts',
        'src/**/*.stories.ts',
        'src/**/index.ts',
        'src/plugins/**',
        // Test helpers: setup and the Playwright helpers the visual tests import
        'src/test/**',
      ],
      thresholds: {
        100: true,
      },
    },
  },
})
