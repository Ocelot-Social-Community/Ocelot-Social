// The endless list of groups, against vue-apollo and a server with more than one page.
import { createLocalVue, shallowMount } from '@vue/test-utils'
import { ApolloClient } from 'apollo-client'
import { InMemoryCache } from 'apollo-cache-inmemory'
import { ApolloLink, Observable } from 'apollo-link'
import VueApollo from 'vue-apollo'
import GroupsPage from './index.vue'
import GroupList from '~/components/Group/GroupList'
import PostListMore from '~/components/PostList/PostListMore'

// Cut down to what the list needs: whole groups would need every field of the real query.
jest.mock('~/graphql/groups.js', () => {
  const gql = jest.requireActual('graphql-tag')
  return {
    groupQuery: () => gql`
      query ($isMember: Boolean, $first: Int, $offset: Int) {
        Group(isMember: $isMember, first: $first, offset: $offset) {
          id
        }
      }
    `,
    groupCountQuery: () => gql`
      query ($isMember: Boolean) {
        GroupCount(isMember: $isMember)
      }
    `,
  }
})

const localVue = createLocalVue()
localVue.use(VueApollo)
localVue.directive('os-tooltip', {})

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const ids = (prefix, count) => Array.from({ length: count }, (_, i) => `${prefix}${i}`)

describe('groups page, endless', () => {
  let wrapper, mine, all, asked, failNext

  const respond = ({ query, variables: { isMember = false, first, offset } }) => {
    const groups = isMember ? mine : all
    const field = query.definitions[0].selectionSet.selections[0].name.value
    if (field === 'GroupCount') return { GroupCount: groups.length }
    asked.push({ isMember, offset, first })
    return {
      Group: groups.slice(offset, offset + first).map((id) => ({ __typename: 'Group', id })),
    }
  }

  beforeEach(async () => {
    asked = []
    failNext = false
    mine = ids('mine', 15)
    all = ids('all', 30)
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
    wrapper = shallowMount(GroupsPage, {
      localVue,
      apolloProvider: new VueApollo({
        defaultClient: new ApolloClient({ link, cache: new InMemoryCache() }),
      }),
      mocks: { $t: (key) => key, $toast: { error: jest.fn() } },
      stubs: {
        'client-only': {
          render(h) {
            return h('div', this.$slots.default)
          },
        },
      },
    })
    await settle()
  })

  afterEach(() => wrapper.destroy())

  const shown = () =>
    wrapper
      .findComponent(GroupList)
      .props('groups')
      .map(({ id }) => id)
  const loader = () => wrapper.findComponent(PostListMore)
  const more = async () => {
    const $state = { loaded: jest.fn(), complete: jest.fn(), error: jest.fn() }
    loader().vm.$emit('infinite', $state)
    await settle()
    return $state
  }
  const switchTab = async (tab) => {
    wrapper.vm.handleTab(tab)
    await settle()
  }

  it('appends page after page, up to the end', async () => {
    expect(shown()).toEqual(ids('mine', 12))
    await more()
    expect(shown()).toEqual(ids('mine', 15))
    expect(loader().exists()).toBe(false)
  })

  it('starts anew on the other tab, and pages through that one', async () => {
    await more()
    await switchTab('allGroups')
    expect(shown()).toEqual(ids('all', 12))
    await more()
    expect(shown()).toEqual(ids('all', 24))
    expect(asked[asked.length - 1]).toEqual({ isMember: false, offset: 12, first: 12 })
  })

  it('is complete again after a visit to the other tab', async () => {
    await switchTab('allGroups')
    await switchTab('myGroups')
    expect(shown()).toEqual(ids('mine', 12))
    await more()
    expect(shown()).toEqual(ids('mine', 15))
  })

  it('leaves the list alone when its own tab is chosen', async () => {
    await more()
    await switchTab('myGroups')
    expect(shown()).toEqual(ids('mine', 15))
  })

  it('asks for a failed page again', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    failNext = true
    const $state = await more()
    expect($state.error).toHaveBeenCalled()
    expect(shown()).toEqual(ids('mine', 12))
    await more()
    expect(shown()).toEqual(ids('mine', 15))
    warn.mockRestore()
  })

  it('offers to try again when the first groups of a tab could not be read', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})
    failNext = true
    wrapper.vm.handleTab('allGroups')
    await wrapper.vm.$nextTick()
    const $state = await more()
    expect($state.error).toHaveBeenCalled()
    expect(wrapper.vm.$toast.error).toHaveBeenCalled()
    // The first page again, and the one the loader asked for after it.
    await more()
    expect(shown()).toEqual(ids('all', 24))
    consoleError.mockRestore()
  })
})
