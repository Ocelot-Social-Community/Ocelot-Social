import Filters from '~/plugins/vue-filters'

const { removeLinks, truncateStr } = Filters({ app: {} }).$filters

describe('removeLinks', () => {
  it('returns an empty string for missing content', () => {
    expect(removeLinks(undefined)).toBe('')
    expect(removeLinks('')).toBe('')
  })

  it('unwraps a single link but keeps its text', () => {
    expect(removeLinks('<p>Read the <a href="https://ocelot.social">handbook</a>.</p>')).toBe(
      '<p>Read the handbook.</p>',
    )
  })

  it('keeps the text between two links', () => {
    expect(
      removeLinks(
        '<p>Read the <a href="https://ocelot.social">handbook</a> and the <a href="https://example.org">FAQ</a>.</p>',
      ),
    ).toBe('<p>Read the handbook and the FAQ.</p>')
  })

  it('unwraps an empty link', () => {
    expect(removeLinks('<p>a<a href="https://example.org"></a>b</p>')).toBe('<p>ab</p>')
  })

  it('unwraps links spanning several lines', () => {
    expect(removeLinks('<a\n  href="https://example.org"\n>FAQ</a>')).toBe('FAQ')
  })

  // An attribute value may contain `>`. Matching the tag as "anything up to the next
  // `>`" ends it inside the quotes and spills the rest of the attribute into the text.
  // sanitize-html escapes these before they are stored, so this is about not depending
  // on that — the filter is handed content from wherever its caller got it.
  it.each([
    ['double-quoted', '<a title="A > B">FAQ</a>'],
    ['single-quoted', "<a href='https://example.org/?a=1>2'>FAQ</a>"],
    ['in the href', '<a href="https://example.org/?a=1>2">FAQ</a>'],
  ])('unwraps a link with %s attributes containing ">"', (_case, html) => {
    expect(removeLinks(html)).toBe('FAQ')
  })

  it('discards content that is only linebreaks', () => {
    expect(removeLinks('<br><br>')).toBe('')
  })
})

describe('truncateStr', () => {
  it('returns an empty string for a missing value', () => {
    expect(truncateStr(undefined, 5)).toBe('')
    expect(truncateStr('', 5)).toBe('')
  })

  it('returns the value unchanged without a positive length or when it fits', () => {
    expect(truncateStr('Tom & Jerry')).toBe('Tom & Jerry')
    expect(truncateStr('Tom & Jerry', 11)).toBe('Tom & Jerry')
  })

  it('cuts the plain text, markup and entities included, and adds an ellipsis', () => {
    expect(truncateStr('<i class="x">Tom</i> &amp; Jerry', 13)).toBe('<i class="x">…')
    expect(truncateStr('Tom &amp; Jerry', 6)).toBe('Tom &a…')
  })

  it('never splits an emoji at the boundary', () => {
    // '😀' is two UTF-16 code units; a code-unit cut at 3 would keep a lone high surrogate
    expect(truncateStr('ab😀cd', 3)).toBe('ab😀…')
    expect(truncateStr('ab😀cd', 2)).toBe('ab…')
  })

  it('keeps composed emoji whole', () => {
    // family (ZWJ sequence), flag (regional indicators), thumbs up with skin tone
    expect(truncateStr('a👨‍👩‍👧b', 2)).toBe('a👨‍👩‍👧…')
    expect(truncateStr('a🇩🇪b', 2)).toBe('a🇩🇪…')
    expect(truncateStr('a👍🏽b', 2)).toBe('a👍🏽…')
  })
})

describe('date and dateTime', () => {
  const filtersIn = (code) => Filters({ app: { $i18n: { locale: () => code } } }).$filters
  const createdAt = new Date(2026, 9, 19, 16, 0)

  it('return an empty string for a missing value', () => {
    const { date, dateTime } = filtersIn('de')
    expect(date(null)).toBe('')
    expect(dateTime(undefined)).toBe('')
  })

  it('write the date in the locale of the user', () => {
    expect(filtersIn('de').date(createdAt)).toBe('19.10.2026')
    expect(filtersIn('en').date(createdAt)).toBe('Oct 19, 2026')
  })

  it('add the time with dateTime', () => {
    expect(filtersIn('de').dateTime(createdAt)).toBe('19.10.2026, 16:00')
  })

  it('take a preset name', () => {
    expect(filtersIn('de').date(createdAt, 'monthYear')).toBe('Oktober 2026')
    expect(filtersIn('en').date(createdAt, 'numericDate')).toBe('10/19/2026')
  })

  it('fall back to en-US without a known locale', () => {
    expect(Filters({ app: {} }).$filters.date(createdAt)).toBe('Oct 19, 2026')
  })
})
