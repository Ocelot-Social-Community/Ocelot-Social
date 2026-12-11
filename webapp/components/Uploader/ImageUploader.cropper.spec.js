import { mount } from '@vue/test-utils'
import Cropper from 'cropperjs'
import ImageUploader from './ImageUploader.vue'

jest.mock('cropperjs')

const localVue = global.localVue

describe('ImageUploader.vue cropper', () => {
  let wrapper
  let originalCreateObjectURL

  beforeEach(() => {
    // jsdom has no URL.createObjectURL, so it is stubbed and put back afterwards
    originalCreateObjectURL = global.URL.createObjectURL
    global.URL.createObjectURL = jest.fn(() => 'blob:image')
    // initCropper looks the image up in the document
    wrapper = mount(ImageUploader, {
      localVue,
      mocks: { $t: (key) => key, $toast: { error: jest.fn() } },
      attachTo: document.body,
    })
    wrapper.setData({ file: { type: 'image/jpeg', name: 'photo.jpg' } })
    wrapper.vm.initCropper()
  })

  afterEach(() => {
    wrapper.destroy()
    global.URL.createObjectURL = originalCreateObjectURL
  })

  it('keeps the crop box on the image', () => {
    // viewMode 1: the crop box cannot leave the image, so no transparent pixels turn black in the JPEG
    expect(Cropper).toHaveBeenCalledWith(document.querySelector('#cropping-image'), {
      viewMode: 1,
      zoomable: false,
      autoCropArea: 0.9,
    })
  })
})
