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

    describe('image actions', () => {
      const jpeg = { type: 'image/jpeg', name: 'photo.jpg' }
      const png = { type: 'image/png', name: 'graphic.png' }
      const gif = { type: 'image/gif', name: 'animation.gif' }
      // the latest state reported to the image actions beside the image
      const actions = () => wrapper.emitted('actionsChange').slice(-1)[0][0]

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

      it('offers nothing without an image', () => {
        expect(actions()).toEqual({ canCrop: false, cropping: false })
      })

      it('offers cropping for a JPEG', async () => {
        await upload(jpeg)
        expect(actions()).toEqual({ canCrop: true, cropping: false })
      })

      it('offers cropping for a PNG', async () => {
        await upload(png)
        expect(actions()).toEqual({ canCrop: true, cropping: false })
      })

      it('offers no cropping for a GIF, whose animation a crop would lose', async () => {
        await upload(gif)
        expect(actions()).toEqual({ canCrop: false, cropping: false })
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
          wrapper.vm.deleteImage()
          await wrapper.setProps({ hasImage: false })
        })

        it('offers no cropping', () => {
          expect(actions()).toEqual({ canCrop: false, cropping: false })
        })

        it('emits an empty image', () => {
          expect(wrapper.emitted('addHeroImage')).toEqual([[jpeg], [null]])
          expect(wrapper.emitted('addImageType')).toEqual([['image/jpeg'], [null]])
        })

        it('offers no cropping for a following GIF', async () => {
          await upload(gif)
          expect(actions()).toEqual({ canCrop: false, cropping: false })
        })
      })

      it('offers no cropping for a GIF that replaces a JPEG', async () => {
        await upload(jpeg)
        await upload(gif)
        expect(actions()).toEqual({ canCrop: false, cropping: false })
      })

      it('offers no cropping when the parent drops the image', async () => {
        await upload(jpeg)
        await wrapper.setProps({ hasImage: false })
        expect(actions()).toEqual({ canCrop: false, cropping: false })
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
          cropper = {
            getCroppedCanvas: jest.fn(() => canvas),
            destroy: jest.fn(),
            getData: jest.fn(() => ({})),
          }
          // Cropper.js loads the image first and says `ready` once it can crop it.
          Cropper.mockImplementation((_image, options) => {
            Promise.resolve().then(() => options.ready?.())
            return cropper
          })
          await upload(jpeg)
          wrapper.vm.initCropper()
          await wrapper.vm.$nextTick()
        })

        afterEach(() => {
          wrapper.destroy()
        })

        it('opens the cropper on the uploaded image, with the crop box kept on the image', () => {
          // viewMode 1: the crop box cannot leave the image, so no transparent pixels turn black in the JPEG
          expect(Cropper).toHaveBeenCalledWith(
            document.querySelector('#cropping-image'),
            expect.objectContaining({ viewMode: 1, zoomable: false, autoCropArea: 0.9 }),
          )
        })

        // Switching between the phone and the desktop layout while cropping: Cropper.js' own
        // resize left the image sticking out of the cropper, so it is built anew instead, from
        // the crop the user chose.
        describe('when the window is resized', () => {
          const options = (call) => Cropper.mock.calls[call][1]
          const chosen = { x: 20, y: 10, width: 200, height: 100, rotate: 0, scaleX: 1, scaleY: 1 }

          beforeEach(() => {
            jest.useFakeTimers()
            cropper.getData = jest.fn(() => chosen)
            Cropper.mockClear()
            wrapper.vm.createCropper(document.querySelector('#cropping-image'))
            options(0).cropend()
          })

          afterEach(() => {
            jest.useRealTimers()
          })

          it('leaves the resize to this component, not to Cropper.js', () => {
            expect(options(0).responsive).toBe(false)
          })

          it('builds the cropper anew once the size has settled, keeping the chosen crop', () => {
            window.dispatchEvent(new Event('resize'))
            window.dispatchEvent(new Event('resize'))
            expect(Cropper).toHaveBeenCalledTimes(1)

            jest.advanceTimersByTime(150)

            expect(cropper.destroy).toHaveBeenCalledTimes(1)
            expect(Cropper).toHaveBeenCalledTimes(2)
            expect(options(1).data).toEqual(chosen)
          })

          it('keeps a drag under way: the crop as it is when the cropper is built anew', async () => {
            await wrapper.vm.$nextTick()
            const dragging = { ...chosen, x: 60 }
            cropper.getData = jest.fn(() => dragging)

            window.dispatchEvent(new Event('resize'))
            jest.advanceTimersByTime(150)

            expect(options(1).data).toEqual(dragging)
          })

          it('keeps a drag under way through two rebuilds before the first is ready', async () => {
            await wrapper.vm.$nextTick()
            const dragging = { ...chosen, x: 60 }
            cropper.getData = jest.fn(() => dragging)
            window.dispatchEvent(new Event('resize'))
            jest.advanceTimersByTime(150)

            window.dispatchEvent(new Event('resize'))
            jest.advanceTimersByTime(150)

            expect(options(1).data).toEqual(dragging)
            expect(options(2).data).toEqual(dragging)
          })

          it('keeps the crop it had while a cropper built anew is still loading', () => {
            window.dispatchEvent(new Event('resize'))
            jest.advanceTimersByTime(150)
            cropper.getData = jest.fn(() => ({ x: 0, y: 0, width: 0, height: 0 }))

            window.dispatchEvent(new Event('resize'))
            jest.advanceTimersByTime(150)

            expect(options(2).data).toEqual(chosen)
          })

          it('does not crop while a cropper built anew is still loading', async () => {
            window.dispatchEvent(new Event('resize'))
            jest.advanceTimersByTime(150)

            wrapper.vm.cropImage()

            expect(cropper.getCroppedCanvas).not.toHaveBeenCalled()
            expect(wrapper.vm.isLoadingImage).toBe(false)

            await wrapper.vm.$nextTick()
            wrapper.vm.cropImage()

            expect(cropper.getCroppedCanvas).toHaveBeenCalled()
          })

          it('ignores a cropper that was replaced before it finished loading', async () => {
            const first = cropper
            window.dispatchEvent(new Event('resize'))
            cropper = { ...first, getData: jest.fn(() => ({ x: 99 })) }
            Cropper.mockImplementation(() => cropper)
            jest.advanceTimersByTime(150)

            options(0).ready()

            expect(wrapper.vm.cropperReady).toBe(false)
            expect(wrapper.vm.cropData).toEqual(chosen)
          })

          it('no longer follows resizes once the cropper is closed', () => {
            wrapper.vm.closeCropper()
            Cropper.mockClear()

            window.dispatchEvent(new Event('resize'))
            jest.advanceTimersByTime(150)

            expect(Cropper).not.toHaveBeenCalled()
          })

          it('no longer follows resizes once it is destroyed', () => {
            window.dispatchEvent(new Event('resize'))
            wrapper.destroy()
            Cropper.mockClear()

            jest.advanceTimersByTime(150)
            window.dispatchEvent(new Event('resize'))
            jest.advanceTimersByTime(150)

            expect(Cropper).not.toHaveBeenCalled()
          })
        })

        it('reports that it is cropping', () => {
          expect(actions()).toEqual({ canCrop: true, cropping: true })
        })

        // #11411: the cropper takes the height of the image at the full width, not the height of
        // the image it lies on, which a phone renders too low for it.
        it('takes the height itself while cropping, at the aspect ratio of the image', () => {
          expect(wrapper.classes()).toContain('--cropping')
          expect(wrapper.find('.crop-overlay').element.style.aspectRatio).toBe('2')
        })

        it('follows the aspect ratio of a cropped image the next time', async () => {
          await wrapper.vm.cropImage()
          await wrapper.vm.$nextTick()
          expect(wrapper.classes()).not.toContain('--cropping')
          expect(wrapper.find('.crop-overlay').element.style.aspectRatio).toBe('3')
        })

        it('forgets the aspect ratio of a deleted image', async () => {
          wrapper.vm.deleteImage()
          await wrapper.vm.$nextTick()
          expect(wrapper.find('.crop-overlay').element.style.aspectRatio).toBe('')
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
          expect(actions()).toEqual({ canCrop: true, cropping: false })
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

        it('clears the spinner after a crop that is too narrow', async () => {
          canvas.width = 20
          await wrapper.vm.cropImage()
          expect(wrapper.vm.isLoadingImage).toBe(false)
        })

        describe('when the crop is still being converted', () => {
          // toBlob calls back asynchronously; hold the callback to act in between
          let finishConversion

          beforeEach(() => {
            canvas.toBlob = jest.fn((callback) => {
              finishConversion = () => callback(blob)
            })
            wrapper.vm.cropImage()
          })

          it('shows the spinner', () => {
            expect(wrapper.vm.isLoadingImage).toBe(true)
          })

          it('ignores the late crop after a cancel and clears the spinner', () => {
            wrapper.vm.closeCropper()
            finishConversion()
            expect(wrapper.emitted('addHeroImage')).toEqual([[jpeg]])
            expect(wrapper.vm.isLoadingImage).toBe(false)
          })

          it('does not bring a deleted image back and clears the spinner', () => {
            wrapper.vm.closeCropper()
            wrapper.vm.deleteImage()
            finishConversion()
            expect(wrapper.emitted('addHeroImage')).toEqual([[jpeg], [null]])
            expect(wrapper.vm.isLoadingImage).toBe(false)
          })

          it('does not bring the image back when it is deleted right away', () => {
            wrapper.vm.deleteImage()
            finishConversion()
            expect(wrapper.emitted('addHeroImage')).toEqual([[jpeg], [null]])
            expect(wrapper.vm.isLoadingImage).toBe(false)
          })
        })

        it('saves a cropped PNG as PNG, keeping its transparency', async () => {
          wrapper.vm.closeCropper()
          await upload(png)
          wrapper.vm.initCropper()
          await wrapper.vm.$nextTick()
          await wrapper.vm.cropImage()
          expect(canvas.toBlob).toHaveBeenLastCalledWith(expect.any(Function), 'image/png')
          const [[croppedFile]] = wrapper.emitted('addHeroImage').slice(-1)
          expect(croppedFile.name).toBe('graphic.png')
          expect(croppedFile.type).toBe('image/png')
          expect(wrapper.emitted('addImageType').slice(-1)).toEqual([['image/png']])
        })

        it('closes the cropper on cancel without emitting an image', async () => {
          wrapper.vm.closeCropper()
          await wrapper.vm.$nextTick()
          expect(cropper.destroy).toHaveBeenCalled()
          expect(wrapper.emitted('addHeroImage')).toEqual([[jpeg]])
          expect(actions()).toEqual({ canCrop: true, cropping: false })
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
