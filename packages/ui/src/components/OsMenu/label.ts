/** What an entry is called without a `nameParser`: its `label`, or else its `name`. */
export const defaultLabel = (route: Record<string, unknown> | null | undefined): string =>
  ((route?.label ?? route?.name) as string | undefined) ?? ''
