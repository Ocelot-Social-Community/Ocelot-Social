import { mount } from '@vue/test-utils'
import flushPromises from 'flush-promises'
import Vuex from 'vuex'
import Donations from './donations.vue'
import { NOTHING_UNSAVED, UNSAVED, unsavedState } from '~/test/unsavedChanges'

const localVue = global.localVue

describe('donations.vue', () => {
  let wrapper
  let mocks

  const donationsQueryMock = jest.fn()
  const donationsUpdateMock = jest.fn()
  const donationsMutationMock = jest.fn().mockResolvedValue({})

  afterEach(() => {
    donationsMutationMock.mockClear()
  })

  beforeEach(() => {
    mocks = {
      $t: jest.fn((string) => string),
      $toast: {
        success: jest.fn(),
        error: jest.fn(),
      },
      $apollo: {
        Donations: {
          query: donationsQueryMock,
          update: donationsUpdateMock,
        },
        mutate: donationsMutationMock,
        queries: {
          Donations: {
            query: donationsQueryMock,
            refetch: jest.fn(),
            fetchMore: jest.fn().mockResolvedValue([
              {
                id: 'p23',
                name: 'It is a post',
                author: {
                  id: 'u1',
                },
              },
            ]),
          },
        },
      },
    }
  })

  describe('unsaved changes', () => {
    let store
    let page
    const saved = { showDonations: true, goal: 15000, progress: 1200 }

    beforeEach(async () => {
      store = new Vuex.Store({})
      page = mount(Donations, { mocks, localVue, store })
      page.vm.$options.apollo.Donations.update.call(page.vm, { Donations: saved })
      await page.vm.$nextTick()
    })

    it('neither holds a reload nor asks before leaving while the values are as loaded', () => {
      expect(unsavedState(page, store)).toEqual(NOTHING_UNSAVED)
    })

    describe('before the values are loaded, or when loading fails', () => {
      let unloadedStore
      let unloaded

      beforeEach(() => {
        unloadedStore = new Vuex.Store({})
        unloaded = mount(Donations, { mocks, localVue, store: unloadedStore })
      })

      it('neither holds nor asks while the form is as it started', () => {
        expect(unsavedState(unloaded, unloadedStore)).toEqual(NOTHING_UNSAVED)
      })

      it('holds a reload and asks before leaving once something is changed', async () => {
        await unloaded.find('#showDonations').setChecked(true)

        expect(unsavedState(unloaded, unloadedStore)).toEqual(UNSAVED)
      })
    })

    it.each([
      ['the goal', '#donations-goal', '20000'],
      ['the progress', '#donations-progress', '1300'],
    ])('holds a reload and asks before leaving once %s is changed', async (_name, field, value) => {
      await page.find(field).setValue(value)

      expect(unsavedState(page, store)).toEqual(UNSAVED)
    })

    it('holds a reload and asks before leaving once the checkbox is changed', async () => {
      await page.find('#showDonations').setChecked(false)

      expect(unsavedState(page, store)).toEqual(UNSAVED)
    })

    it('lets go again once the value is back as loaded', async () => {
      await page.find('#donations-goal').setValue('20000')
      await page.find('#donations-goal').setValue('15000')

      expect(unsavedState(page, store)).toEqual(NOTHING_UNSAVED)
    })

    it('lets go once the changes are saved', async () => {
      mocks.$apollo.mutate = jest.fn().mockImplementation(({ update }) => {
        update(null, { data: { UpdateDonations: { ...saved, goal: 20000 } } })
        return Promise.resolve()
      })
      await page.find('#donations-goal').setValue('20000')
      await page.find('form').trigger('submit')
      await flushPromises()

      expect(unsavedState(page, store)).toEqual(NOTHING_UNSAVED)
    })

    it('shows the save button inactive, with a hint, as long as nothing changed', async () => {
      const save = () => page.find('.donations-info-button')
      expect(save().classes()).toContain('permission-denied')

      await page.find('#donations-goal').setValue('20000')

      expect(save().classes()).not.toContain('permission-denied')
    })
  })

  describe('mount', () => {
    const Wrapper = () => {
      return mount(Donations, {
        mocks,
        localVue,
      })
    }

    beforeEach(() => {
      wrapper = Wrapper()
    })

    it('renders', () => {
      expect(wrapper.classes('os-card')).toBe(true)
    })

    describe('displays', () => {
      it('title', () => {
        expect(wrapper.find('.title').text()).toBe('admin.donations.name')
      })

      it('showDonations label', () => {
        expect(wrapper.find('.show-donations-checkbox').text()).toBe(
          'admin.donations.showDonationsCheckboxLabel',
        )
      })

      it('donations goal label', () => {
        expect(wrapper.find('[data-test="donations-goal"]').text()).toBe('admin.donations.goal')
      })

      it('donations progress label', () => {
        expect(wrapper.find('[data-test="donations-progress"]').text()).toBe(
          'admin.donations.progress',
        )
      })

      it('save button text', () => {
        expect(wrapper.find('.donations-info-button').text()).toBe('actions.save')
      })
    })

    describe('form component click', () => {
      it('on #showDonations checkbox changes "showDonations" to true', async () => {
        await wrapper.find('#showDonations').setChecked(true)
        expect(wrapper.vm.showDonations).toBe(true)
      })

      it('on #showDonations checkbox twice changes "showDonations" back to false', async () => {
        await wrapper.find('#showDonations').setChecked(true)
        await wrapper.find('#showDonations').setChecked(false)
        expect(wrapper.vm.showDonations).toBe(false)
      })

      it('donations-goal input exists and accepts input', async () => {
        const goalInput = wrapper.find('#donations-goal')
        expect(goalInput.exists()).toBe(true)
        await goalInput.setValue('42000')
        expect(goalInput.element.value).toBe('42000')
      })
    })

    describe('apollo', () => {
      it('query is defined and returns a GraphQL document', () => {
        const apolloOption = wrapper.vm.$options.apollo.Donations
        expect(apolloOption.query).toBeInstanceOf(Function)
        const query = apolloOption.query.call(wrapper.vm)
        expect(query).toBeDefined()
        expect(query.kind).toBe('Document')
      })

      it('query result is displayed', async () => {
        const updateFn = wrapper.vm.$options.apollo.Donations.update.bind(wrapper.vm)
        updateFn({ Donations: { showDonations: true, goal: 25000, progress: 8000 } })
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.showDonations).toBe(true)
        expect(wrapper.vm.formData).toEqual({ goal: '25000', progress: '8000' })
      })

      describe('submit', () => {
        it('calls mutation with default values once', async () => {
          await wrapper.find('.donations-info-button').trigger('submit')
          expect(donationsMutationMock).toHaveBeenCalledTimes(1)
          expect(donationsMutationMock).toHaveBeenCalledWith(
            expect.objectContaining({
              variables: { showDonations: false, goal: 15000, progress: 0 },
            }),
          )
        })

        it('calls mutation with input values once', async () => {
          await wrapper.find('#showDonations').setChecked(true)
          await wrapper.find('#donations-goal').setValue('20000')
          await wrapper.find('#donations-progress').setValue('10000')
          await wrapper.find('.donations-info-button').trigger('submit')
          expect(donationsMutationMock).toHaveBeenCalledTimes(1)
          expect(donationsMutationMock).toHaveBeenCalledWith(
            expect.objectContaining({
              variables: { showDonations: true, goal: 20000, progress: 10000 },
            }),
          )
        })

        it('calls mutation with corrected values once', async () => {
          await wrapper.find('#showDonations').setChecked(true)
          await wrapper.find('#donations-goal').setValue('10000')
          await wrapper.find('#donations-progress').setValue('15000')
          await wrapper.find('.donations-info-button').trigger('submit')
          expect(donationsMutationMock).toHaveBeenCalledTimes(1)
          expect(donationsMutationMock).toHaveBeenCalledWith(
            expect.objectContaining({
              variables: { showDonations: true, goal: 10000, progress: 10000 },
            }),
          )
        })

        it('default values are displayed after mutation', async () => {
          await wrapper.find('.donations-info-button').trigger('submit')
          const { update } = donationsMutationMock.mock.calls[0][0]
          update(null, {
            data: { UpdateDonations: { showDonations: true, goal: 15000, progress: 0 } },
          })
          await wrapper.vm.$nextTick()
          expect(wrapper.vm.showDonations).toBe(true)
          expect(wrapper.vm.formData).toEqual({ goal: '15000', progress: '0' })
        })

        it('shows success toast after successful mutation', async () => {
          await wrapper.find('.donations-info-button').trigger('submit')
          await flushPromises()
          expect(mocks.$toast.success).toHaveBeenCalledWith('admin.donations.successfulUpdate')
        })

        it('shows error toast when mutation fails', async () => {
          donationsMutationMock.mockRejectedValueOnce(new Error('Network error'))
          await wrapper.find('.donations-info-button').trigger('submit')
          await flushPromises()
          expect(mocks.$toast.error).toHaveBeenCalledWith('Network error')
        })
      })
    })
  })
})
