/**
 * Warns in development about a component used without a text it needs in this configuration
 * (a dialog without title or label, a semantic spinner without label). Silent in production: the
 * app's bundler replaces `process.env.NODE_ENV`, as for Vue's own warnings.
 */
export function devWarn(component: string, message: string): void {
  // eslint-disable-next-line n/no-process-env -- replaced by the app's bundler, as in Vue itself
  if (process.env.NODE_ENV !== 'production') {
    // eslint-disable-next-line no-console -- a development warning is the point
    console.warn(`[@ocelot-social/ui] ${component}: ${message}`)
  }
}
