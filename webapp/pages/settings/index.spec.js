import { mount } from '@vue/test-utils'
import flushPromises from 'flush-promises'
import index from './index.vue'
import Vuex from 'vuex'
import LocationSelect from '~/components/Select/LocationSelect'
import LocationPickerMap from '~/components/Map/LocationPickerMap'

const localVue = global.localVue

describe('index.vue', () => {
  let store
  let mocks
  let getters

  beforeEach(() => {
    mocks = {
      $i18n: { locale: () => 'en' },
      $t: jest.fn((key) => key),
      $apollo: {
        mutate: jest
          .fn()
          .mockRejectedValue({ message: 'Ouch!' })
          .mockResolvedValueOnce({
            data: {
              UpdateUser: {
                id: 'u1',
                slug: 'peter',
                name: 'Peter',
                locationName: 'Berlin',
                about: 'Smth',
              },
            },
          }),
        query: jest
          .fn()
          .mockRejectedValue({ message: 'Ouch!' })
          .mockResolvedValueOnce({
            data: {
              queryLocations: [
                {
                  place_name: 'Brazil',
                  id: 'country.9531777110682710',
                  __typename: 'LocationMapBox',
                },
                {
                  place_name: 'United Kingdom',
                  id: 'country.12405201072814600',
                  __typename: 'LocationMapBox',
                },
                {
                  place_name: 'Buenos Aires, Argentina',
                  id: 'place.7159025980072860',
                  __typename: 'LocationMapBox',
                },
                {
                  place_name: 'Bandung, West Java, Indonesia',
                  id: 'place.8224726664248590',
                  __typename: 'LocationMapBox',
                },
                {
                  place_name: 'Banten, Indonesia',
                  id: 'region.11849645724544000',
                  __typename: 'LocaLocationMapBoxtion2',
                },
              ],
            },
          }),
      },
      $toast: {
        error: jest.fn(),
        success: jest.fn(),
      },
      $policy: { get: () => false },
    }
    getters = {
      'auth/user': () => ({}),
    }
  })

  describe('mount', () => {
    let options
    const Wrapper = () => {
      store = new Vuex.Store({
        getters,
        mutations: { 'auth/SET_USER': jest.fn() },
      })
      return mount(index, { store, mocks, localVue, ...options })
    }

    beforeEach(() => {
      options = {}
    })

    it('renders', () => {
      expect(Wrapper().find('form').exists()).toBe(true)
    })

    it('formSchema computed returns schema with name and locationName', () => {
      const wrapper = Wrapper()
      expect(wrapper.vm.formSchema).toHaveProperty('name')
      expect(wrapper.vm.formSchema.name).toMatchObject({ required: true, min: 3, max: 50 })
      expect(wrapper.vm.formSchema.name.validator).toEqual(expect.any(Function))
      expect(wrapper.vm.formSchema).toHaveProperty('locationName')
    })

    it('rejects a whitespace-only name', () => {
      const wrapper = Wrapper()
      const [error] = wrapper.vm.formSchema.name.validator(null, '   ')
      expect(error.message).toBe('settings.validation.nameNotEmpty')
    })

    it('rejects a name that is too short after trimming', () => {
      const wrapper = Wrapper()
      const [error] = wrapper.vm.formSchema.name.validator(null, '  ab  ')
      expect(error.message).toBe('common.validations.nameLength')
    })

    it('accepts a valid name padded with whitespace', () => {
      const wrapper = Wrapper()
      expect(wrapper.vm.formSchema.name.validator(null, '  Peter Lustig  ')).toEqual([])
    })

    describe('slug length', () => {
      beforeEach(() => {
        jest.useFakeTimers()
      })

      afterEach(() => {
        jest.useRealTimers()
      })

      // The uniqueness check is debounced by 500ms, and async-validator reports no error before
      // every rule of the field has answered.
      const settle = async () => {
        jest.advanceTimersByTime(500)
        await flushPromises()
      }

      it('shows the slug length as "count / min–max"', async () => {
        getters['auth/user'] = () => ({ slug: 'peter' })
        const wrapper = Wrapper()
        await wrapper.vm.$nextTick()

        expect(wrapper.findAll('.os-validation-hint').at(1).text()).toContain('5 / 3–50')
      })

      // The backend refuses a save that carries a slug out of bounds, the stored one included.
      it('shows a stored slug out of bounds as an error as soon as the page opens', async () => {
        getters['auth/user'] = () => ({ slug: 'j'.repeat(60) })
        const wrapper = Wrapper()
        await settle()

        expect(wrapper.vm.visibleErrors).toEqual({ slug: 'settings.validation.slug.length' })
        expect(wrapper.findAll('.os-validation-hint').at(1).text()).toContain(
          'settings.validation.slug.length',
        )
      })

      it('shows it again after the form is reset', async () => {
        getters['auth/user'] = () => ({ slug: 'j'.repeat(60) })
        const wrapper = Wrapper()
        await settle()
        wrapper.vm.resetForm()
        await settle()

        expect(wrapper.vm.visibleErrors).toEqual({ slug: 'settings.validation.slug.length' })
      })

      it('shows no error for a stored slug within bounds before the field is touched', async () => {
        getters['auth/user'] = () => ({ slug: 'peter' })
        const wrapper = Wrapper()
        await settle()

        expect(wrapper.vm.visibleErrors).toBeNull()
      })
    })

    describe('given form validation errors', () => {
      beforeEach(() => {
        options = {
          ...options,
          computed: {
            formSchema: () => ({
              slug: [
                (_rule, _value, callback) => {
                  callback(new Error('Ouch!'))
                },
              ],
            }),
          },
        }
      })

      it('cannot call updateUser mutation', () => {
        const wrapper = Wrapper()

        wrapper.find('#name').setValue('Peter')
        wrapper.find('form').trigger('submit')

        expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
      })
    })

    describe('no form validation errors', () => {
      beforeEach(() => {
        options = { ...options, computed: { formSchema: () => ({}) } }
      })

      describe('given a new username and hitting submit', () => {
        it('calls updateUser mutation', () => {
          const wrapper = Wrapper()

          wrapper.find('#name').setValue('Peter')
          wrapper.find('form').trigger('submit')

          expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
            expect.objectContaining({
              variables: expect.objectContaining({
                name: 'Peter',
              }),
            }),
          )
        })

        it('successful submit calls update callback and shows success toast', async () => {
          mocks.$apollo.mutate = jest.fn().mockImplementation(({ update }) => {
            if (update)
              update(null, {
                data: { UpdateUser: { id: 'u1', name: 'Peter', slug: 'peter' } },
              })
            return Promise.resolve()
          })
          const wrapper = Wrapper()

          wrapper.find('#name').setValue('Peter')
          wrapper.find('form').trigger('submit')
          await flushPromises()

          expect(mocks.$toast.success).toHaveBeenCalled()
        })

        it('failed submit shows error toast', async () => {
          mocks.$apollo.mutate = jest.fn().mockRejectedValue(new Error('Ouch'))
          const wrapper = Wrapper()

          wrapper.find('#name').setValue('Peter')
          wrapper.find('form').trigger('submit')
          await flushPromises()

          expect(mocks.$toast.error).toHaveBeenCalledWith('Ouch')
        })
      })

      describe('given a selection object as locationName', () => {
        // { label, value, ... } is the shape LocationSelect/LocationPickerMap
        // actually emit on a real pick — formLocationName reads .value (see
        // GroupForm.vue's own identical computed), not .label.
        it('extracts value from locationName', () => {
          const wrapper = Wrapper()
          // Picked, as the user does: only a changed place goes with the mutation.
          wrapper
            .findComponent(LocationSelect)
            .vm.$emit('input', { label: 'Berlin, Germany', value: 'Berlin, Germany' })
          wrapper.find('#name').setValue('Peter')
          wrapper.find('form').trigger('submit')

          expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
            expect.objectContaining({
              variables: expect.objectContaining({
                locationName: 'Berlin, Germany',
              }),
            }),
          )
        })
      })

      describe('given a new slug and hitting submit', () => {
        it('calls updateUser mutation', () => {
          const wrapper = Wrapper()

          wrapper.find('#slug').setValue('peter-der-lustige')
          wrapper.find('form').trigger('submit')

          expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
            expect.objectContaining({
              variables: expect.objectContaining({
                slug: 'peter-der-lustige',
              }),
            }),
          )
        })
      })

      describe('given a new location and hitting submit', () => {
        it('calls updateUser mutation', async () => {
          const wrapper = Wrapper()
          wrapper.findComponent(LocationSelect).vm.$emit('input', 'Berlin, Germany')
          wrapper.find('form').trigger('submit')

          await expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
            expect.objectContaining({
              variables: expect.objectContaining({
                locationName: 'Berlin, Germany',
              }),
            }),
          )
        })
      })

      describe('given a new about and hitting submit', () => {
        it('calls updateUser mutation', () => {
          const wrapper = Wrapper()

          wrapper.find('#about').setValue('I am Peter!111elf')
          wrapper.find('form').trigger('submit')

          expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
            expect.objectContaining({
              variables: expect.objectContaining({
                about: 'I am Peter!111elf',
              }),
            }),
          )
        })
      })

      describe('given new username, slug, location and about then hitting submit', () => {
        it('calls updateUser mutation', async () => {
          const wrapper = Wrapper()
          wrapper.find('#name').setValue('Peter')
          wrapper.find('#slug').setValue('peter-der-lustige')
          await wrapper.findComponent(LocationSelect).vm.$emit('input', 'Hamburg, Germany')
          wrapper.find('#about').setValue('I am Peter!111elf')
          wrapper.find('form').trigger('submit')

          await expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
            expect.objectContaining({
              variables: expect.objectContaining({
                name: 'Peter',
                slug: 'peter-der-lustige',
                locationName: 'Hamburg, Germany',
                about: 'I am Peter!111elf',
              }),
            }),
          )
        })
      })
    })

    describe('given user input on location field', () => {
      it('calls queryLocations query', async () => {
        const wrapper = Wrapper()

        jest.useFakeTimers()

        wrapper.find('#city').trigger('input')
        wrapper.find('#city').setValue('Ber')

        jest.runAllTimers()
        await flushPromises()

        expect(mocks.$apollo.query).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: expect.objectContaining({
              place: 'Ber',
            }),
          }),
        )
      })

      it('opens the dropdown', () => {
        const wrapper = Wrapper()

        wrapper.find('#city').trigger('input')
        wrapper.find('#city').setValue('B')

        expect(wrapper.find('.ds-select-dropdown').isVisible()).toBe(true)
      })
    })

    describe('given no user input on location field', () => {
      it('cannot call queryLocations query', async () => {
        const wrapper = Wrapper()

        jest.useFakeTimers()

        wrapper.find('#city').setValue('')
        wrapper.find('#city').trigger('input')

        jest.runAllTimers()

        expect(mocks.$apollo.query).not.toHaveBeenCalled()
      })

      it('does not show the dropdown', () => {
        const wrapper = Wrapper()

        wrapper.find('#city').setValue('')
        wrapper.find('#city').trigger('input')

        expect(wrapper.find('.ds-select-is-open').exists()).toBe(false)
      })
    })

    describe('given user presses escape on location field', () => {
      it('closes the dropdown', () => {
        const wrapper = Wrapper()

        wrapper.find('#city').setValue('B')
        wrapper.find('#city').trigger('input')

        expect(wrapper.find('.ds-select-dropdown').isVisible()).toBe(true)

        wrapper.find('#city').trigger('keyup.esc')

        expect(wrapper.find('.ds-select-is-open').exists()).toBe(false)
      })
    })

    // Same tracking GroupForm.vue uses for its own submit button/leave
    // guard — see its own tests for the full reasoning behind each case.
    describe('hasUnsavedChanges', () => {
      it('is false right after mount', () => {
        const wrapper = Wrapper()
        expect(wrapper.vm.hasUnsavedChanges()).toBe(false)
      })

      it('becomes true once a field goes through updateFormField (e.g. the name)', () => {
        const wrapper = Wrapper()
        wrapper.vm.updateFormField('name', 'A new name')
        expect(wrapper.vm.hasUnsavedChanges()).toBe(true)
      })

      it('becomes true once the location is genuinely changed (map)', () => {
        const wrapper = Wrapper()
        wrapper
          .findComponent(LocationPickerMap)
          .vm.$emit('input', { label: 'Berlin', value: 'Berlin', lat: 52.5, lng: 13.4 })
        expect(wrapper.vm.hasUnsavedChanges()).toBe(true)
      })

      it("stays false through LocationSelect's own mount-time auto-resolve of an already-saved location", () => {
        getters = { ...getters, 'auth/user': () => ({ locationName: 'Hamburg' }) }
        const wrapper = Wrapper()
        wrapper
          .findComponent(LocationSelect)
          .vm.$emit('input', { label: 'Hamburg, Germany', value: 'Hamburg, Germany', id: 'x' })
        expect(wrapper.vm.hasUnsavedChanges()).toBe(false)
      })

      it('resets to false once the change is actually saved', async () => {
        options = { computed: { formSchema: () => ({}) } }
        mocks.$apollo.mutate = jest.fn().mockResolvedValueOnce({
          data: { UpdateUser: { id: 'u1', name: 'A new name' } },
        })
        const wrapper = Wrapper()
        wrapper.vm.updateFormField('name', 'A new name')
        expect(wrapper.vm.hasUnsavedChanges()).toBe(true)

        wrapper.find('form').trigger('submit')
        await flushPromises()

        expect(mocks.$apollo.mutate).toHaveBeenCalled()
        expect(wrapper.vm.hasUnsavedChanges()).toBe(false)
      })

      it('does not reset when the save fails', async () => {
        options = { computed: { formSchema: () => ({}) } }
        mocks.$apollo.mutate = jest.fn().mockRejectedValueOnce({ message: 'boom' })
        const wrapper = Wrapper()
        wrapper.vm.updateFormField('name', 'A new name')

        wrapper.find('form').trigger('submit')
        await flushPromises()

        expect(mocks.$apollo.mutate).toHaveBeenCalled()
        expect(wrapper.vm.hasUnsavedChanges()).toBe(true)
      })
    })

    describe('submit button greyed-out-but-clickable state', () => {
      // Not an actual :disabled — see submitVisuallyDenied's own doc
      // comment: hasUnsavedChanges() only tracks whether something was
      // touched, not whether it truly differs from what's saved, so a
      // tracking gap must never make a real save unreachable.
      it('greys out the submit button with nothing changed yet, without marking it aria-disabled', () => {
        const wrapper = Wrapper()
        const submitButton = wrapper.find('button[type="submit"]')

        expect(submitButton.classes()).toContain('permission-denied')
        expect(submitButton.attributes('aria-disabled')).toBeUndefined()
      })

      it('un-greys the submit button once something has actually been changed', async () => {
        const wrapper = Wrapper()
        wrapper.vm.updateFormField('name', 'A new name')
        await wrapper.vm.$nextTick()

        const submitButton = wrapper.find('button[type="submit"]')
        expect(submitButton.classes()).not.toContain('permission-denied')
      })
    })

    describe('reset button', () => {
      // Unlike the submit button above, a genuinely disabled reset has no
      // downside if the dirty-tracking has a gap somewhere — the worst case
      // is just an unclickable "nothing to discard" button, never a lost
      // save, so this one uses a real :disabled instead of the
      // grey-but-clickable pattern.
      it('is disabled with nothing changed yet', () => {
        const wrapper = Wrapper()
        const resetButton = wrapper.find('[data-test="reset-button"]')
        expect(resetButton.attributes('disabled')).toBeDefined()
      })

      it('becomes clickable once something has actually been changed', async () => {
        const wrapper = Wrapper()
        wrapper.vm.updateFormField('name', 'A new name')
        await wrapper.vm.$nextTick()

        const resetButton = wrapper.find('[data-test="reset-button"]')
        expect(resetButton.attributes('disabled')).toBeUndefined()
      })
    })

    describe('resetForm', () => {
      it('reverts touched fields back to the saved values', () => {
        getters = {
          ...getters,
          'auth/user': () => ({ name: 'Peter', slug: 'peter', about: 'Old bio' }),
        }
        const wrapper = Wrapper()
        wrapper.vm.updateFormField('name', 'A new name')
        wrapper.vm.updateFormField('slug', 'a-new-slug')
        wrapper.vm.updateFormField('about', 'A new bio')

        wrapper.vm.resetForm()

        expect(wrapper.vm.formData.name).toBe('Peter')
        expect(wrapper.vm.formData.slug).toBe('peter')
        expect(wrapper.vm.formData.about).toBe('Old bio')
      })

      it('clears hasUnsavedChanges', () => {
        const wrapper = Wrapper()
        wrapper.vm.updateFormField('name', 'A new name')
        expect(wrapper.vm.hasUnsavedChanges()).toBe(true)

        wrapper.vm.resetForm()

        expect(wrapper.vm.hasUnsavedChanges()).toBe(false)
      })

      it('reverts a genuinely changed location and clears the previous-location hint', () => {
        getters = { ...getters, 'auth/user': () => ({ locationName: 'Hamburg' }) }
        const wrapper = Wrapper()
        const resolvedHamburg = { label: 'Hamburg, Germany', value: 'Hamburg, Germany', id: 'x' }
        wrapper.findComponent(LocationSelect).vm.$emit('input', resolvedHamburg)
        wrapper.findComponent(LocationSelect).vm.$emit('input', 'Berlin')
        expect(wrapper.vm.previousLocationName).toBe('Hamburg')

        wrapper.vm.resetForm()

        // The resolved object (with its id, and lat/lng when geocoded), not
        // just the bare "Hamburg" string — see savedLocationValue's own doc
        // comment: restoring the string alone would drop the map pin's
        // coordinates until a fresh, momentarily pin-less geocode round-trip
        // brought them back.
        expect(wrapper.vm.formData.locationName).toEqual(resolvedHamburg)
        expect(wrapper.vm.previousLocationName).toBeNull()
      })

      // Same reasoning as ignoreNextLocationInput's own mount-time doc
      // comment: writing formData.locationName back here can make
      // LocationSelect re-resolve it and echo an 'input' event — that echo
      // must not be mistaken for a genuine new pick right after resetting.
      it("suppresses LocationSelect's own resolve echo right after a reset", () => {
        getters = { ...getters, 'auth/user': () => ({ locationName: 'Hamburg' }) }
        const wrapper = Wrapper()
        wrapper.findComponent(LocationSelect).vm.$emit('input', 'Berlin')
        wrapper.vm.resetForm()

        wrapper
          .findComponent(LocationSelect)
          .vm.$emit('input', { label: 'Hamburg, Germany', value: 'Hamburg, Germany', id: 'x' })

        expect(wrapper.vm.locationChangedByUser).toBe(false)
      })

      // The actual bug this guards against: restoring only the bare
      // locationName string on reset leaves LocationPickerMap with no
      // lat/lng to show a pin for at all, until a fresh geocode round-trip
      // resolves it again — the pin visibly disappears and only comes back
      // a moment later, instead of staying put the whole time.
      it('keeps the map pin (lat/lng) in place across a reset', () => {
        getters = { ...getters, 'auth/user': () => ({ locationName: 'Hamburg' }) }
        const wrapper = Wrapper()
        const resolvedHamburg = { label: 'Hamburg', value: 'Hamburg', id: 'x', lat: 53.5, lng: 10 }
        wrapper.findComponent(LocationSelect).vm.$emit('input', resolvedHamburg)
        wrapper
          .findComponent(LocationPickerMap)
          .vm.$emit('input', { label: 'Berlin', value: 'Berlin', lat: 52.5, lng: 13.4 })

        wrapper.vm.resetForm()

        expect(wrapper.vm.formData.locationName).toEqual(resolvedHamburg)
      })

      // The actual bug this guards against: arming ignoreNextLocationInput
      // off currentUser.locationName (rather than savedLocationValue's own
      // type) would stay armed after a reset once savedLocationValue is
      // already a resolved object — no echo ever comes to consume it, so it
      // would wrongly swallow the very next genuine pick as if it were
      // another auto-resolve, leaving hasUnsavedChanges() stuck at false.
      it('recognizes a genuine pick right after a reset, once the location is already a resolved object', () => {
        getters = { ...getters, 'auth/user': () => ({ locationName: 'Hamburg' }) }
        const wrapper = Wrapper()
        // Mount-time auto-resolve — upgrades the bare string to a resolved
        // object, consuming ignoreNextLocationInput.
        wrapper.findComponent(LocationSelect).vm.$emit('input', {
          label: 'Hamburg, Germany',
          value: 'Hamburg, Germany',
          id: 'x',
        })

        wrapper.vm.resetForm()

        // A real new pick, right after the reset.
        wrapper.findComponent(LocationSelect).vm.$emit('input', {
          label: 'Berlin',
          value: 'Berlin',
          id: 'y',
        })

        expect(wrapper.vm.hasUnsavedChanges()).toBe(true)
      })

      it('updates the value a later reset restores once a location change is actually saved', async () => {
        options = { computed: { formSchema: () => ({}) } }
        mocks.$apollo.mutate = jest.fn().mockResolvedValueOnce({
          data: { UpdateUser: { id: 'u1' } },
        })
        getters = { ...getters, 'auth/user': () => ({ locationName: 'Hamburg' }) }
        const wrapper = Wrapper()
        wrapper.findComponent(LocationSelect).vm.$emit('input', {
          label: 'Hamburg, Germany',
          value: 'Hamburg, Germany',
          id: 'x',
        })
        const pickedBerlin = { label: 'Berlin', value: 'Berlin', lat: 52.5, lng: 13.4 }
        wrapper.findComponent(LocationPickerMap).vm.$emit('input', pickedBerlin)

        wrapper.find('form').trigger('submit')
        await flushPromises()
        wrapper.vm.resetForm()

        expect(wrapper.vm.formData.locationName).toEqual(pickedBerlin)
      })
    })

    describe('previousLocationName', () => {
      it('is null right after mount, before the location has been touched at all', () => {
        getters = { ...getters, 'auth/user': () => ({ locationName: 'Hamburg' }) }
        const wrapper = Wrapper()
        expect(wrapper.vm.previousLocationName).toBeNull()
      })

      it('reports the saved location once a genuine pick diverges from it', () => {
        getters = { ...getters, 'auth/user': () => ({ locationName: 'Hamburg' }) }
        const wrapper = Wrapper()
        // The suppressed mount-time auto-resolve happens first...
        wrapper
          .findComponent(LocationSelect)
          .vm.$emit('input', { label: 'Hamburg, Germany', value: 'Hamburg, Germany', id: 'x' })
        // ...then the user picks somewhere else.
        wrapper.findComponent(LocationSelect).vm.$emit('input', 'Berlin')
        expect(wrapper.vm.previousLocationName).toBe('Hamburg')
      })
    })

    describe('leaving the page with unsaved changes', () => {
      it('navigates straight through when there are no unsaved changes', () => {
        const wrapper = Wrapper()
        const next = jest.fn()
        wrapper.vm.$options.beforeRouteLeave.call(wrapper.vm, {}, {}, next)

        expect(next).toHaveBeenCalledWith()
        expect(wrapper.vm.showLeaveConfirmModal).toBe(false)
      })

      it('holds the navigation and opens the confirm modal when there are unsaved changes', () => {
        const wrapper = Wrapper()
        wrapper.vm.updateFormField('name', 'A new name')
        const next = jest.fn()
        wrapper.vm.$options.beforeRouteLeave.call(wrapper.vm, {}, {}, next)

        expect(next).not.toHaveBeenCalled()
        expect(wrapper.vm.showLeaveConfirmModal).toBe(true)
      })
    })

    describe('submitting coordinates', () => {
      beforeEach(() => {
        options = { computed: { formSchema: () => ({}) } }
      })

      // #11468: the backend checks every place sent at Mapbox; one left out stays as it is. So a
      // save that does not touch the place must not depend on Mapbox being reachable.
      it('sends no place when only other fields changed', () => {
        const wrapper = Wrapper()
        wrapper.find('#name').setValue('Peter')
        wrapper.find('form').trigger('submit')

        const { variables } = mocks.$apollo.mutate.mock.calls[0][0]
        expect(variables).toMatchObject({ name: 'Peter' })
        for (const key of ['locationName', 'locationId', 'lat', 'lng']) {
          expect(variables).not.toHaveProperty(key)
        }
      })

      it('sends a place cleared by the user, which needs no Mapbox', () => {
        const wrapper = Wrapper()
        wrapper.findComponent(LocationSelect).vm.$emit('input', '')
        wrapper.find('form').trigger('submit')

        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: expect.objectContaining({ locationName: '' }),
          }),
        )
      })

      // The map service could not check the new place: the form takes it back to the saved one, as
      // the message says, and the rest is saved with the next try.
      it('puts the saved place back when the map service could not check the new one', async () => {
        mocks.$apollo.mutate = jest.fn().mockRejectedValue({
          graphQLErrors: [{ extensions: { errorCode: 'LOCATION_SERVICE_UNREACHABLE' } }],
        })
        const wrapper = Wrapper()
        const saved = wrapper.vm.savedLocationValue
        wrapper.vm.onLocationPickerMapInput({
          label: 'Berlin',
          value: 'Berlin',
          id: 'place.berlin',
          lat: 52.5,
          lng: 13.4,
        })
        wrapper.find('form').trigger('submit')
        await flushPromises()

        expect(wrapper.vm.formData.locationName).toBe(saved)
        expect(wrapper.vm.locationChangedByUser).toBe(false)
      })

      // The field stays editable while a save is under way: a place picked then is the user's
      // newer choice, and neither a failed save nor a finished one may take it away.
      it('keeps a place picked while the save was under way, when the save fails', async () => {
        let reject
        mocks.$apollo.mutate = jest.fn(
          () => new Promise((_, rejectMutation) => (reject = rejectMutation)),
        )
        const wrapper = Wrapper()
        wrapper.vm.onLocationPickerMapInput({
          label: 'Berlin',
          value: 'Berlin',
          id: 'place.berlin',
          lat: 52.5,
          lng: 13.4,
        })
        wrapper.find('form').trigger('submit')
        await flushPromises()
        wrapper.vm.onLocationPickerMapInput({
          label: 'Munich',
          value: 'Munich',
          id: 'place.munich',
          lat: 48.1,
          lng: 11.6,
        })
        reject({ graphQLErrors: [{ extensions: { errorCode: 'LOCATION_SERVICE_UNREACHABLE' } }] })
        await flushPromises()

        expect(wrapper.vm.formData.locationName).toMatchObject({ label: 'Munich' })
        expect(wrapper.vm.locationChangedByUser).toBe(true)
      })

      it('keeps the new place after a failure that is none of the map service', async () => {
        mocks.$apollo.mutate = jest.fn().mockRejectedValue({ message: 'Ouch!' })
        const wrapper = Wrapper()
        wrapper.vm.onLocationPickerMapInput({
          label: 'Berlin',
          value: 'Berlin',
          id: 'place.berlin',
          lat: 52.5,
          lng: 13.4,
        })
        wrapper.find('form').trigger('submit')
        await flushPromises()

        expect(wrapper.vm.formData.locationName).toMatchObject({ label: 'Berlin' })
        expect(wrapper.vm.locationChangedByUser).toBe(true)
      })

      // Without Mapbox the lookup that normalizes the saved place on mount never comes, so the
      // user's clearing is the first input. It must not be taken for that lookup and dropped.
      it('sends a cleared place even when the saved one was never looked up', () => {
        getters = { ...getters, 'auth/user': () => ({ locationName: 'Hamburg' }) }
        const wrapper = Wrapper()
        wrapper.findComponent(LocationSelect).vm.$emit('input', '')
        wrapper.find('form').trigger('submit')

        expect(wrapper.vm.locationChangedByUser).toBe(true)
        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: expect.objectContaining({ locationName: '' }),
          }),
        )
      })

      // Without Mapbox on opening, the lookup of the saved place never comes, and the user's first
      // pick is taken for it. It still names another place than the saved one, so it is sent.
      it('sends a new place picked when the saved one was never looked up', () => {
        getters = { ...getters, 'auth/user': () => ({ locationName: 'Hamburg' }) }
        const wrapper = Wrapper()
        wrapper.findComponent(LocationSelect).vm.$emit('input', {
          label: 'Berlin',
          value: 'Berlin',
          id: 'place.berlin',
          lat: 52.5,
          lng: 13.4,
        })
        wrapper.find('form').trigger('submit')

        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: expect.objectContaining({
              locationName: 'Berlin',
              locationId: 'place.berlin',
            }),
          }),
        )
      })

      // The lookup of the saved place on opening gives back its name: still nothing to send.
      it('sends no place when the saved one was only looked up', () => {
        getters = { ...getters, 'auth/user': () => ({ locationName: 'Hamburg, Germany' }) }
        const wrapper = Wrapper()
        wrapper.findComponent(LocationSelect).vm.$emit('input', {
          label: 'Hamburg, Germany',
          value: 'Hamburg, Germany',
          id: 'place.hh',
        })
        wrapper.find('form').trigger('submit')

        expect(mocks.$apollo.mutate.mock.calls[0][0].variables).not.toHaveProperty('locationName')
      })

      it('sends the id and lat/lng alongside locationName when a map pin/search result carries them', () => {
        const wrapper = Wrapper()
        wrapper.findComponent(LocationSelect).vm.$emit('input', {
          label: 'Berlin, Germany',
          value: 'Berlin, Germany',
          id: 'place.berlin',
          lat: 52.5,
          lng: 13.4,
        })
        wrapper.find('#name').setValue('Peter')
        wrapper.find('form').trigger('submit')

        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: expect.objectContaining({
              locationName: 'Berlin, Germany',
              locationId: 'place.berlin',
              lat: 52.5,
              lng: 13.4,
            }),
          }),
        )
      })

      it('sends no id for a place Mapbox returned without coordinates', () => {
        const wrapper = Wrapper()
        wrapper.findComponent(LocationSelect).vm.$emit('input', {
          label: 'Berlin',
          value: 'Berlin',
          id: 'place.berlin',
          lat: null,
          lng: null,
        })
        wrapper.find('#name').setValue('Peter')
        wrapper.find('form').trigger('submit')

        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: expect.objectContaining({ locationName: 'Berlin', locationId: null }),
          }),
        )
      })

      it('sends null lat/lng for unresolved, plain-text locationName', () => {
        const wrapper = Wrapper()
        wrapper.findComponent(LocationSelect).vm.$emit('input', 'Berlin')
        wrapper.find('#name').setValue('Peter')
        wrapper.find('form').trigger('submit')

        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: expect.objectContaining({
              locationName: 'Berlin',
              locationId: null,
              lat: null,
              lng: null,
            }),
          }),
        )
      })
    })
  })
})
