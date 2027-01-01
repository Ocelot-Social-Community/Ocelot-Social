// The endless list of notifications, against vue-apollo and a server with more than one page.
import { createLocalVue, shallowMount } from '@vue/test-utils'
import { ApolloClient } from 'apollo-client'
import { InMemoryCache } from 'apollo-cache-inmemory'
import { ApolloLink, Observable } from 'apollo-link'
import VueApollo from 'vue-apollo'
import NotificationsPage from './index.vue'
import NotificationsTable from '~/components/NotificationsTable/NotificationsTable'
import PostListMore from '~/components/PostList/PostListMore'

// Cut down to what the list needs: whole notifications would need every field of the real query.
jest.mock('~/graphql/User', () => {
  const gql = jest.requireActual('graphql-tag')
  const query = gql`
    query Notifications($read: Boolean, $orderBy: NotificationOrdering, $first: Int, $offset: Int) {
      notifications(read: $read, orderBy: $orderBy, first: $first, offset: $offset) {
        id
        read
        from {
          id
        }
      }
    }
  `
  const markOne = (name) => gql`
    mutation ($id: ID!) {
      ${name}(id: $id) {
        id
        read
      }
    }
  `
  const markAsRead = markOne('markAsRead')
  const markAsUnread = markOne('markAsUnread')
  const markAll = gql`
    mutation {
      markAllAsRead {
        id
        read
      }
    }
  `
  return {
    notificationQuery: () => query,
    markAsReadMutation: () => markAsRead,
    markAsUnreadMutation: () => markAsUnread,
    markAllAsReadMutation: () => markAll,
  }
})

const localVue = createLocalVue()
localVue.use(VueApollo)

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const ids = (from, to) => Array.from({ length: to - from }, (_, i) => `n${from + i}`)
const clientOnly = {
  render(h) {
    return h('div', this.$slots.default)
  },
}

describe('notifications page, endless', () => {
  let wrapper, server, asked, failNext

  const respond = ({ query, variables }) => {
    const field = query.definitions[0].selectionSet.selections[0].name.value
    const typed = ({ from, ...notification }) => ({
      __typename: 'NOTIFIED',
      ...notification,
      from: { __typename: 'Post', id: from },
    })
    if (field === 'notifications') {
      const { read = null, offset = 0, first = Infinity } = variables
      asked.push({ read, offset, first })
      const all = server.filter((notification) => read === null || notification.read === read)
      return { notifications: all.slice(offset, offset + first).map(typed) }
    }
    const marked = server.filter(({ from }) => field === 'markAllAsRead' || from === variables.id)
    marked.forEach((notification) => (notification.read = field !== 'markAsUnread'))
    return { [field]: field === 'markAllAsRead' ? marked.map(typed) : typed(marked[0]) }
  }

  const Wrapper = (page = NotificationsPage) => {
    const link = new ApolloLink(
      (operation) =>
        new Observable((observer) => {
          const fail = failNext
          failNext = false
          if (fail) return observer.error(new Error('offline'))
          observer.next({ data: respond(operation) })
          observer.complete()
        }),
    )
    return shallowMount(page, {
      localVue,
      apolloProvider: new VueApollo({
        defaultClient: new ApolloClient({ link, cache: new InMemoryCache() }),
      }),
      mocks: { $t: (key) => key, $toast: { error: jest.fn() } },
      stubs: { 'client-only': clientOnly, OsCard: clientOnly },
    })
  }

  beforeEach(() => {
    asked = []
    failNext = false
    server = ids(0, 30).map((id) => ({ id, read: false, from: id }))
    window.scrollTo = jest.fn()
    window.history.replaceState({ key: 'list' }, '')
    wrapper = Wrapper()
  })

  afterEach(() => wrapper.destroy())

  const shown = () => wrapper.vm.notifications.map(({ id }) => id)
  const loader = () => wrapper.findComponent(PostListMore)
  const table = () => wrapper.findComponent(NotificationsTable)
  const more = async () => {
    const $state = { loaded: jest.fn(), complete: jest.fn(), error: jest.fn() }
    loader().vm.$emit('infinite', $state)
    await settle()
    return $state
  }
  const filter = async (value) => {
    wrapper.vm.filter(wrapper.vm.filterOptions.find((option) => option.value === value))
    await settle()
  }

  it('does not say "no notifications" before the answer is there', async () => {
    wrapper.destroy()
    wrapper = Wrapper()
    expect(table().exists()).toBe(false)
    expect(loader().exists()).toBe(true)
    await settle()
    expect(table().exists()).toBe(true)
  })

  it('says so when there are none', async () => {
    server = []
    await settle()
    wrapper.destroy()
    wrapper = Wrapper()
    await settle()
    expect(table().exists()).toBe(true)
    expect(loader().exists()).toBe(false)
  })

  describe('with its first page', () => {
    beforeEach(settle)

    it('appends page after page, up to the end', async () => {
      expect(shown()).toEqual(ids(0, 12))
      await more()
      expect(shown()).toEqual(ids(0, 24))
      await more()
      expect(shown()).toEqual(ids(0, 30))
      expect(loader().exists()).toBe(false)
    })

    it('keeps the loaded pages when a notification is toggled, and shows the change', async () => {
      await more()
      await wrapper.vm.toggleNotificationRead({ resourceId: 'n20', read: false })
      await settle()
      expect(shown()).toEqual(ids(0, 24))
      expect(wrapper.vm.notifications[20].read).toBe(true)
    })

    it('shows the change in all notifications about the same group', async () => {
      server[3].from = server[7].from = 'group'
      await wrapper.vm.refetchList()
      await wrapper.vm.toggleNotificationRead({ resourceId: 'group', read: false })
      const read = wrapper.vm.notifications.filter((notification) => notification.read)
      expect(read.map(({ id }) => id)).toEqual(['n3', 'n7'])
    })

    it('starts a filtered list anew', async () => {
      await more()
      server.slice(0, 5).forEach((notification) => (notification.read = true))
      await filter(true)
      expect(shown()).toEqual(ids(0, 5))
      expect(wrapper.vm.selected).toBe('notifications.filterLabel.read')
      expect(loader().exists()).toBe(false)
    })

    it('leaves the list alone when the same filter is chosen again', async () => {
      await more()
      await filter(null)
      expect(shown()).toEqual(ids(0, 24))
    })

    it('skips none of the unread ones after some were read', async () => {
      await filter(false)
      await wrapper.vm.toggleNotificationRead({ resourceId: 'n1', read: false })
      await wrapper.vm.markNotificationAsRead('n2')
      await more()
      // Both stay in sight, to be undone; the next page goes on where the list ended.
      expect(shown()).toEqual(ids(0, 24))
      expect(asked[asked.length - 1]).toEqual({ read: false, offset: 10, first: 12 })
    })

    it('asks for a failed page again, also after some were read', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
      await filter(false)
      await wrapper.vm.markNotificationAsRead('n2')
      failNext = true
      const $state = await more()
      expect($state.error).toHaveBeenCalled()
      await more()
      expect(shown()).toEqual(ids(0, 24))
      warn.mockRestore()
    })

    it('reads the list anew when all are marked as read', async () => {
      await filter(false)
      await wrapper.vm.markAllAsRead()
      await settle()
      expect(shown()).toEqual([])
      expect(table().exists()).toBe(true)
    })

    it('shows the list again when marking all changed nothing in it', async () => {
      await wrapper.vm.markAllAsRead()
      await wrapper.vm.markAllAsRead()
      await settle()
      expect(shown()).toEqual(ids(0, 12))
    })

    it('leaves the list of a filter chosen meanwhile alone', async () => {
      const refetching = wrapper.vm.refetchList()
      await filter(true)
      await refetching
      expect(shown()).toEqual([])
    })

    it('offers to try again when the list could not be read anew', async () => {
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})
      failNext = true
      wrapper.vm.refetchList()
      const $state = await more()
      expect($state.error).toHaveBeenCalled()
      expect(wrapper.vm.$toast.error).toHaveBeenCalled()
      // The first page again, and the one the loader asked for after it.
      await more()
      expect(shown()).toEqual(ids(0, 24))
      consoleError.mockRestore()
    })
  })

  describe('left for a notification', () => {
    const { beforeRouteLeave } = NotificationsPage
    const leave = () => {
      const next = jest.fn()
      beforeRouteLeave.call(wrapper.vm, {}, {}, next)
      expect(next).toHaveBeenCalledWith()
      wrapper.destroy()
    }
    // A page opened by navigation: its root is mounted already.
    const comeBack = async () => {
      const data = () => NotificationsPage.data.call({ $root: { _isMounted: true } })
      wrapper = Wrapper({ ...NotificationsPage, data })
      await settle()
    }

    beforeEach(async () => {
      await settle()
      await filter(false)
      await more()
      window.pageYOffset = 900
      leave()
      asked = []
    })

    it('is back where it was: its filter, its pages in one request, its scroll', async () => {
      await comeBack()
      expect(asked).toEqual([{ read: false, offset: 0, first: 24 }])
      expect(shown()).toEqual(ids(0, 24))
      expect(window.scrollTo).toHaveBeenCalledTimes(1)
      expect(window.scrollTo).toHaveBeenCalledWith(0, 900)
      await more()
      expect(shown()).toEqual(ids(0, 30))
      expect(window.scrollTo).toHaveBeenCalledTimes(1)
    })

    it('starts anew when it is opened by a link', async () => {
      window.history.pushState({ key: 'another' }, '')
      await comeBack()
      expect(asked).toEqual([{ read: null, offset: 0, first: 12 }])
      expect(window.scrollTo).not.toHaveBeenCalled()
    })
  })
})
