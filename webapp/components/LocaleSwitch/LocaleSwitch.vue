<template>
  <client-only>
    <os-dropdown ref="menu" :placement="placement" :offset="Number(offset)">
      <template #default="{ toggleMenu }">
        <os-button
          class="locale-menu"
          variant="primary"
          appearance="ghost"
          circle
          :aria-label="$t('localeSwitch.tooltip')"
          v-os-tooltip="{
            content: $t('localeSwitch.tooltip'),
            placement: 'bottom-start',
          }"
          @click.prevent="toggleMenu()"
        >
          <template #icon>
            <os-icon :icon="icons.language" size="lg" />
          </template>
        </os-button>
      </template>
      <template #content>
        <os-menu
          class="locale-menu-popover"
          :matcher="matcher"
          :routes="routes"
          @select="changeLanguage"
        />
      </template>
    </os-dropdown>
  </client-only>
</template>

<script>
import { OsButton, OsDropdown, OsIcon, OsMenu } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import find from 'lodash/find'
import orderBy from 'lodash/orderBy'
import locales from '~/locales'
import localeUpdate from '~/mixins/localeUpdate.js'

export default {
  mixins: [localeUpdate],
  components: {
    OsDropdown,
    OsButton,
    OsIcon,
    OsMenu,
  },
  props: {
    placement: { type: String, default: 'bottom-start' },
    offset: { type: [String, Number], default: '16' },
  },
  data() {
    return {
      locales: orderBy(locales, 'name'),
    }
  },
  computed: {
    current() {
      return find(this.locales, { code: this.$i18n.locale() })
    },
    routes() {
      return this.locales.map(({ name, code }) => ({ name, code }))
    },
  },
  created() {
    this.icons = iconRegistry
  },
  methods: {
    changeLanguage({ code }) {
      this.$i18n.set(code)
      this.updateUserLocale()
    },
    matcher(_url, { code }) {
      return code === this.$i18n.locale()
    },
  },
}
</script>
