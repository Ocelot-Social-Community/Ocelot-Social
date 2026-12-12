<template>
  <div class="image-uploader">
    <vue-dropzone
      v-show="!showCropper && !hasImage"
      id="postdropzone"
      :options="dropzoneOptions"
      :use-custom-slot="true"
      @vdropzone-file-added="fileAdded"
    >
      <os-spinner v-if="isLoadingImage" size="lg" />
      <os-icon v-else-if="!hasImage" size="lg" :icon="icons.image" />
      <div v-if="!hasImage" class="supported-formats">
        {{ $t('contribution.teaserImage.supportedFormats') }}
      </div>
    </vue-dropzone>
    <div v-show="!showCropper && hasImage">
      <os-button
        class="delete-image-button"
        variant="danger"
        appearance="filled"
        circle
        data-test="delete-button"
        :title="$t('actions.delete')"
        :aria-label="$t('actions.delete')"
        @click.stop="deleteImage"
      >
        <template #icon>
          <os-icon :icon="icons.trash" />
        </template>
      </os-button>
    </div>
    <div v-show="!showCropper && hasImage && imageCanBeCropped" class="crop-overlay">
      <os-button
        class="crop-confirm"
        variant="primary"
        data-test="crop-button"
        @click="initCropper"
      >
        {{ $t('contribution.teaserImage.cropImage') }}
      </os-button>
    </div>
    <div v-show="showCropper" class="crop-overlay">
      <img id="cropping-image" />
      <os-button class="crop-confirm" variant="primary" @click="cropImage">
        {{ $t('contribution.teaserImage.cropperConfirm') }}
      </os-button>
      <os-button
        class="crop-cancel"
        variant="danger"
        appearance="filled"
        circle
        size="sm"
        :title="$t('actions.cancel')"
        :aria-label="$t('actions.cancel')"
        @click="closeCropper"
      >
        <template #icon>
          <os-icon :icon="icons.close" />
        </template>
      </os-button>
    </div>
  </div>
</template>

<script>
import { OsButton, OsIcon, OsSpinner } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import Cropper from 'cropperjs'
import VueDropzone from 'nuxt-dropzone'
import 'cropperjs/dist/cropper.css'

const minAspectRatio = 0.3

export default {
  components: {
    OsButton,
    OsIcon,
    OsSpinner,
    VueDropzone,
  },
  props: {
    hasImage: {
      type: Boolean,
      default: false,
    },
  },
  data() {
    return {
      dropzoneOptions: {
        url: () => '',
        maxFilesize: 5.0,
        previewTemplate: '<span class="no-preview" />',
        acceptedFiles: '.png,.jpg,.jpeg,.gif',
      },
      cropper: null,
      file: null,
      showCropper: false,
      imageCanBeCropped: false,
      isLoadingImage: false,
    }
  },
  created() {
    this.icons = iconRegistry
  },
  methods: {
    onUnSupportedFormat(message) {
      this.$toast.error(message)
    },
    addImageProcess(src) {
      return new Promise((resolve, reject) => {
        const img = new Image()
        img.onload = () => resolve(img)
        img.onerror = reject
        img.src = src
      })
    },
    async fileAdded(file) {
      const supportedFormats = ['image/jpg', 'image/jpeg', 'image/png', 'image/gif']
      if (supportedFormats.indexOf(file.type) < 0) {
        this.onUnSupportedFormat(this.$t('contribution.teaserImage.errors.unSupported-file-format'))
        this.$nextTick(() => {
          this.isLoadingImage = false
        })
        return null
      }
      const imageURL = URL.createObjectURL(file)
      const image = await this.addImageProcess(imageURL)
      const aspectRatio = image.width / image.height
      if (aspectRatio < minAspectRatio) {
        this.aspectRatioError()
        return null
      }
      this.saveImage(aspectRatio, file, file.type)
      this.file = file
      // Only JPEGs can be cropped; set it on every upload so a previous JPEG doesn't leak into the next file
      this.imageCanBeCropped = file.type === 'image/jpeg'
      this.$nextTick(() => {
        this.isLoadingImage = false
      })
    },
    initCropper() {
      this.showCropper = true
      const imageElement = document.querySelector('#cropping-image')
      imageElement.src = URL.createObjectURL(this.file)
      this.cropper = new Cropper(imageElement, { viewMode: 1, zoomable: false, autoCropArea: 0.9 })
    },
    cropImage() {
      this.isLoadingImage = true
      const onCropComplete = (aspectRatio, imageFile, imageType) => {
        this.saveImage(aspectRatio, imageFile, imageType)
        this.$nextTick(() => {
          this.isLoadingImage = false
        })
        this.closeCropper()
      }
      // The crop button is only offered for JPEGs (imageCanBeCropped)
      const canvas = this.cropper.getCroppedCanvas()
      canvas.toBlob((blob) => {
        const imageAspectRatio = canvas.width / canvas.height
        if (imageAspectRatio < minAspectRatio) {
          this.aspectRatioError()
          return
        }
        const croppedImageFile = new File([blob], this.file.name, { type: this.file.type })
        onCropComplete(imageAspectRatio, croppedImageFile, 'image/jpeg')
      }, 'image/jpeg')
    },
    closeCropper() {
      this.showCropper = false
      this.cropper.destroy()
    },
    aspectRatioError() {
      this.$toast.error(this.$t('contribution.teaserImage.errors.aspect-ratio-too-small'))
    },
    saveImage(aspectRatio = 1.0, file, fileType) {
      this.$emit('addImageAspectRatio', aspectRatio)
      this.$emit('addHeroImage', file)
      this.$emit('addImageType', fileType)
    },
    deleteImage() {
      this.file = null
      this.imageCanBeCropped = false
      this.$emit('addHeroImage', null)
      this.$emit('addImageAspectRatio', null)
      this.$emit('addImageType', null)
    },
  },
}
</script>
<style>
.image-uploader {
  position: relative;
  min-height: var(--size-image-uploader-min-height);

  .image + & {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    left: 0;
  }

  &:only-child {
    background-color: var(--background-color-softest);
  }

  &:disabled {
    pointer-events: none;
  }

  > .crop-overlay {
    width: 100%;
    height: 100%;
    min-height: var(--size-image-cropper-min-height);
    max-height: var(--size-image-cropper-max-height);
    font-size: var(--font-size-base);

    > .img {
      display: block;
      max-width: 100%;
    }

    > .crop-confirm {
      position: absolute !important;
      left: var(--space-x-small);
      top: var(--space-x-small);
      z-index: var(--z-index-surface);
    }

    > .crop-cancel {
      position: absolute !important;
      right: var(--space-x-small) !important;
      top: var(--space-x-small) !important;
      z-index: var(--z-index-surface);
    }
  }

  .delete-image-button {
    position: absolute !important;
    top: var(--space-small) !important;
    right: var(--space-small) !important;
    z-index: var(--z-index-surface);
    cursor: pointer;
  }

  .dz-message {
    position: absolute;
    display: flex;
    justify-content: center;
    align-items: center;
    width: 100%;
    height: 100%;
    z-index: var(--z-index-surface);
    cursor: pointer;

    &:hover {
      > .os-icon {
        opacity: var(--opacity-base);
      }
    }

    > .os-icon {
      position: absolute;
      padding: var(--space-small);
      border-radius: 100%;
      border: var(--border-size-base) dashed var(--border-color-strong);
      background-color: var(--background-color-soft);
      font-size: var(--size-icon-large);
      opacity: var(--opacity-soft);
    }

    > .supported-formats {
      margin-top: 150px;
      font-weight: bold;
    }
  }
}
</style>
