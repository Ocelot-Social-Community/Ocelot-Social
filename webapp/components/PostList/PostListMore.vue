<template>
  <!-- The infinite loader of a post list: a spinner while the next page loads, and a way to try
       again when it failed (instead of the loader's own English text). -->
  <infinite-loading class="post-list-more" @infinite="load">
    <!-- While a try again is on its way, the loader shows this slot: the message stays where it
         is, with the button busy, instead of a smaller spinner. Swapping them made the page
         shorter and longer again, which scrolled it and showed and hid the header. The message
         is the same for every failure; what tells them apart is their cause, and the icon: no
         connection, or anything else. -->
    <template #spinner>
      <hc-empty
        v-if="retrying"
        class="post-list-more__error"
        margin="large"
        :icon="failure.icon"
        :message="failedMessage"
      >
        <p v-if="failure.cause" class="ds-text ds-text-soft ds-text-size-small">
          {{ failure.cause }}
        </p>
        <os-button variant="primary" appearance="outline" loading>
          {{ $t('postList.retry') }}
        </os-button>
      </hc-empty>
      <os-spinner v-else size="lg" :class="spinnerClass" :aria-label="$t('client-only.loading')" />
    </template>
    <template #error="{ trigger }">
      <hc-empty
        class="post-list-more__error"
        data-test="post-list-more-error"
        margin="large"
        :icon="failure.icon"
        :message="failedMessage"
      >
        <p v-if="failure.cause" class="ds-text ds-text-soft ds-text-size-small">
          {{ failure.cause }}
        </p>
        <os-button variant="primary" appearance="outline" @click="retry(trigger)">
          {{ $t('postList.retry') }}
        </os-button>
      </hc-empty>
    </template>
  </infinite-loading>
</template>

<script>
import { OsButton, OsSpinner } from '@ocelot-social/ui'
import HcEmpty from '~/components/Empty/Empty'

// How long a try again shows itself busy at least: offline it fails at once, and a button that
// is busy for a few milliseconds looks as if the click did nothing.
export const MIN_RETRY_MS = 600

export default {
  name: 'PostListMore',
  components: { HcEmpty, OsButton, OsSpinner },
  props: {
    spinnerClass: { type: String, default: null },
    // What failed to load, for a list of something else than posts.
    message: { type: String, default: null },
  },
  data: () => ({ retrying: false, failure: { icon: 'docs', cause: null } }),
  computed: {
    failedMessage() {
      return this.message || this.$t('postList.loadMoreFailed')
    },
  },
  beforeDestroy() {
    clearTimeout(this.failTimer)
  },
  methods: {
    // Passes the loader's ask on, with a `$state` that also tells this component how it ended.
    load($state) {
      this.asked = true
      const startedAt = Date.now()
      const settled = () => {
        this.retrying = false
        this.failure = { icon: 'docs', cause: null }
      }
      const failed = (error) => {
        this.retrying = false
        this.failure = this.failureOf(error)
        $state.error()
      }
      this.$emit('infinite', {
        ...$state,
        loaded: () => {
          settled()
          $state.loaded()
        },
        complete: () => {
          settled()
          $state.complete()
        },
        error: (error) => {
          if (!this.retrying) return failed(error)
          this.failTimer = setTimeout(
            () => failed(error),
            Math.max(0, MIN_RETRY_MS - (Date.now() - startedAt)),
          )
        },
      })
    },
    // Why the page failed: no connection, or what the server answered. Only an error from the
    // backend call has a message for the user (a translated one); any other would show its
    // internal, English text — the console has it (fetchMorePage).
    failureOf(error) {
      const fromBackend = error && (error.networkError || error.graphQLErrors?.length)
      return {
        icon: error?.networkError ? 'offline' : 'docs',
        cause: fromBackend ? this.$backendError(error) : null,
      }
    },
    retry(trigger) {
      this.asked = false
      this.retrying = true
      trigger()
      // The loader asks only while it is in view; if it did not, nothing is on its way.
      if (!this.asked) this.retrying = false
    },
  },
}
</script>

<style>
/* The loader styles its error slot inline (padding, font size, colour), its spinner slot not:
   the same message in both would differ in height, and the page jump all the same. */
.post-list-more .infinite-status-prompt {
  padding: 0 !important;
  color: inherit !important;
  font-size: inherit !important;
}

.post-list-more__error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-x-small);
  margin-bottom: var(--space-large);
  text-align: center;
}

.post-list-more__error .hc-empty {
  margin-bottom: 0;
}
</style>
