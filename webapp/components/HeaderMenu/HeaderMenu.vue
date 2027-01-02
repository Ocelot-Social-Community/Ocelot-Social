<template>
  <div
    class="ds-container ds-container-x-large main-navigation-container"
    :class="{ 'hide-navbar': hideNavbar }"
    id="navbar"
  >
    <div>
      <!-- header menu (desktop) -->
      <div class="ds-flex main-navigation-flex desktop-menu">
        <!-- logo -->
        <div class="ds-flex-item logo-wrapper" style="flex: 0 0 auto">
          <a
            v-if="LOGOS.LOGO_HEADER_CLICK.externalLink"
            :href="LOGOS.LOGO_HEADER_CLICK.externalLink.url"
            :target="LOGOS.LOGO_HEADER_CLICK.externalLink.target"
            :rel="
              LOGOS.LOGO_HEADER_CLICK.externalLink.target === '_blank'
                ? 'noopener noreferrer'
                : null
            "
          >
            <logo logoType="header" />
          </a>
          <nuxt-link v-else :to="logoTarget" @click.native.capture="onLogoClick">
            <logo logoType="header" />
          </nuxt-link>
        </div>
        <!-- dynamic brand menus -->
        <div
          v-for="item in menu"
          :key="item.name"
          class="ds-flex-item branding-menu"
          style="flex: 0 0 auto; margin-right: 20px"
        >
          <a
            v-if="item.url"
            :href="item.url"
            :target="item.target"
            :rel="item.target === '_blank' ? 'noopener noreferrer' : null"
          >
            <p class="ds-text ds-text-size-large ds-text-bold">
              {{ $t(item.nameIdent) }}
            </p>
          </a>
          <nuxt-link v-else :to="item.path">
            <p class="ds-text ds-text-size-large ds-text-bold">
              {{ $t(item.nameIdent) }}
            </p>
          </nuxt-link>
        </div>
        <!-- search field -->
        <div
          v-if="isLoggedIn"
          id="nav-search-box"
          class="ds-flex-item header-search"
          style="flex: 0 0 auto"
        >
          <search-field />
        </div>
        <!-- right symbols -->
        <div class="ds-flex-item" style="flex: none">
          <div class="main-navigation-right" style="flex-basis: auto">
            <!-- filter menu -->
            <client-only v-if="isLoggedIn && SHOW_CONTENT_FILTER_HEADER_MENU">
              <filter-menu v-show="showFilterMenuDropdown" />
            </client-only>
            <!-- locale switch -->
            <locale-switch class="topbar-locale-switch" placement="top" offset="8" />
            <theme-switch v-if="hasThemeChoice" class="topbar-theme-switch" />
            <template v-if="isLoggedIn">
              <!-- chat menu -->
              <client-only>
                <chat-notification-menu placement="top" />
              </client-only>
              <!-- notification menu -->
              <client-only>
                <notification-menu placement="top" />
              </client-only>
              <!-- invite button -->
              <div v-if="inviteRegistration" class="invite-button">
                <client-only>
                  <os-dropdown ref="inviteDropdown" :offset="8" placement="top" persistent>
                    <template #default="{ toggleMenu }">
                      <os-button
                        variant="primary"
                        appearance="ghost"
                        circle
                        :class="{ 'permission-denied': !$can('user.invite') }"
                        :aria-label="$t('invite-codes.button.tooltip')"
                        v-os-tooltip="{
                          content: $can('user.invite')
                            ? $t('invite-codes.button.tooltip')
                            : $t('permissions.deniedHint'),
                          placement: 'bottom-start',
                        }"
                        @click.prevent="$can('user.invite') && toggleMenu()"
                      >
                        <template #icon>
                          <os-icon :icon="icons.userPlus" />
                        </template>
                      </os-button>
                    </template>
                    <template #content>
                      <div class="invite-list">
                        <invite-code-list
                          :inviteCodes="user.inviteCodes"
                          :copy-message="$t('invite-codes.invite-link-message-personal', metadata)"
                        />
                      </div>
                    </template>
                  </os-dropdown>
                </client-only>
              </div>
              <!-- group button -->
              <client-only v-if="SHOW_GROUP_BUTTON_IN_HEADER">
                <os-button
                  as="nuxt-link"
                  to="/groups"
                  variant="primary"
                  appearance="ghost"
                  circle
                  :aria-label="$t('header.groups.tooltip')"
                  v-os-tooltip="{
                    content: $t('header.groups.tooltip'),
                    placement: 'bottom-start',
                  }"
                >
                  <template #icon>
                    <os-icon :icon="icons.users" />
                  </template>
                </os-button>
              </client-only>
              <!-- map button -->
              <client-only v-if="!isEmpty(this.$env.MAPBOX_TOKEN)">
                <os-button
                  as="nuxt-link"
                  to="/map"
                  class="map-button"
                  variant="primary"
                  appearance="ghost"
                  circle
                  :aria-label="$t('header.map.tooltip')"
                  v-os-tooltip="{
                    content: $t('header.map.tooltip'),
                    placement: 'bottom-start',
                  }"
                >
                  <template #icon>
                    <os-icon :icon="icons.globeDetailed" size="xl" />
                  </template>
                </os-button>
              </client-only>
              <!-- custom button -->
              <client-only v-if="!isEmpty(customButton)">
                <custom-button :settings="customButton" />
              </client-only>
              <!-- avatar menu -->
              <client-only>
                <avatar-menu placement="top" />
              </client-only>
            </template>
          </div>
        </div>
      </div>

      <!-- mobile header menu -->
      <div
        class="mobil-header-box mobile-menu"
        :class="{ 'mobil-header-box--open': toggleMobileMenu }"
        ref="mobileMenu"
      >
        <!-- Zeile 1: Logo/Search + Burger -->
        <div class="ds-flex mobile-header-row" style="align-items: center">
          <!-- logo (only when closed) -->
          <div
            v-if="!toggleMobileMenu"
            class="ds-flex-item logo-container"
            :style="{ flex: '0 0 ' + LOGOS.LOGO_HEADER_WIDTH, width: LOGOS.LOGO_HEADER_WIDTH }"
          >
            <a
              v-if="LOGOS.LOGO_HEADER_CLICK.externalLink"
              :href="LOGOS.LOGO_HEADER_CLICK.externalLink.url"
              :target="LOGOS.LOGO_HEADER_CLICK.externalLink.target"
              :rel="
                LOGOS.LOGO_HEADER_CLICK.externalLink.target === '_blank'
                  ? 'noopener noreferrer'
                  : null
              "
            >
              <logo logoType="header" />
            </a>
            <nuxt-link v-else :to="logoTarget" @click.native.capture="onLogoClick">
              <logo logoType="header" />
            </nuxt-link>
          </div>

          <!-- search field (only when open + logged in) -->
          <div v-if="isLoggedIn && toggleMobileMenu" class="ds-flex-item mobile-header-search">
            <search-field />
          </div>

          <!-- mobile hamburger menu -->
          <div
            class="ds-flex-item mobile-hamburger-menu"
            :style="{ flex: toggleMobileMenu ? '0 0 auto' : '1 0 auto' }"
          >
            <!-- chat + notifications + filter only when closed -->
            <template v-if="!toggleMobileMenu">
              <client-only v-if="isLoggedIn && filterActive && SHOW_CONTENT_FILTER_HEADER_MENU">
                <filter-menu />
              </client-only>
              <client-only>
                <div>
                  <chat-notification-menu />
                </div>
                <div>
                  <notification-menu no-menu />
                </div>
              </client-only>
            </template>
            <!-- hamburger button -->
            <os-button
              variant="primary"
              :appearance="toggleMobileMenu ? 'filled' : 'ghost'"
              circle
              class="hamburger-button"
              :aria-label="$t('site.navigation')"
              @click.stop="toggleMobileMenuView"
            >
              <template #icon>
                <os-icon :icon="icons.bars" />
              </template>
            </os-button>
          </div>
        </div>

        <!-- Scrollable menu content (only when open) -->
        <div v-if="toggleMobileMenu" class="mobile-menu-scroll">
          <!-- User info with collapsible menu (only when open + logged in) -->
          <div v-if="isLoggedIn" class="mobile-user-info">
            <div
              class="mobile-user-header"
              role="button"
              tabindex="0"
              :aria-expanded="String(mobileAvatarMenuOpen)"
              @click="mobileAvatarMenuOpen = !mobileAvatarMenuOpen"
              @keydown.enter.prevent="mobileAvatarMenuOpen = !mobileAvatarMenuOpen"
              @keydown.space.prevent="mobileAvatarMenuOpen = !mobileAvatarMenuOpen"
            >
              <os-avatar v-bind="avatarProps(user)" size="sm" class="mobile-avatar" />
              <div class="mobile-user-details">
                <b>{{ userName }}</b>
                <span v-if="user.roleName && user.roleName !== 'user'" class="mobile-user-role">
                  {{ networkRoleTitle(user.roleName) }}
                </span>
              </div>
              <os-button
                variant="primary"
                appearance="ghost"
                circle
                tabindex="-1"
                aria-hidden="true"
                class="mobile-collapse-toggle"
              >
                <template #icon>
                  <os-icon :icon="mobileAvatarMenuOpen ? icons.angleUp : icons.angleDown" />
                </template>
              </os-button>
            </div>
            <div v-if="mobileAvatarMenuOpen" class="mobile-avatar-menu-items">
              <nuxt-link
                v-for="route in mobileAvatarRoutes"
                :key="route.path"
                :to="route.path"
                class="mobile-avatar-menu-item"
                @click.native="toggleMobileMenuView"
              >
                <os-icon :icon="route.icon" class="mobile-icon-col" />
                {{ route.name }}
              </nuxt-link>
            </div>
          </div>

          <!-- Mobile nav items (only when open + logged in) -->
          <div v-if="isLoggedIn" class="mobile-nav-items">
            <nuxt-link to="/chat" class="mobile-nav-item" @click.native="toggleMobileMenuView">
              <client-only>
                <chat-notification-menu class="mobile-icon-col" />
              </client-only>
              <span>{{ $t('header.chats.tooltip') }}</span>
            </nuxt-link>
            <nuxt-link
              to="/notifications"
              class="mobile-nav-item"
              @click.native="toggleMobileMenuView"
            >
              <client-only>
                <notification-menu no-menu class="mobile-icon-col" />
              </client-only>
              <span>{{ $t('header.notifications.tooltip') }}</span>
            </nuxt-link>
            <nuxt-link
              v-if="!isEmpty(this.$env.MAPBOX_TOKEN)"
              to="/map"
              class="mobile-nav-item"
              @click.native="toggleMobileMenuView"
            >
              <os-button
                variant="primary"
                appearance="ghost"
                circle
                class="mobile-nav-icon-button mobile-icon-col map-button"
              >
                <template #icon>
                  <os-icon :icon="icons.globeDetailed" size="xl" />
                </template>
              </os-button>
              <span>{{ $t('header.map.tooltip') }}</span>
            </nuxt-link>
            <nuxt-link
              v-if="SHOW_GROUP_BUTTON_IN_HEADER"
              to="/groups"
              class="mobile-nav-item"
              @click.native="toggleMobileMenuView"
            >
              <os-button
                variant="primary"
                appearance="ghost"
                circle
                class="mobile-nav-icon-button mobile-icon-col"
              >
                <template #icon>
                  <os-icon :icon="icons.users" />
                </template>
              </os-button>
              <span>{{ $t('header.groups.tooltip') }}</span>
            </nuxt-link>
            <nuxt-link
              v-if="inviteRegistration"
              to="/settings/invites"
              class="mobile-nav-item"
              @click.native="toggleMobileMenuView"
            >
              <os-button
                variant="primary"
                appearance="ghost"
                circle
                class="mobile-nav-icon-button mobile-icon-col"
              >
                <template #icon>
                  <os-icon :icon="icons.userPlus" />
                </template>
              </os-button>
              <span>{{ $t('invite-codes.button.tooltip') }}</span>
            </nuxt-link>
            <template v-if="!isEmpty(customButton)">
              <div class="mobile-nav-item" @click="toggleMobileMenuView">
                <custom-button :settings="customButton" />
              </div>
            </template>
          </div>

          <!-- filter menu (only when open + logged in + on index page) -->
          <div v-if="isLoggedIn && SHOW_CONTENT_FILTER_HEADER_MENU" class="mobile-filter-section">
            <div
              class="mobile-nav-item"
              role="button"
              tabindex="0"
              :aria-expanded="String(mobileFilterMenuOpen)"
              @click="mobileFilterMenuOpen = !mobileFilterMenuOpen"
              @keydown.enter.prevent="mobileFilterMenuOpen = !mobileFilterMenuOpen"
              @keydown.space.prevent="mobileFilterMenuOpen = !mobileFilterMenuOpen"
            >
              <os-button
                variant="primary"
                appearance="ghost"
                circle
                class="mobile-nav-icon-button mobile-icon-col"
              >
                <template #icon>
                  <os-icon :icon="icons.filter" />
                </template>
              </os-button>
              <span>{{ $t('common.filter') }}</span>
              <os-button
                variant="primary"
                appearance="ghost"
                circle
                tabindex="-1"
                aria-hidden="true"
                class="mobile-collapse-toggle"
              >
                <template #icon>
                  <os-icon :icon="mobileFilterMenuOpen ? icons.angleUp : icons.angleDown" />
                </template>
              </os-button>
            </div>
            <div
              v-if="mobileFilterMenuOpen"
              class="mobile-filter-items"
              @click="toggleMobileMenuView"
            >
              <client-only>
                <filter-menu-component />
              </client-only>
            </div>
          </div>

          <div v-if="hasThemeChoice" class="mobile-theme-section">
            <theme-switch row class="mobile-theme-switch" />
          </div>

          <!-- Locale switch collapsible (only when open) -->
          <div class="mobile-locale-section">
            <div
              class="mobile-nav-item"
              role="button"
              tabindex="0"
              :aria-expanded="String(mobileLocaleMenuOpen)"
              @click="mobileLocaleMenuOpen = !mobileLocaleMenuOpen"
              @keydown.enter.prevent="mobileLocaleMenuOpen = !mobileLocaleMenuOpen"
              @keydown.space.prevent="mobileLocaleMenuOpen = !mobileLocaleMenuOpen"
            >
              <os-button
                variant="primary"
                appearance="ghost"
                circle
                class="mobile-nav-icon-button mobile-icon-col"
              >
                <template #icon>
                  <os-icon :icon="icons.language" />
                </template>
              </os-button>
              <span>{{ $t('localeSwitch.tooltip') }} ({{ currentLocale.code.toUpperCase() }})</span>
              <os-button
                variant="primary"
                appearance="ghost"
                circle
                tabindex="-1"
                aria-hidden="true"
                class="mobile-collapse-toggle"
              >
                <template #icon>
                  <os-icon :icon="mobileLocaleMenuOpen ? icons.angleUp : icons.angleDown" />
                </template>
              </os-button>
            </div>
            <div v-if="mobileLocaleMenuOpen" class="mobile-locale-items">
              <a
                v-for="locale in sortedLocales"
                :key="locale.code"
                href="#"
                class="mobile-locale-item"
                :class="{ '--active': locale.code === $i18n.locale() }"
                @click.prevent="changeLocale(locale.code)"
              >
                <span class="mobile-locale-flag mobile-icon-col"></span>
                {{ locale.name }}
              </a>
            </div>
          </div>

          <!-- "More" collapsible section (only when open) -->
          <div class="mobile-more-section">
            <div
              class="mobile-more-header"
              role="button"
              tabindex="0"
              :aria-expanded="String(mobileMoreMenuOpen)"
              @click="mobileMoreMenuOpen = !mobileMoreMenuOpen"
              @keydown.enter.prevent="mobileMoreMenuOpen = !mobileMoreMenuOpen"
              @keydown.space.prevent="mobileMoreMenuOpen = !mobileMoreMenuOpen"
            >
              <os-button
                variant="primary"
                appearance="ghost"
                circle
                class="mobile-nav-icon-button mobile-icon-col"
              >
                <template #icon>
                  <os-icon :icon="icons.questionCircle" />
                </template>
              </os-button>
              <span>{{ $t('header.more') }}</span>
              <os-button
                variant="primary"
                appearance="ghost"
                circle
                tabindex="-1"
                aria-hidden="true"
                class="mobile-collapse-toggle"
              >
                <template #icon>
                  <os-icon :icon="mobileMoreMenuOpen ? icons.angleUp : icons.angleDown" />
                </template>
              </os-button>
            </div>
            <div v-if="mobileMoreMenuOpen" class="mobile-more-items">
              <!-- dynamic branding menus -->
              <template v-if="isHeaderMenu">
                <template v-for="item in menu">
                  <a
                    v-if="item.url"
                    :key="item.name"
                    :href="item.url"
                    :target="item.target"
                    :rel="item.target === '_blank' ? 'noopener noreferrer' : null"
                    class="mobile-more-item"
                    @click="toggleMobileMenuView"
                  >
                    <os-icon :icon="icons.link" class="mobile-icon-col" />
                    {{ $t(item.nameIdent) }}
                  </a>
                  <nuxt-link
                    v-else
                    :key="item.name"
                    :to="item.path"
                    class="mobile-more-item"
                    @click.native="toggleMobileMenuView"
                  >
                    <os-icon :icon="icons.link" class="mobile-icon-col" />
                    {{ $t(item.nameIdent) }}
                  </nuxt-link>
                </template>
                <hr />
              </template>
              <!-- dynamic footer links -->
              <page-params-link
                v-for="pageParams in links.FOOTER_LINK_LIST"
                :key="pageParams.name"
                :pageParams="pageParams"
                class="mobile-more-item"
                @click.native="toggleMobileMenuView"
              >
                <os-icon :icon="moreItemIcon(pageParams.name)" class="mobile-icon-col" />
                {{ $t(pageParams.internalPage.footerIdent) }}
              </page-params-link>
            </div>
          </div>

          <!-- Logout (only when open + logged in) -->
          <nuxt-link
            v-if="isLoggedIn"
            :to="{ name: 'logout' }"
            class="mobile-nav-item mobile-logout-item"
            @click.native="toggleMobileMenuView"
          >
            <os-button
              variant="danger"
              appearance="ghost"
              circle
              class="mobile-nav-icon-button mobile-icon-col"
            >
              <template #icon>
                <os-icon :icon="icons.signOut" />
              </template>
            </os-button>
            <span>{{ $t('login.logout') }}</span>
          </nuxt-link>
        </div>
        <!-- /mobile-menu-scroll -->
      </div>
    </div>
  </div>
</template>

<script>
import { OsAvatar, OsButton, OsDropdown, OsIcon, lockBodyScroll } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import { mapGetters } from 'vuex'
import find from 'lodash/find'
import isEmpty from 'lodash/isEmpty'
import orderBy from 'lodash/orderBy'
import throttle from 'lodash/throttle'
import locales from '~/locales'
import { branding, colorSchemeOf, getBranding } from '@ocelot-social/branding'
import AvatarMenu from '~/components/AvatarMenu/AvatarMenu'
import networkRoleLabel from '~/mixins/networkRoleLabel'
import ChatNotificationMenu from '~/components/ChatNotificationMenu/ChatNotificationMenu'
import CustomButton from '~/components/CustomButton/CustomButton'
import FilterMenu from '~/components/FilterMenu/FilterMenu.vue'
import FilterMenuComponent from '~/components/FilterMenu/FilterMenuComponent'
import InviteCodeList from '~/components/_new/features/Invitations/InviteCodeList.vue'
import LocaleSwitch from '~/components/LocaleSwitch/LocaleSwitch'
import ThemeSwitch from '~/components/ThemeSwitch/ThemeSwitch'
import Logo from '~/components/Logo/Logo'
import SearchField from '~/components/features/SearchField/SearchField.vue'
import NotificationMenu from '~/components/NotificationMenu/NotificationMenu'
import { REFRESH_FEED } from '~/constants/feed'
import links from '~/constants/links.js'
import metadata from '~/constants/metadata.js'
import PageParamsLink from '~/components/_new/features/PageParamsLink/PageParamsLink.vue'
import { avatarProps } from '~/utils/avatarProps'
import GetCategories from '~/mixins/getCategoriesMixin.js'
import localeUpdate from '~/mixins/localeUpdate.js'

export default {
  mixins: [GetCategories, localeUpdate, networkRoleLabel],
  components: {
    OsButton,
    OsIcon,
    AvatarMenu,
    ChatNotificationMenu,
    CustomButton,
    FilterMenu,
    FilterMenuComponent,
    OsDropdown,
    InviteCodeList,
    LocaleSwitch,
    ThemeSwitch,
    Logo,
    NotificationMenu,
    PageParamsLink,
    OsAvatar,
    SearchField,
  },
  data() {
    return {
      hideNavbar: false,
      prevScrollpos: 0,
      navbarRevealedByHover: false,
      isEmpty,
      links,
      metadata,
      LOGOS: {
        LOGO_HEADER_CLICK: branding.logos.headerClick,
        LOGO_HEADER_WIDTH: branding.logos.headerWidth,
      },
      isHeaderMenu: branding.headerMenu.menu.length > 0,
      customButton: branding.headerMenu.customButton,
      menu: branding.headerMenu.menu,
      toggleMobileMenu: false,
      mobileAvatarMenuToggled: null,
      mobileMoreMenuToggled: null,
      mobileFilterMenuOpen: false,
      mobileLocaleMenuOpen: false,
    }
  },
  computed: {
    // The switch only where the brand has both colour schemes (branding theme.colorScheme).
    hasThemeChoice() {
      return colorSchemeOf(getBranding()) === 'light dark'
    },
    ...mapGetters({
      isLoggedIn: 'auth/isLoggedIn',
      user: 'auth/user',
      canAccessModeration: 'auth/canAccessModeration',
      isAdmin: 'auth/isAdmin',
      filterActive: 'posts/isActive',
    }),
    logoLeadsToFeed() {
      return this.LOGOS.LOGO_HEADER_CLICK.internalPath?.to.name === 'index'
    },
    // From a post, the logo leads back to it in the feed, if it was opened there (returnToPost).
    // Always to the plain feed, as everywhere: for a post opened in the feed of a hashtag, which is
    // another list, it starts at the top. The back button leads back into that one.
    logoReturns() {
      return this.logoLeadsToFeed && this.$route.name === 'post-id-slug'
    },
    logoTarget() {
      const { to } = this.LOGOS.LOGO_HEADER_CLICK.internalPath
      return this.logoReturns ? { ...to, params: { returnTo: this.$route.params.id } } : to
    },
    inviteRegistration() {
      return this.$policy.get('inviteRegistration') === true
    },
    // Layout toggles served by the network policy (formerly branding constants).
    SHOW_GROUP_BUTTON_IN_HEADER() {
      return this.$policy.get('showGroupButtonInHeader') === true
    },
    SHOW_CONTENT_FILTER_HEADER_MENU() {
      return this.$policy.get('showContentFilterHeaderMenu') === true
    },
    showFilterMenuDropdown() {
      const [firstRoute] = this.$route.matched
      return firstRoute && firstRoute.name === 'index'
    },
    userName() {
      const { name } = this.user || {}
      return name || this.$t('profile.userAnonym')
    },
    currentLocale() {
      return find(locales, { code: this.$i18n.locale() }) || locales[0]
    },
    sortedLocales() {
      return orderBy(locales, 'name')
    },
    mobileAvatarMenuOpen: {
      get() {
        if (this.mobileAvatarMenuToggled !== null) return this.mobileAvatarMenuToggled
        return this.mobileAvatarRoutes.some((route) => this.$route.path.indexOf(route.path) === 0)
      },
      set(val) {
        this.mobileAvatarMenuToggled = val
      },
    },
    mobileMoreMenuOpen: {
      get() {
        if (this.mobileMoreMenuToggled !== null) return this.mobileMoreMenuToggled
        const footerPaths = this.links.FOOTER_LINK_LIST.map(
          (p) => p.internalPage && p.internalPage.pageRoute,
        ).filter(Boolean)
        return footerPaths.some((path) => this.$route.path.indexOf(path) === 0)
      },
      set(val) {
        this.mobileMoreMenuToggled = val
      },
    },
    mobileAvatarRoutes() {
      if (!this.user || !this.user.slug) return []
      const routes = [
        {
          name: this.$t('header.avatarMenu.myProfile'),
          path: `/profile/${this.user.id}/${this.user.slug}`,
          icon: this.icons.user,
        },
        {
          name: this.$t('settings.name'),
          path: '/settings',
          icon: this.icons.cogs,
        },
      ]
      if (this.canAccessModeration) {
        routes.push({
          name: this.$t('moderation.name'),
          path: '/moderation',
          icon: this.icons.balanceScale,
        })
      }
      if (this.isAdmin) {
        routes.push({
          name: this.$t('admin.name'),
          path: '/admin',
          icon: this.icons.shield,
        })
      }
      return routes
    },
  },
  watch: {
    $route() {
      if (this.toggleMobileMenu) {
        this.toggleMobileMenuView()
      }
    },
  },
  created() {
    this.icons = iconRegistry
    this.throttledMouseMove = throttle(this.handleMouseMove, 100)
  },
  methods: {
    avatarProps,
    // Before the link navigates (capture), as by the route it is known what the click is for.
    onLogoClick({ ctrlKey, metaKey, shiftKey }) {
      // Opened in a tab or a window of its own, nothing happens here.
      if (ctrlKey || metaKey || shiftKey) return
      // Scrolling up would work against going back to the post.
      if (this.logoReturns) return
      this.$scrollTo(this.LOGOS.LOGO_HEADER_CLICK.internalPath.scrollTo)
      // On the feed already, the logo leads nowhere: it shows what is new. With a query it does
      // lead somewhere, to the feed without it.
      const { name, query } = this.$route
      if (this.logoLeadsToFeed && name === 'index' && isEmpty(query)) {
        this.$root.$emit(REFRESH_FEED)
      }
    },
    handleScroll() {
      if (this.toggleMobileMenu) return
      const currentScrollPos = window.pageYOffset
      const wasHidden = this.hideNavbar
      if (this.prevScrollpos > 50) {
        if (this.prevScrollpos > currentScrollPos) {
          this.hideNavbar = false
          this.navbarRevealedByHover = false
        } else {
          this.hideNavbar = true
        }
      }
      this.prevScrollpos = currentScrollPos
      if (wasHidden !== this.hideNavbar) {
        this.$nextTick(() => this.updateHeaderOffset())
      }
    },
    updateHeaderOffset() {
      const el = this.$el
      if (el) {
        const height = this.hideNavbar ? 0 : el.offsetHeight
        document.documentElement.style.setProperty('--header-height', `${height}px`)
      }
    },
    handleMouseMove(event) {
      if (this.hideNavbar && event.clientY < 50) {
        this.hideNavbar = false
        this.navbarRevealedByHover = true
        // Whatever sticks below the header (the editor's toolbar, say) moves down with it, as it
        // does when the header comes back by scrolling; else the header lies over it.
        this.$nextTick(() => this.updateHeaderOffset())
      } else if (this.navbarRevealedByHover && !this.hideNavbar) {
        const rect = this.$el.getBoundingClientRect()
        if (event.clientY > rect.bottom + 50) {
          this.hideNavbar = true
          this.navbarRevealedByHover = false
          this.$nextTick(() => this.updateHeaderOffset())
        }
      }
    },
    handleClickOutside(event) {
      if (
        this.toggleMobileMenu &&
        this.$refs.mobileMenu &&
        !this.$refs.mobileMenu.contains(event.target)
      ) {
        this.toggleMobileMenuView()
      }
    },
    toggleMobileMenuView() {
      this.toggleMobileMenu = !this.toggleMobileMenu
      this.$nextTick(() => this.updateHeaderOffset())
      // The same lock as the dialogs': setting the page's overflow by hand let a dialog open over
      // the menu (logging out from it asks first) lose its lock, or keep the page locked for good.
      if (this.toggleMobileMenu) {
        this.releaseBodyScroll = lockBodyScroll()
      } else {
        this.releaseBodyScroll?.()
        this.releaseBodyScroll = null
        this.mobileAvatarMenuToggled = null
        this.mobileMoreMenuToggled = null
        this.mobileFilterMenuOpen = false
        this.mobileLocaleMenuOpen = false
      }
    },
    moreItemIcon(name) {
      const iconMap = {
        organization: this.icons.home,
        'terms-and-conditions': this.icons.book,
        'code-of-conduct': this.icons.handPointer,
        'data-privacy': this.icons.lock,
        faq: this.icons.questionCircle,
        donate: this.icons.heartO,
        support: this.icons.comments,
        imprint: this.icons.balanceScale,
      }
      return iconMap[name] || this.icons.link
    },
    changeLocale(code) {
      this.$i18n.set(code)
      this.mobileLocaleMenuOpen = false
      this.updateUserLocale()
    },
    // updateUserLocale() provided by localeUpdate mixin
  },
  mounted() {
    this.$nextTick(() => this.updateHeaderOffset())
    // The header's height changes after it was measured: the logo and the fonts arrive late, and
    // the phone layout is lower than the desktop one. A stale --header-height left a gap above
    // a maximized video call, or let the call slip under the header (#11076).
    if (window.ResizeObserver) {
      this.resizeObserver = new window.ResizeObserver(() => this.updateHeaderOffset())
      this.resizeObserver.observe(this.$el)
    }
    window.addEventListener('scroll', this.handleScroll)
    document.addEventListener('mousemove', this.throttledMouseMove)
    document.addEventListener('click', this.handleClickOutside)
  },
  beforeDestroy() {
    this.resizeObserver?.disconnect()
    this.releaseBodyScroll?.()
    window.removeEventListener('scroll', this.handleScroll)
    document.removeEventListener('mousemove', this.throttledMouseMove)
    this.throttledMouseMove.cancel()
    document.removeEventListener('click', this.handleClickOutside)
  },
}
</script>

<style>
#navbar {
  padding: 10px 10px;

  /*  Show correct layout immediately via CSS (no FOUC) */
  .desktop-menu {
    display: flex;
  }
  .mobile-menu {
    display: none;
  }
  @media (--vp-mobile) {
    .desktop-menu {
      display: none !important;
    }
    .mobile-menu {
      display: block;

      &.mobil-header-box--open {
        display: flex;
      }
    }
  }
}
.main-navigation {
  transition: transform 0.3s ease;

  &:has(.hide-navbar) {
    transform: translateY(-100%);
  }
}
.margin-right-20 {
  margin-right: 20px;
}
.margin-x {
  margin-left: 20px;
  margin-right: 20px;
  white-space: nowrap;
}
.topbar-locale-switch {
  margin-right: 0;
  align-self: center;
  display: inline-flex;
}
.main-navigation-flex {
  display: flex;
  align-items: center;
  flex-wrap: nowrap !important;
  gap: 20px;
  min-width: 0;
}
@media (--vp-mobile) {
  .main-navigation-flex {
    gap: 10px;
  }
}

.logo-wrapper {
  flex: 0 0 auto;
}
.branding-menu {
  flex: 0 0 auto;
  white-space: nowrap;
}
.header-search {
  flex: 1 1 auto !important;
}
.navigation-actions {
  flex: 0 0 auto;
}

.main-navigation-right {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
}

/*  Mobile Header mit verbessertem Layout */
.mobil-header-box {
  &.mobil-header-box--open {
    display: flex;
    flex-direction: column;
    height: calc(100dvh - 20px);
    margin: 0 -10px; /*  extend to screen edge */
    background-color: var(--background-color-base);

    > .mobile-header-row {
      flex: 0 0 auto;
      padding: 0 10px; /*  compensate negative margin */
    }

    .mobile-user-header {
      min-height: 46.5px;
    }
  }

  .mobile-header-row {
    flex-shrink: 0;
  }

  .mobile-menu-scroll {
    flex: 1 1 auto;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }

  .logo-container {
    min-width: 36px;
  }

  .mobile-icon-logo {
    width: 36px;
    height: 36px;
  }

  .mobile-header-search {
    flex: 1 1 auto;
    min-width: 0;
    padding: 0 10px 0 0;
  }

  .mobile-hamburger-menu {
    display: flex;
    flex-flow: row nowrap;
    align-items: center;
    justify-content: flex-end;
    gap: 5px;

    > div {
      flex-shrink: 0;

      button {
        overflow: visible;
      }
    }
  }

  .mobile-collapse-toggle {
    margin-left: auto;
    flex-shrink: 0;
    pointer-events: none; /*  Parent handles click */
  }

  /*  Consistent icon column width across all menu items */
  .mobile-icon-col {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;

    /*  A button is as wide as the column by itself */
    &:not(.os-button) {
      min-width: 36px;
    }
  }

  .mobile-nav-items {
    padding: 0;
  }

  .mobile-nav-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 2px 10px;
    color: var(--text-color-base);
    min-height: 36px;

    &:hover {
      color: var(--text-color-link-active);
      background-color: var(--background-color-soft);
    }

    &.nuxt-link-active,
    &.router-link-active {
      color: var(--text-color-link);
      background-color: var(--background-color-soft);
      box-shadow: inset 3px 0 0 var(--color-primary);
    }

    &.mobile-logout-item {
      color: var(--text-color-danger);
      border-top: 1px solid var(--border-color-softest);
      padding-top: 4px;
      margin-top: 2px;

      &:hover {
        color: color-mix(in srgb, var(--color-danger), black 10%);
        background-color: var(--background-color-soft);
      }

      &.nuxt-link-active,
      &.router-link-active {
        color: var(--text-color-danger);
        box-shadow: none;
        background-color: transparent;
      }
    }

    /*  The embedded buttons only show their icon, in their own size: it is the column's width */
    .chat-notification-menu,
    .notifications-menu,
    .mobile-nav-icon-button {
      margin: 0;
      display: inline-flex;
      pointer-events: none; /*  Let parent nuxt-link handle navigation */

      .os-button {
        pointer-events: none;
      }
    }
  }

  .mobile-user-info {
    padding: 6px 0;
    border-bottom: 1px solid var(--border-color-softest);
  }

  .mobile-avatar.os-avatar {
    width: 42px;
    height: 42px;
  }

  .mobile-user-header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 10px;
    cursor: pointer;

    &:hover {
      background-color: var(--background-color-soft);
    }
  }

  .mobile-user-details {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.3;

    b {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .mobile-user-role {
    font-size: var(--font-size-small);
    color: var(--text-color-softer);
  }

  .mobile-avatar-menu-items {
    padding: 4px 0 0 0;

    hr {
      color: var(--border-color-softest);
      background-color: var(--border-color-softest);
      margin: 2px 0;
    }
  }

  .mobile-avatar-menu-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 2px 10px;
    min-height: 32px;
    color: var(--text-color-base);

    &:hover {
      color: var(--text-color-link-active);
      background-color: var(--background-color-soft);
    }

    &.nuxt-link-active,
    &.router-link-active {
      color: var(--text-color-link);
      background-color: var(--background-color-soft);
      box-shadow: inset 3px 0 0 var(--color-primary);
    }
  }

  .mobile-filter-section {
    padding: 2px 0;

    > .mobile-nav-item {
      cursor: pointer;
    }
  }

  .mobile-filter-items {
    padding: 4px 10px;
  }

  .mobile-more-section {
    padding: 2px 0;
    border-top: 1px solid var(--border-color-softest);
  }

  .mobile-more-header {
    display: flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
    padding: 2px 10px;
    min-height: 36px;

    &:hover {
      color: var(--text-color-link-active);
      background-color: var(--background-color-soft);
    }
  }

  .mobile-more-items {
    padding: 0;

    hr {
      color: var(--border-color-softest);
      background-color: var(--border-color-softest);
      margin: 2px 0;
    }
  }

  .mobile-more-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 2px 10px;
    min-height: 32px;
    color: var(--text-color-base);

    &:hover {
      color: var(--text-color-link-active);
      background-color: var(--background-color-soft);
    }

    &.nuxt-link-active,
    &.router-link-active {
      color: var(--text-color-link);
      background-color: var(--background-color-soft);
      box-shadow: inset 3px 0 0 var(--color-primary);
    }
  }

  .mobile-theme-section {
    padding: 2px 0;

    > .mobile-nav-item {
      cursor: pointer;
    }
  }

  .mobile-locale-section {
    padding: 2px 0;

    > .mobile-nav-item {
      cursor: pointer;
    }
  }

  .mobile-locale-items {
    padding: 0;
  }

  .mobile-locale-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 2px 10px;
    min-height: 32px;
    color: var(--text-color-base);

    &:hover {
      color: var(--text-color-link-active);
      background-color: var(--background-color-soft);
    }

    &.--active {
      font-weight: bold;
      color: var(--text-color-link);
      background-color: var(--background-color-soft);
      box-shadow: inset 3px 0 0 var(--color-primary);
    }
  }

  .mobile-locale-flag {
    margin-left: var(--space-xxx-small);
  }
}
.map-button {
  margin-left: 3px;
  margin-right: 3px;

  .os-icon {
    margin: -4px;
  }
}

.invite-list {
  max-width: min(400px, 90vw);
  padding: var(--space-small);
  margin-top: var(--space-base);
  display: flex;
  flex-flow: column;
  gap: var(--space-small);
  --invitation-column-max-width: 75%;
}
</style>
