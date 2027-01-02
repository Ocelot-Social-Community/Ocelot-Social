import { resolve } from 'node:path'

import type { StorybookConfig } from '@storybook/vue3-vite'

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.@(js|jsx|mjs|ts|tsx)'],
  // The autodocs page every story file asks for with `tags: ['autodocs']`: since Storybook 9
  // docs are an addon, and without it the tag does nothing.
  addons: ['@storybook/addon-docs'],
  core: {
    disableTelemetry: true,
    // The development container starts Storybook with `--host 0.0.0.0` (see the Dockerfile), which
    // turns the host check (DNS rebinding protection) off when this list is empty. `localhost` and
    // IP addresses always pass; this keeps the check on and also allows the compose service name.
    allowedHosts: ['ui'],
  },
  framework: {
    name: '@storybook/vue3-vite',
    options: {},
  },
  viteFinal(viteConfig) {
    // Remove plugins that are only needed for library build
    viteConfig.plugins = viteConfig.plugins?.filter((plugin) => {
      const name = plugin && 'name' in plugin ? plugin.name : ''
      return name !== 'vite:dts' && name !== 'build-css'
    })

    // Remove library build config
    if (viteConfig.build) {
      delete viteConfig.build.lib
      delete viteConfig.build.rollupOptions
    }

    // The webapp's tokens and fonts of the ocelot.social scheme (see colour-schemes.ts) lie outside
    // this package; the development server hands out only what is allowed here.
    const repo = resolve(import.meta.dirname, '../../..')
    viteConfig.server = {
      ...viteConfig.server,
      fs: {
        ...viteConfig.server?.fs,
        allow: [
          ...(viteConfig.server?.fs?.allow ?? []),
          resolve(import.meta.dirname, '..'),
          resolve(repo, 'webapp/assets/css'),
          resolve(repo, 'webapp/static/fonts'),
        ],
      },
    }

    return viteConfig
  },
}

export default config
