import EventHandler from './eventHandler'

const [plugin] = new EventHandler().plugins
const transform = (html) => plugin.props.transformPastedHTML(html)

const hashtag = (id) =>
  `<a class="hashtag" href="/?hashtag=${id}" data-hashtag-id="${id}">#${id}</a>`

describe('EventHandler', () => {
  describe('transformPastedHTML', () => {
    it('removes a tag with nothing but space in it', () => {
      expect(transform('<p>one</p><p> </p><p>two</p>')).toBe('<p>one</p><p>two</p>')
    })

    describe('a pasted mention', () => {
      const mention = (slug) =>
        `<a class="mention" href="/profile/u1" data-mention-id="u1" target="_blank">@${slug}</a>`

      it('becomes its text', () => {
        expect(transform(`<p>Hi ${mention('peter-lustig')}, hello ${mention('jenny')}</p>`)).toBe(
          '<p>Hi @peter-lustig, hello @jenny</p>',
        )
      })

      it('becomes its text when the post view made a plain link of it', () => {
        const html =
          '<p><a href="/profile/u1" target="_blank" rel="noopener noreferrer nofollow">@peter</a> and <a href="https://example.org/profile/u2">@jenny</a></p>'
        expect(transform(html)).toBe('<p>@peter and @jenny</p>')
      })

      it('leaves a link to a profile without an "@" alone', () => {
        const html = '<p><a href="/profile/u1">Peter</a></p>'
        expect(transform(html)).toBe(html)
      })

      it('leaves a link with an "@" that is no profile alone', () => {
        const html = '<p><a href="https://example.org/">@example</a></p>'
        expect(transform(html)).toBe(html)
      })
    })

    describe('two hashtag links that touch (Safari leaves out the space between them)', () => {
      it('puts the space back', () => {
        expect(transform(`<p>${hashtag('a')}${hashtag('b')}${hashtag('c')}</p>`)).toBe(
          `<p>${hashtag('a')} ${hashtag('b')} ${hashtag('c')}</p>`,
        )
      })

      it('leaves the space that is there alone', () => {
        const html = `<p>${hashtag('a')} ${hashtag('b')}<span class="Apple-converted-space"> </span>${hashtag('c')}</p>`
        expect(transform(html)).toBe(html)
      })

      it('leaves a hashtag next to a plain link alone', () => {
        const html = `<p>${hashtag('a')}<a href="https://ocelot.social">link</a></p>`
        expect(transform(html)).toBe(html)
      })
    })
  })
})
