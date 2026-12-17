<template>
  <div class="layout-blank">
    <div class="layout-content">
      <div class="ds-container ds-container-x-large">
        <div>
          <nuxt />
        </div>
      </div>
    </div>
    <page-footer :is-sticky="false" />
    <div id="overlay" />
  </div>
</template>

<script>
import seo from '~/mixins/seo'
import PageFooter from '~/components/PageFooter/PageFooter'

export default {
  components: {
    PageFooter,
  },
  mixins: [seo],
  methods: {
    redirectToRoot() {
      this.$router.replace('/')
    },
  },
}
</script>

<style>
/* The footer ends the column, below the content (#8630). 100vh is the LARGE viewport on a phone, as
   tall as the screen with the browser's toolbar hidden: while the toolbar shows, the column was
   that much taller than the screen and pushed the footer below it (#10684). 100dvh follows the
   toolbar; 100vh stays for browsers without it. */
.layout-blank {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}

.layout-content {
  flex: 1;
}

.layout-blank > .layout-content > .ds-container > div {
  padding: 5rem 2rem;
}

@media only screen and (max-width: 500px) {
  .layout-blank > .layout-content > .ds-container > div {
    padding: 3rem 0;
  }
}
</style>
