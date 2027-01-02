<template>
  <div class="ds-mb-large ds-space-centered">
    <os-empty-state
      size="md"
      src="/img/empty/events.svg"
      :message="$t('components.registration.signup.unavailable')"
    />
    <slot></slot>
    <div class="ds-my-xxx-small"></div>
  </div>
</template>

<script>
import { OsEmptyState } from '@ocelot-social/ui'

export default {
  name: 'RegistrationSlideNoPublic',
  components: {
    OsEmptyState,
  },
  props: {
    sliderData: { type: Object, required: true },
  },
  mounted: function () {
    this.sliderData.setSliderValuesCallback(true, {
      sliderSettings: { buttonSliderCallback: this.onNextClick },
    })
  },
  methods: {
    onNextClick() {
      this.$router.push('/login')
      return true
    },
  },
}
</script>
