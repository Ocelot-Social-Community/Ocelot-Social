import { mount } from '@vue/test-utils'
import ImageUploader from './ImageUploader.vue'

const localVue = global.localVue

describe('ImageUploader.vue', () => {
  let wrapper
  let mocks

  beforeEach(() => {
    mocks = {
      $toast: {
        error: jest.fn(),
      },
      $t: jest.fn((string) => string),
    }
  })
  describe('mount', () => {
    const Wrapper = () => {
      return mount(ImageUploader, { mocks, localVue })
    }
    beforeEach(() => {
      wrapper = Wrapper()
    })

    describe('crop button', () => {
      const jpeg = { type: 'image/jpeg', name: 'photo.jpg' }
      const png = { type: 'image/png', name: 'graphic.png' }
      const cropButton = () => wrapper.find('[data-test="crop-button"]')

      const upload = async (file) => {
        await wrapper.vm.fileAdded(file)
        // the parent passes the emitted image back in as hasImage
        await wrapper.setProps({ hasImage: true })
      }

      beforeEach(() => {
        global.URL.createObjectURL = jest.fn(() => 'blob:image')
        jest.spyOn(wrapper.vm, 'addImageProcess').mockResolvedValue({ width: 400, height: 200 })
      })

      it('is offered for a JPEG', async () => {
        await upload(jpeg)
        expect(cropButton().isVisible()).toBe(true)
      })

      it('is not offered for a PNG', async () => {
        await upload(png)
        expect(cropButton().isVisible()).toBe(false)
      })

      it('emits aspect ratio, file and type of the upload', async () => {
        await upload(png)
        expect(wrapper.emitted('addImageAspectRatio')).toEqual([[2]])
        expect(wrapper.emitted('addHeroImage')).toEqual([[png]])
        expect(wrapper.emitted('addImageType')).toEqual([['image/png']])
      })

      describe('after the image is deleted', () => {
        beforeEach(async () => {
          await upload(jpeg)
          await wrapper.find('[data-test="delete-button"]').trigger('click')
          await wrapper.setProps({ hasImage: false })
        })

        it('is hidden', () => {
          expect(cropButton().isVisible()).toBe(false)
        })

        it('emits an empty image', () => {
          expect(wrapper.emitted('addHeroImage')).toEqual([[jpeg], [null]])
          expect(wrapper.emitted('addImageType')).toEqual([['image/jpeg'], [null]])
        })

        it('is not offered for a following PNG', async () => {
          await upload(png)
          expect(cropButton().isVisible()).toBe(false)
        })
      })

      it('is not offered for a PNG that replaces a JPEG', async () => {
        await upload(jpeg)
        await upload(png)
        expect(cropButton().isVisible()).toBe(false)
      })

      it('is hidden when the parent drops the image', async () => {
        await upload(jpeg)
        await wrapper.setProps({ hasImage: false })
        expect(cropButton().isVisible()).toBe(false)
      })
    })

    describe('handles errors', () => {
      beforeEach(() => jest.useFakeTimers())
      const unSupportedFileMessage = 'message'

      it('shows an error toaster when unSupported file is uploaded', () => {
        wrapper.vm.onUnSupportedFormat(unSupportedFileMessage)
        expect(mocks.$toast.error).toHaveBeenCalledWith(unSupportedFileMessage)
      })
    })
  })
})
