import { mount } from '@vue/test-utils'
import Cropper from 'cropperjs'
import ImageUploader from './ImageUploader.vue'

jest.mock('cropperjs')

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

      // jsdom has no URL.createObjectURL, so it is stubbed and put back afterwards
      let originalCreateObjectURL

      beforeEach(() => {
        originalCreateObjectURL = global.URL.createObjectURL
        global.URL.createObjectURL = jest.fn(() => 'blob:image')
        jest.spyOn(wrapper.vm, 'addImageProcess').mockResolvedValue({ width: 400, height: 200 })
      })

      afterEach(() => {
        global.URL.createObjectURL = originalCreateObjectURL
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

      describe('cropping a JPEG', () => {
        const blob = new Blob(['cropped'], { type: 'image/jpeg' })
        let canvas
        let cropper

        beforeEach(async () => {
          // initCropper looks the image up in the document
          wrapper.destroy()
          wrapper = mount(ImageUploader, { mocks, localVue, attachTo: document.body })
          jest.spyOn(wrapper.vm, 'addImageProcess').mockResolvedValue({ width: 400, height: 200 })
          canvas = { width: 300, height: 100, toBlob: jest.fn((callback) => callback(blob)) }
          cropper = { getCroppedCanvas: jest.fn(() => canvas), destroy: jest.fn() }
          Cropper.mockImplementation(() => cropper)
          await upload(jpeg)
          await cropButton().trigger('click')
        })

        afterEach(() => {
          wrapper.destroy()
        })

        it('opens the cropper on the uploaded image, with the crop box kept on the image', () => {
          // viewMode 1: the crop box cannot leave the image, so no transparent pixels turn black in the JPEG
          expect(Cropper).toHaveBeenCalledWith(document.querySelector('#cropping-image'), {
            viewMode: 1,
            zoomable: false,
            autoCropArea: 0.9,
          })
        })

        it('emits the cropped JPEG with its aspect ratio and closes the cropper', async () => {
          await wrapper.vm.cropImage()
          expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg')
          const [[croppedFile]] = wrapper.emitted('addHeroImage').slice(-1)
          expect(croppedFile).toBeInstanceOf(File)
          expect(croppedFile.name).toBe('photo.jpg')
          expect(croppedFile.type).toBe('image/jpeg')
          expect(wrapper.emitted('addImageAspectRatio').slice(-1)).toEqual([[3]])
          expect(wrapper.emitted('addImageType').slice(-1)).toEqual([['image/jpeg']])
          expect(cropper.destroy).toHaveBeenCalled()
        })

        it('rejects a crop that is too narrow and emits nothing', async () => {
          canvas.width = 20
          await wrapper.vm.cropImage()
          expect(mocks.$toast.error).toHaveBeenCalledWith(
            'contribution.teaserImage.errors.aspect-ratio-too-small',
          )
          expect(wrapper.emitted('addHeroImage')).toEqual([[jpeg]])
          expect(wrapper.emitted('addImageType')).toEqual([['image/jpeg']])
          expect(cropper.destroy).not.toHaveBeenCalled()
        })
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
