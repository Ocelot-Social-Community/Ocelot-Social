import { mount } from '@vue/test-utils'

import PermissionMatrix from './PermissionMatrix.vue'

const localVue = global.localVue

const PERMISSIONS = [
  { key: 'post.create', group: 'content', description: 'Create posts.' },
  { key: 'comment.create', group: 'content', description: 'Comment on posts.' },
  { key: 'badge.manage', group: 'moderation', description: 'Grant badges.', available: false },
]

describe('PermissionMatrix', () => {
  const Wrapper = (propsData = {}) =>
    mount(PermissionMatrix, {
      localVue,
      propsData: { permissions: PERMISSIONS, granted: ['post.create'], ...propsData },
    })

  it('groups the catalog by its own group field, in declaration order', () => {
    const wrapper = Wrapper()

    expect(
      wrapper.findAll('.perm-group .os-fieldset__legend').wrappers.map((t) => t.text()),
    ).toEqual(['content', 'moderation'])
  })

  it('ticks what the role holds and nothing else', () => {
    const wrapper = Wrapper()

    expect(wrapper.find('[data-test="perm-post.create"]').element.checked).toBe(true)
    expect(wrapper.find('[data-test="perm-comment.create"]').element.checked).toBe(false)
  })

  it('reports a toggle with the key and the new state', async () => {
    const wrapper = Wrapper()

    const checkbox = wrapper.find('[data-test="perm-comment.create"]')
    checkbox.element.checked = true
    await checkbox.trigger('change')

    expect(wrapper.emitted('toggle')).toEqual([['comment.create', true]])
  })

  it('marks the difference a caller hands it', () => {
    const wrapper = Wrapper({ diff: { 'post.create': 'removed', 'comment.create': 'added' } })

    const classesOf = (key) =>
      wrapper.find(`[data-test="perm-${key}"]`).element.closest('label').className

    expect(classesOf('post.create')).toContain('perm-row--removed')
    expect(classesOf('comment.create')).toContain('perm-row--added')
  })

  it('disables a row the caller refuses, with its reason and its note', () => {
    // The gate case: granting an unavailable right has no effect, so the row says so rather
    // than letting somebody tick something inert.
    const wrapper = Wrapper({
      disabledFor: (permission) => permission.available === false,
      hintFor: (permission) => (permission.available === false ? 'Not configured' : null),
      noteFor: (permission) => (permission.available === false ? 'Not configured' : null),
    })

    const row = wrapper.find('[data-test="perm-badge.manage"]')

    expect(row.attributes('disabled')).toBeDefined()
    expect(row.element.closest('label').getAttribute('title')).toBe('Not configured')
    expect(wrapper.find('.perm-row__note').text()).toContain('Not configured')
  })

  it('takes the page`s wording for groups and descriptions', () => {
    const wrapper = Wrapper({
      groupLabel: (name) => `GROUP:${name}`,
      descriptionFor: (permission) => `DESC:${permission.key}`,
      testPrefix: 'role-user-perm-',
    })

    expect(wrapper.find('.perm-group .os-fieldset__legend').text()).toBe('GROUP:content')
    expect(wrapper.find('.perm-row__desc').text()).toBe('DESC:post.create')
    expect(wrapper.find('[data-test="role-user-perm-post.create"]').exists()).toBe(true)
  })

  // People granting a right think in what it does, not in its key — the key stays, below.
  it('leads with the description and puts the key under it', () => {
    const wrapper = Wrapper({ descriptionFor: (permission) => `DESC:${permission.key}` })
    const parts = wrapper.find('.perm-row__text').element.children
    expect(parts[0].className).toBe('perm-row__desc')
    expect(parts[1].className).toBe('perm-row__key')
    expect(parts[1].textContent).toBe('post.create')
  })
})

describe('the highlight', () => {
  const Wrapper = (propsData = {}) =>
    mount(PermissionMatrix, {
      localVue,
      propsData: { permissions: PERMISSIONS, granted: ['post.create'], ...propsData },
    })
  const row = (wrapper, key) => wrapper.find(`[data-test="perm-${key}"]`).element.closest('label')

  it('marks the rows something elsewhere on the page points at', () => {
    const wrapper = Wrapper({ highlight: ['post.create'] })

    expect(row(wrapper, 'post.create').className).toContain('perm-row--touched')
    expect(row(wrapper, 'comment.create').className).not.toContain('perm-row--touched')
  })

  it('marks nothing when nothing is pointing', () => {
    const wrapper = Wrapper()

    expect(wrapper.findAll('.perm-row--touched')).toHaveLength(0)
  })

  it('reports the row under the cursor, so the page can point back at what it decides', async () => {
    const wrapper = Wrapper()
    const label = wrapper.findAll('.perm-row').at(1)

    await label.trigger('mouseenter')
    expect(wrapper.emitted('hover').at(-1)).toEqual(['comment.create'])

    await label.trigger('mouseleave')
    expect(wrapper.emitted('hover').at(-1)).toEqual([null])
  })
})

describe('unsaved rights', () => {
  const Wrapper = (propsData = {}) =>
    mount(PermissionMatrix, {
      localVue,
      propsData: { permissions: PERMISSIONS, granted: ['post.create'], ...propsData },
    })

  it('marks the rights the page names as unsaved, named for a screen reader', () => {
    const wrapper = Wrapper({ drafted: ['comment.create'], draftedTitle: 'Unsaved changes' })
    const mark = wrapper.find('[data-test="perm-drafted-comment.create"]')

    expect(mark.attributes()).toMatchObject({ role: 'img', 'aria-label': 'Unsaved changes' })
    expect(wrapper.find('[data-test="perm-drafted-post.create"]').exists()).toBe(false)
  })

  it('calls the mark "Unsaved changes" unless the page says otherwise', () => {
    const wrapper = mount(PermissionMatrix, {
      localVue,
      mocks: { $t: (key) => key },
      propsData: { permissions: PERMISSIONS, drafted: ['post.create'] },
    })

    expect(wrapper.find('[data-test="perm-drafted-post.create"]').attributes('aria-label')).toBe(
      'actions.unsavedChanges.title',
    )
  })

  it('marks nothing when nothing is unsaved', () => {
    expect(Wrapper().find('.perm-row__drafted').exists()).toBe(false)
  })
})
