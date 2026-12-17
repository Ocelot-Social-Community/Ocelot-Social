import Vuex from 'vuex'
import { mount } from '@vue/test-utils'
import { render, fireEvent, screen } from '@testing-library/vue'
import { NOTHING_UNSAVED, UNSAVED, unsavedState } from '~/test/unsavedChanges'
import Notifications from './notifications.vue'

const localVue = global.localVue

describe('notifications.vue', () => {
  let wrapper
  let mocks
  let store

  beforeEach(() => {
    mocks = {
      $t: jest.fn((v) => v),
      $apollo: {
        mutate: jest.fn(),
      },
      $toast: {
        success: jest.fn(),
        error: jest.fn(),
      },
    }
    store = new Vuex.Store({
      getters: {
        'auth/user': () => {
          return {
            id: 'u343',
            name: 'MyAccount',
            emailNotificationSettings: [
              {
                type: 'post',
                settings: [
                  {
                    name: 'commentOnObservedPost',
                    value: true,
                  },
                  {
                    name: 'mention',
                    value: false,
                  },
                ],
              },
              {
                type: 'group',
                settings: [
                  {
                    name: 'groupMemberJoined',
                    value: true,
                  },
                  {
                    name: 'groupMemberLeft',
                    value: true,
                  },
                  {
                    name: 'groupMemberRemoved',
                    value: false,
                  },
                  {
                    name: 'groupMemberRoleChanged',
                    value: true,
                  },
                ],
              },
            ],
          }
        },
      },
    })
    wrapper = render(Notifications, { mocks, localVue, store })
  })

  describe('mount', () => {
    it('renders', () => {
      expect(wrapper.container).toMatchSnapshot()
    })
  })

  describe('Notifications', () => {
    it('check all button works', async () => {
      const button = screen.getByText('settings.notifications.checkAll')
      await fireEvent.click(button)

      const checkboxes = screen.getAllByRole('checkbox')
      for (const checkbox of checkboxes) {
        expect(checkbox.checked).toEqual(true)
      }

      // Check that the button is disabled
      expect(button.closest('button').disabled).toBe(true)
    })

    it('uncheck all button works', async () => {
      const button = screen.getByText('settings.notifications.uncheckAll')
      await fireEvent.click(button)

      const checkboxes = screen.getAllByRole('checkbox')
      for (const checkbox of checkboxes) {
        expect(checkbox.checked).toEqual(false)
      }

      // Check that the button is disabled
      expect(button.closest('button').disabled).toBe(true)
    })

    it('clicking on submit keeps set values and shows success message', async () => {
      const updateData = {
        UpdateUser: {
          emailNotificationSettings: [
            {
              type: 'post',
              settings: [
                { name: 'commentOnObservedPost', value: false },
                { name: 'mention', value: false },
              ],
            },
            {
              type: 'group',
              settings: [
                { name: 'groupMemberJoined', value: true },
                { name: 'groupMemberLeft', value: true },
                { name: 'groupMemberRemoved', value: false },
                { name: 'groupMemberRoleChanged', value: true },
              ],
            },
          ],
        },
      }
      mocks.$apollo.mutate = jest.fn().mockImplementation(({ update }) => {
        if (update) update(null, { data: updateData })
        return Promise.resolve({ data: updateData })
      })
      store.commit = jest.fn()

      // Change some value to enable save button
      const checkbox = screen.getAllByRole('checkbox')[0]
      await fireEvent.click(checkbox)

      const newValue = checkbox.checked

      // Click save button
      const button = screen.getByText('actions.save')
      await fireEvent.click(button)

      expect(checkbox.checked).toEqual(newValue)

      expect(mocks.$toast.success).toHaveBeenCalledWith('settings.notifications.success-update')
    })

    it('clicking on submit with a server error shows a toast', async () => {
      mocks.$apollo.mutate = jest.fn().mockRejectedValue({ message: 'Ouch!' })

      // Change some value to enable save button
      const checkbox = screen.getAllByRole('checkbox')[0]
      await fireEvent.click(checkbox)

      // Click save button
      const button = screen.getByText('actions.save')
      await fireEvent.click(button)

      expect(mocks.$toast.error).toHaveBeenCalledWith('Ouch!')
    })
  })

  describe('unsaved changes', () => {
    let page

    beforeEach(() => {
      page = mount(Notifications, { mocks, localVue, store })
    })

    it('neither holds a reload nor asks before leaving when nothing changed', () => {
      expect(unsavedState(page, store)).toEqual(NOTHING_UNSAVED)
    })

    it('holds a reload and asks before leaving once a setting is changed', async () => {
      await page.find('#mention').setChecked(true)

      expect(unsavedState(page, store)).toEqual(UNSAVED)
    })

    it('lets go again once the setting is back as saved', async () => {
      await page.find('#mention').setChecked(true)
      await page.find('#mention').setChecked(false)

      expect(unsavedState(page, store)).toEqual(NOTHING_UNSAVED)
    })
  })
})
