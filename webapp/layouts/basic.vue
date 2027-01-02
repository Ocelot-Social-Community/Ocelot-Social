<template>
  <div class="layout-blank">
    <div class="main-navigation">
      <div
        class="ds-container ds-container-x-large main-navigation-container"
        style="padding: 10px 10px"
      >
        <div class="ds-flex ds-flex-centered main-navigation-flex">
          <div style="flex: 0 0 5.5%; width: 5.5%"></div>
          <div style="flex: 0 0 20%; width: 20%; flex-grow: 1">
            <a @click="redirectToRoot">
              <logo logoType="header" />
            </a>
          </div>
          <div style="flex: 0 0 20%; width: 20%; flex-grow: 0">
            <div class="main-navigation-right" style="flex-basis: auto">
              <locale-switch class="topbar-locale-switch" placement="top" offset="8" />
              <template v-if="!isLoggedIn">
                <client-only>
                  <os-dropdown class="login-button" :offset="8" placement="top">
                    <template #default="{ toggleMenu }">
                      <os-button
                        data-test="login-btn"
                        variant="primary"
                        appearance="ghost"
                        circle
                        :aria-label="$t('login.login')"
                        @click.prevent="toggleMenu"
                      >
                        <template #icon>
                          <os-icon :icon="icons.signIn" />
                        </template>
                      </os-button>
                    </template>
                    <template #content>
                      <os-menu :routes="loginRoutes" as="router-link" />
                    </template>
                  </os-dropdown>
                </client-only>
              </template>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="ds-container ds-container-x-large">
      <div class="content">
        <nuxt />
      </div>
    </div>
    <page-footer></page-footer>
    <div id="overlay" />
  </div>
</template>

<script>
import { OsButton, OsDropdown, OsIcon, OsMenu } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import { mapGetters } from 'vuex'
import seo from '~/mixins/seo'
import Logo from '~/components/Logo/Logo'
import LocaleSwitch from '~/components/LocaleSwitch/LocaleSwitch'
import PageFooter from '~/components/PageFooter/PageFooter'

export default {
  components: {
    OsButton,
    OsIcon,
    Logo,
    LocaleSwitch,
    OsDropdown,
    OsMenu,
    PageFooter,
  },
  mixins: [seo],
  created() {
    this.icons = iconRegistry
  },
  computed: {
    ...mapGetters({
      isLoggedIn: 'auth/isLoggedIn',
    }),
    loginRoutes() {
      return [{ label: this.$t('login.login'), icon: this.icons.signIn, path: '/login' }]
    },
  },
  methods: {
    redirectToRoot() {
      this.$router.replace('/')
    },
  },
}
</script>

<style scoped>
.main-navigation-right {
  display: flex;
  justify-content: flex-end;
}
.main-navigation-right .desktop-view {
  float: right;
}

.layout-blank .content {
  padding: 5rem 2rem;
}
@media only screen and (max-width: 500px) {
  .layout-blank .content {
    padding-left: 0 !important;
    padding-right: 0 !important;
  }
}

.login-button {
  color: var(--color-secondary);
}
</style>
