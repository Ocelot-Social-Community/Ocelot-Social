<template>
  <div :class="['image-uploader', showCropper && '--cropping']">
    <vue-dropzone
      v-show="!showCropper && !hasImage"
      id="postdropzone"
      :options="dropzoneOptions"
      :use-custom-slot="true"
      @vdropzone-file-added="fileAdded"
    >
      <os-spinner v-if="isLoadingImage" size="lg" :aria-label="$t('client-only.loading')" />
      <os-icon v-else-if="!hasImage" size="lg" :icon="icons.image" />
      <div v-if="!hasImage" class="supported-formats">
        {{ $t('contribution.teaserImage.supportedFormats') }}
      </div>
    </vue-dropzone>
    <div v-show="showCropper" class="crop-overlay" :style="{ aspectRatio: imageAspectRatio }">
      <img id="cropping-image" />
    </div>
  </div>
</template>

<script>
import { OsIcon, OsSpinner } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import Cropper from 'cropperjs'
import VueDropzone from 'nuxt-dropzone'
import 'cropperjs/dist/cropper.css'

const minAspectRatio = 0.3
// A cropped image is drawn on a canvas and saved in its own format. Not GIF: the canvas holds only
// its first frame, the animation would be lost.
const croppableTypes = ['image/jpeg', 'image/png']

export default {
  components: {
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
      // The crop the user chose, in image coordinates — what a cropper built anew starts from.
      cropData: null,
      // Whether Cropper.js has loaded the image and can crop it.
      cropperReady: false,
      file: null,
      showCropper: false,
      imageCanBeCropped: false,
      isLoadingImage: false,
      pendingCrop: null,
      // Of the image as it is now: the cropper takes the height it has at the full width.
      imageAspectRatio: null,
    }
  },
  computed: {
    // What the image actions beside the image may offer; ImageActions renders them
    actions() {
      return {
        canCrop: this.hasImage && this.imageCanBeCropped,
        cropping: this.showCropper,
      }
    },
  },
  watch: {
    actions: {
      handler(actions) {
        this.$emit('actionsChange', actions)
      },
      immediate: true,
    },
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
      // Set on every upload, so a previous croppable image doesn't leak into the next file
      this.imageCanBeCropped = croppableTypes.includes(file.type)
      this.$nextTick(() => {
        this.isLoadingImage = false
      })
    },
    initCropper() {
      this.showCropper = true
      const imageElement = document.querySelector('#cropping-image')
      imageElement.src = URL.createObjectURL(this.file)
      this.createCropper(imageElement)
      window.addEventListener('resize', this.recreateCropperOnResize)
    },
    /**
     * A new Cropper.js on the image, starting from `data` — the crop the user chose, in image
     * coordinates — where there is one.
     *
     * Not Cropper.js' own reaction to a resize (`responsive`): it fits the image into the new size
     * but limits it by the crop box of the OLD size, and with `restore` it scales both by one
     * factor. The cropper's height follows the image within bounds, so switching between the
     * phone and the desktop layout changes its aspect ratio too, and the image stuck out of the
     * cropper either way. Built anew it starts from the cropper as it is now.
     */
    createCropper(imageElement, data) {
      this.cropperReady = false
      // Its events count only while it is the cropper on screen, not after it was closed or
      // replaced by one built anew.
      const current = () => this.cropper === cropper
      const cropper = new Cropper(imageElement, {
        viewMode: 1,
        zoomable: false,
        autoCropArea: 0.9,
        responsive: false,
        data,
        ready: () => {
          if (!current()) return
          this.cropperReady = true
          this.cropData = cropper.getData()
        },
        cropend: () => {
          if (current()) this.cropData = cropper.getData()
        },
      })
      this.cropper = cropper
    },
    // Once the size has settled: a resize sends many events, and each would build it anew.
    recreateCropperOnResize() {
      clearTimeout(this.resizeTimer)
      this.resizeTimer = setTimeout(() => {
        if (!this.cropper) return
        const imageElement = document.querySelector('#cropping-image')
        // The crop as it is right now — a drag may be under way, and `cropData` only knows the
        // last one that ended. A cropper still loading has none yet: then the last one kept.
        const data = this.cropperReady ? this.cropper.getData() : this.cropData
        // Kept as the fallback too: a second rebuild before this one is ready starts from it.
        this.cropData = data
        this.cropper.destroy()
        this.createCropper(imageElement, data)
      }, 150)
    },
    cropImage() {
      // Until Cropper.js has loaded the image — at the start, and again after a resize built it
      // anew — it has nothing to cut out: getCroppedCanvas() answers null.
      if (!this.cropperReady) return
      this.isLoadingImage = true
      // toBlob calls back asynchronously; a cancel or delete in between makes this crop stale
      const crop = Symbol('crop')
      this.pendingCrop = crop
      // Only offered for croppableTypes (imageCanBeCropped); a PNG keeps its transparency
      const { file } = this
      const { type } = file
      const canvas = this.cropper.getCroppedCanvas()
      canvas.toBlob((blob) => {
        if (this.pendingCrop !== crop) return
        this.pendingCrop = null
        this.isLoadingImage = false
        const imageAspectRatio = canvas.width / canvas.height
        if (imageAspectRatio < minAspectRatio) {
          this.aspectRatioError()
          return
        }
        const croppedImageFile = new File([blob], file.name, { type })
        this.saveImage(imageAspectRatio, croppedImageFile, type)
        this.closeCropper()
      }, type)
    },
    closeCropper() {
      this.cancelPendingCrop()
      this.showCropper = false
      this.stopFollowingResizes()
      this.cropData = null
      this.cropperReady = false
      this.cropper.destroy()
      this.cropper = null
    },
    stopFollowingResizes() {
      window.removeEventListener('resize', this.recreateCropperOnResize)
      clearTimeout(this.resizeTimer)
    },
    cancelPendingCrop() {
      this.pendingCrop = null
      this.isLoadingImage = false
    },
    aspectRatioError() {
      this.$toast.error(this.$t('contribution.teaserImage.errors.aspect-ratio-too-small'))
    },
    saveImage(aspectRatio = 1.0, file, fileType) {
      this.imageAspectRatio = aspectRatio
      this.$emit('addImageAspectRatio', aspectRatio)
      this.$emit('addHeroImage', file)
      this.$emit('addImageType', fileType)
    },
    deleteImage() {
      this.cancelPendingCrop()
      this.file = null
      this.imageCanBeCropped = false
      this.imageAspectRatio = null
      this.$emit('addHeroImage', null)
      this.$emit('addImageAspectRatio', null)
      this.$emit('addImageType', null)
    },
  },
  beforeDestroy() {
    this.stopFollowingResizes()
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

  /* While cropping, the cropper sets the height, not the image it lies on (#11411): on a phone a
     landscape image is only about 200px high, and the cropper of at least 400px was cut off by
     the card. The image is hidden meanwhile (ContributionForm); the cropper shows it itself. */
  .image + &.--cropping {
    position: relative;
  }

  &:only-child {
    background-color: var(--background-color-softest);
  }

  &:disabled {
    pointer-events: none;
  }

  /* Its height is the image's at the full width (aspect-ratio, set from the image), within these
     bounds; Cropper.js fits the image into it (viewMode 1). Never taller than most of the screen,
     so a portrait image and its crop box fit on a phone too. */
  > .crop-overlay {
    width: 100%;
    min-height: min(var(--size-image-cropper-min-height), 75vh);
    max-height: min(var(--size-image-cropper-max-height), 75vh);
    font-size: var(--font-size-base);

    /* The image Cropper.js starts from, and shows again for a moment whenever it measures the
       cropper anew (on a resize): unbounded, the image at its natural width widened the cropper,
       and the image was fitted into a box wider than the screen. */
    > img {
      display: block;
      max-width: 100%;
    }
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
