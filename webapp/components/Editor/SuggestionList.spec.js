import { mount } from '@vue/test-utils'
import SuggestionList from './SuggestionList'

const localVue = global.localVue

describe('SuggestionList.vue', () => {
  const peter = { id: 'u1', slug: 'peter-lustig', name: 'Peter Lustig', relation: 'participant' }
  const jenny = { id: 'u2', slug: 'jenny-rostock', name: 'Jenny Rostock', relation: 'following' }
  const bob = { id: 'u3', slug: 'bob', name: 'Bob der Baumeister', relation: 'following' }

  const Wrapper = (propsData) =>
    mount(SuggestionList, {
      localVue,
      propsData: {
        suggestionType: 'mention',
        filteredItems: [],
        query: '',
        navigatedItemIndex: 0,
        selectItem: jest.fn(),
        dismiss: jest.fn(),
        ...propsData,
      },
      mocks: { $t: (key) => key },
      // The row itself is what is under test here, not UserAvatar's dropdown machinery.
      stubs: {
        UserAvatar: { props: ['user'], template: '<span>{{ user.name }} @{{ user.slug }}</span>' },
      },
    })

  const entries = (wrapper) => wrapper.find('.suggestion-list__entries').element
  const rows = (wrapper) => wrapper.findAll('li').wrappers.map((li) => li.text())

  describe('the foot that keeps the typed text as text', () => {
    const foot = (wrapper) => wrapper.find('[data-test="suggestion-keep-as-text"]')

    it.each(['mention', 'hashtag'])('is there below the entries for %s', (suggestionType) => {
      const wrapper = Wrapper({ suggestionType, filteredItems: [peter, jenny] })
      expect(foot(wrapper).text()).toBe('editor.suggestions.keepAsText')
      // Outside of the scrolling entries: it stays in view however long the list is.
      expect(
        wrapper.find('.suggestion-list__entries').element.contains(foot(wrapper).element),
      ).toBe(false)
    })

    it('keeps the text when it is clicked', async () => {
      const dismiss = jest.fn()
      const wrapper = Wrapper({ filteredItems: [peter], dismiss })
      await foot(wrapper).trigger('click')
      expect(dismiss).toHaveBeenCalledTimes(1)
    })

    it('is highlighted one past the last entry, and not at the start', async () => {
      const wrapper = Wrapper({ filteredItems: [peter, jenny], navigatedItemIndex: 0 })
      expect(foot(wrapper).classes()).not.toContain('is-selected')
      await wrapper.setProps({ navigatedItemIndex: 2 })
      expect(foot(wrapper).classes()).toContain('is-selected')
      expect(wrapper.find('.suggestion-list__entries .is-selected').exists()).toBe(false)
    })

    it('is not highlighted when there are no entries', () => {
      const wrapper = Wrapper({ query: 'xyz', filteredItems: [] })
      expect(foot(wrapper).classes()).not.toContain('is-selected')
    })
  })

  describe('while the first entries are on their way', () => {
    beforeEach(() => jest.useFakeTimers())
    afterEach(() => jest.useRealTimers())

    it.each(['mention', 'hashtag'])('shows nothing at first for %s', async (suggestionType) => {
      const wrapper = Wrapper({ suggestionType, query: 'pe', loading: true })
      expect(wrapper.find('.suggestion-list__loading').exists()).toBe(false)
      expect(wrapper.vm.showSuggestions).toBe(false)
    })

    it.each(['mention', 'hashtag'])('shows a spinner after a short wait for %s', async (type) => {
      const wrapper = Wrapper({ suggestionType: type, query: 'pe', loading: true })
      jest.advanceTimersByTime(300)
      await wrapper.vm.$nextTick()

      expect(wrapper.find('.suggestion-list__loading').exists()).toBe(true)
      expect(wrapper.find('.suggestion-list__loading').text()).toBe('client-only.loading')
      expect(wrapper.vm.showSuggestions).toBe(true)
    })

    it('tells the editor when the list has something to show', async () => {
      const wrapper = Wrapper({ query: 'pe', loading: true })
      jest.advanceTimersByTime(300)
      await wrapper.vm.$nextTick()
      await wrapper.vm.$nextTick()

      const told = wrapper.emitted().visibility
      expect(told[told.length - 1]).toEqual([true])
    })

    it.each([
      ['mention', '16rem'],
      ['hashtag', '11rem'],
    ])('gives the waiting box a starting width for %s', async (type, width) => {
      const wrapper = Wrapper({ suggestionType: type, query: 'pe', loading: true })
      jest.advanceTimersByTime(300)
      await wrapper.vm.$nextTick()

      expect(wrapper.element.style.minWidth).toBe(width)
    })

    it('gives it the width the entries had last time', async () => {
      const wrapper = Wrapper({ query: 'pe', filteredItems: [peter] })
      Object.defineProperty(wrapper.element, 'offsetWidth', { value: 321, configurable: true })
      await wrapper.setProps({ query: 'pet' })
      await wrapper.setProps({ filteredItems: [], loading: true })
      jest.advanceTimersByTime(300)
      await wrapper.vm.$nextTick()

      expect(wrapper.element.style.minWidth).toBe('321px')
    })

    it('shows no spinner when the answer was quick', async () => {
      const wrapper = Wrapper({ query: 'pe', loading: true })
      jest.advanceTimersByTime(100)
      await wrapper.setProps({ loading: false, filteredItems: [peter] })
      jest.advanceTimersByTime(300)
      await wrapper.vm.$nextTick()

      expect(wrapper.find('.suggestion-list__loading').exists()).toBe(false)
    })

    it('keeps the entries that fit and shows no spinner while more are loaded', async () => {
      const wrapper = Wrapper({ query: 'pe', loading: true, filteredItems: [peter] })
      jest.advanceTimersByTime(300)
      await wrapper.vm.$nextTick()

      expect(wrapper.find('.suggestion-list__loading').exists()).toBe(false)
    })
  })

  describe('mentions', () => {
    it('puts a heading before the first user of each relation', () => {
      const wrapper = Wrapper({ filteredItems: [peter, jenny, bob] })
      expect(rows(wrapper)).toEqual([
        'editor.mention.relation.participant',
        'Peter Lustig @peter-lustig',
        'editor.mention.relation.following',
        'Jenny Rostock @jenny-rostock',
        'Bob der Baumeister @bob',
      ])
    })

    it('makes headings non-selectable hints', () => {
      const wrapper = Wrapper({ filteredItems: [peter] })
      expect(wrapper.findAll('li').at(0).classes()).toContain('hint')
      expect(wrapper.findAll('li').at(1).classes()).not.toContain('hint')
    })

    // The index counts users only, so arrow keys never land on a heading.
    it('highlights by position among the users, not among the rows', () => {
      const wrapper = Wrapper({ filteredItems: [peter, jenny], navigatedItemIndex: 1 })
      const selected = wrapper.find('.is-selected')
      expect(selected.text()).toBe('Jenny Rostock @jenny-rostock')
    })

    it('selects the clicked user', async () => {
      const selectItem = jest.fn()
      const wrapper = Wrapper({ filteredItems: [peter, jenny], selectItem })
      await wrapper.findAll('li').at(3).trigger('click')
      expect(selectItem).toHaveBeenCalledWith(jenny)
    })

    describe('scrolling', () => {
      // jsdom has no layout: the rows get the geometry the scrolling is computed from.
      const layout = (wrapper, { height, rowHeight }) => {
        Object.defineProperty(entries(wrapper), 'clientHeight', { value: height })
        wrapper.findAll('li').wrappers.forEach((li, position) => {
          Object.defineProperty(li.element, 'offsetTop', { value: position * rowHeight })
          Object.defineProperty(li.element, 'offsetHeight', { value: rowHeight })
        })
      }

      // The highlighted entry stays clear of the fading edges (56px), not merely inside the list.
      it('follows the highlight down and back up', async () => {
        const wrapper = Wrapper({ filteredItems: [peter, jenny, bob] })
        // Rows: heading, peter, heading, jenny, bob — 50px each, 200px visible.
        layout(wrapper, { height: 200, rowHeight: 50 })

        // bob ends at 250: 250 + 56 - 200.
        await wrapper.setProps({ navigatedItemIndex: 2 })
        await wrapper.vm.$nextTick()
        expect(entries(wrapper).scrollTop).toBe(106)

        // jenny starts at 150, inside the top fade (106 + 56): 150 - 56.
        await wrapper.setProps({ navigatedItemIndex: 1 })
        await wrapper.vm.$nextTick()
        expect(entries(wrapper).scrollTop).toBe(94)

        // The first entry scrolls all the way up, heading included.
        await wrapper.setProps({ navigatedItemIndex: 0 })
        await wrapper.vm.$nextTick()
        expect(entries(wrapper).scrollTop).toBe(0)
      })
    })

    // Like the follower lists: an edge fades out only while the list goes on beyond it.
    describe('fading edges', () => {
      const mask = (top, bottom) =>
        `linear-gradient(to bottom, transparent, black ${top}, black calc(100% - ${bottom}), transparent)`
      const scrollTo = async (wrapper, scrollTop) => {
        entries(wrapper).scrollTop = scrollTop
        await wrapper.find('.suggestion-list__entries').trigger('scroll')
      }
      let wrapper

      beforeEach(() => {
        wrapper = Wrapper({ filteredItems: [peter, jenny, bob] })
        Object.defineProperty(entries(wrapper), 'clientHeight', { value: 100 })
        Object.defineProperty(entries(wrapper), 'scrollHeight', { value: 250 })
      })

      it('fades the bottom at the top of the list', async () => {
        await scrollTo(wrapper, 0)
        expect(wrapper.vm.scrollMaskStyle.maskImage).toBe(mask('0px', '56px'))
      })

      it('fades both edges in the middle', async () => {
        await scrollTo(wrapper, 50)
        expect(wrapper.vm.scrollMaskStyle.maskImage).toBe(mask('56px', '56px'))
      })

      it('fades the top at the end of the list', async () => {
        await scrollTo(wrapper, 150)
        expect(wrapper.vm.scrollMaskStyle.maskImage).toBe(mask('56px', '0px'))
      })

      it('fades nothing when everything fits', async () => {
        const short = Wrapper({ filteredItems: [peter] })
        Object.defineProperty(short.element, 'clientHeight', { value: 100 })
        Object.defineProperty(short.element, 'scrollHeight', { value: 100 })
        await scrollTo(short, 0)
        expect(short.vm.scrollMaskStyle.maskImage).toBe(mask('0px', '0px'))
      })
    })

    // Pressing the mouse on the list must not blur the editor: that would hide the list before
    // the click on an entry lands.
    it('keeps the focus where it is when the mouse is pressed on the list', () => {
      const wrapper = Wrapper({ filteredItems: [peter] })
      const mousedown = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      wrapper.findAll('li').at(1).element.dispatchEvent(mousedown)
      expect(mousedown.defaultPrevented).toBe(true)
    })

    it('shows no heading for users without a relation', () => {
      const wrapper = Wrapper({ filteredItems: [{ id: 'u9', slug: 'nobody', name: 'Nobody' }] })
      expect(rows(wrapper)).toEqual(['Nobody @nobody'])
    })

    it('says so when nobody matches', () => {
      const wrapper = Wrapper({ query: 'xyz' })
      expect(rows(wrapper)).toEqual(['editor.mention.noUsersFound'])
    })

    it('does not say so while suggestions are still loading', () => {
      const wrapper = Wrapper({ query: 'xyz', loading: true })
      expect(rows(wrapper)).toEqual([])
      expect(wrapper.element.style.display).toBe('none')
    })
  })

  describe('hashtags', () => {
    const frieden = { id: 'Frieden', relation: 'usedByMe' }
    const freiheit = { id: 'Freiheit', relation: 'popular' }
    const frei = { id: 'Frei', relation: 'popular' }
    const hashtags = (propsData) => Wrapper({ suggestionType: 'hashtag', ...propsData })

    it('puts a heading before the first tag of each relation', () => {
      const wrapper = hashtags({ filteredItems: [frieden, freiheit, frei], query: 'Fr' })
      expect(rows(wrapper)).toEqual([
        'editor.hashtag.relation.usedByMe',
        '#Frieden',
        'editor.hashtag.relation.popular',
        '#Freiheit',
        '#Frei',
      ])
    })

    // The typed tag arrives as an entry (see withNewHashtag), so the arrow keys reach it.
    it('lists the entry for a new tag under its own heading and lets it be highlighted', () => {
      const wrapper = hashtags({
        filteredItems: [frieden, { id: 'Fr', relation: 'new' }],
        query: 'Fr',
        navigatedItemIndex: 1,
      })
      expect(rows(wrapper)).toEqual([
        'editor.hashtag.relation.usedByMe',
        '#Frieden',
        'editor.hashtag.addHashtag',
        '#Fr',
      ])
      expect(wrapper.find('.is-selected').text()).toBe('#Fr')
    })

    it('asks for a letter while nothing is typed', () => {
      const wrapper = hashtags({ filteredItems: [frieden], query: '' })
      expect(rows(wrapper)).toEqual([
        'editor.hashtag.relation.usedByMe',
        '#Frieden',
        'editor.hashtag.addLetter',
      ])
    })

    it('lists tags without a relation without headings', () => {
      const wrapper = hashtags({ filteredItems: [{ id: 'Frieden' }], query: 'Frieden' })
      expect(rows(wrapper)).toEqual(['#Frieden'])
    })
  })
})
