<template>
  <div>
    <div class="ds-my-small">
      <h1 class="ds-heading ds-heading-h1">
        {{ heading }}
      </h1>
      <h2
        v-if="
          contribution && contribution.group && contribution.group.id && contribution.group.slug
        "
        class="ds-heading ds-heading-h2"
      >
        {{ $t('post.editPost.forGroup.title') }}
        <nuxt-link
          :to="{
            name: 'groups-id-slug',
            params: { slug: contribution.group.slug, id: contribution.group.id },
          }"
        >
          {{ contribution.group.name }}
        </nuxt-link>
      </h2>
    </div>
    <div class="ds-my-large"></div>
    <div class="ds-flex ds-flex-gap-small post-edit-layout">
      <div class="post-edit-layout__sidebar">
        <os-menu :routes="routes" link-tag="a" :matcher="postTypeMatcher">
          <os-menu-item
            @click.prevent="switchPostType($event, item)"
            slot="menuitem"
            slot-scope="item"
            :route="item.route"
          >
            {{ item.route.name }}
          </os-menu-item>
        </os-menu>
      </div>
      <div class="post-edit-layout__main">
        <contribution-form
          ref="contributionForm"
          :contribution="contribution"
          :group="contribution && contribution.group ? contribution.group : null"
          :post-type="currentPostType"
          :cancel-to="cancelReturnPath"
        />
      </div>
    </div>
    <confirm-modal
      v-if="showLeaveConfirmModal"
      :modalData="leaveConfirmModalData"
      @close="showLeaveConfirmModal = false"
    />
  </div>
</template>

<script>
import { OsMenu, OsMenuItem } from '@ocelot-social/ui'
import ContributionForm from '~/components/ContributionForm/ContributionForm.vue'
import ConfirmModal from '~/components/Modal/ConfirmModal'
import PostQuery from '~/graphql/PostQuery'
import { mapGetters } from 'vuex'
import confirmLeaveIfUnsavedChanges from '~/mixins/confirmLeaveIfUnsavedChanges'

export default {
  mixins: [confirmLeaveIfUnsavedChanges],
  components: {
    ContributionForm,
    ConfirmModal,
    OsMenu,
    OsMenuItem,
  },
  computed: {
    ...mapGetters({
      user: 'auth/user',
    }),
    heading() {
      return this.currentPostType === 'Event'
        ? this.$t('post.editPost.event')
        : this.$t('post.editPost.title')
    },
    routes() {
      return [
        { name: this.$t('post.article'), path: '#', type: 'Article' },
        { name: this.$t('post.event'), path: '#', type: 'Event' },
      ]
    },
    postTypeMatcher() {
      const current = this.currentPostType
      return (_url, route) => route.type === current
    },
  },
  data() {
    return {
      contribution: {
        postType: ['Article'],
      },
      currentPostType: 'Article',
      // Where "Cancel" should return to — see ContributionForm.vue's own
      // cancelTo prop doc comment. '/' covers the no-real-referrer case
      // (e.g. a fresh direct load), same as beforeRouteEnter's own fallback
      // below.
      cancelReturnPath: '/',
    }
  },
  // Unlike pages/post/create/_type.vue, switchPostType here never navigates
  // (it just flips currentPostType locally), so there's no remount to
  // survive — setting this directly on the instance via next(vm => …) is
  // enough.
  beforeRouteEnter(_to, from, next) {
    next((vm) => {
      vm.cancelReturnPath = from.fullPath || '/'
    })
  },
  async asyncData(context) {
    const {
      app,
      store,
      error,
      params: { id },
    } = context
    const client = app.apolloProvider.defaultClient
    const {
      data: {
        Post: [contribution],
      },
    } = await client.query({
      query: PostQuery(app.$i18n),
      variables: { id },
    })
    if (contribution.author.id !== store.getters['auth/user'].id) {
      error({ statusCode: 403, message: 'error-pages.cannot-edit-post' })
    }
    return { contribution, currentPostType: contribution.postType?.[0] || 'Article' }
  },
  methods: {
    // Delegates entirely to ContributionForm — it already compares
    // currentPostType (passed through as its own postType prop) against
    // what was actually saved, alongside its own field tracking. See its
    // postTypeChanged computed.
    hasUnsavedChanges() {
      return !!this.$refs.contributionForm?.hasUnsavedChanges
    },
    switchPostType(_event, item) {
      this.currentPostType = item.route.type
    },
  },
}
</script>

<style scoped>
.ds-heading {
  margin-top: 0;
}

.post-edit-layout__sidebar,
.post-edit-layout__main {
  flex: 0 0 100%;
  width: 100%;
}
@media (--vp-tablet-up) {
  .post-edit-layout__sidebar {
    flex: 0 0 var(--size-width-form-sidebar);
    width: var(--size-width-form-sidebar);
  }
  .post-edit-layout__main {
    flex: 1 0 0;
  }
}
</style>
