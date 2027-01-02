<template>
  <nuxt-link
    class="group-teaser"
    :class="{ 'group-teaser--not-readable': !mayOpen }"
    :to="{ name: 'groups-id-slug', params: { id: group.id, slug: group.slug } }"
    @click.native.capture="guardNavigation"
  >
    <os-card
      :class="{
        'disabled-content': group.disabled,
      }"
    >
      <header class="header">
        <div class="header__meta">
          <os-avatar v-bind="avatarProps(group)" size="lg" class="header__avatar" />
          <div class="slug-location">
            <!-- group slug -->
            <div class="slug-item">
              <p class="ds-text ds-text-soft" :title="`&${group.slug}`">
                {{ `&${group.slug}` }}
              </p>
            </div>
            <!-- group location -->
            <div class="location-item">
              <p
                class="ds-text ds-text-soft"
                v-if="group && group.location"
                :title="group.location.name"
              >
                <os-icon :icon="icons.mapMarker" />
                {{ group && group.location ? group.location.name : '' }}
              </p>
            </div>
          </div>
        </div>
        <h2 class="title hyphenate-text">{{ group.name }}</h2>
      </header>
      <!-- TODO: replace editor content with tiptap render view -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="content hyphenate-text" v-html="descriptionExcerpt" />
      <footer class="footer">
        <div>
          <!-- group my role in group -->
          <os-badge v-if="group && group.myGroupRole" variant="primary">
            {{ roleLabel(group.myGroupRole) }}
          </os-badge>
          <!-- group type -->
          <os-badge variant="primary">
            {{ group && group.visibility ? $t('group.types.' + group.visibility) : '' }}
          </os-badge>
          <!-- group action radius -->
          <os-badge variant="primary">
            {{ group && group.actionRadius ? $t('group.actionRadii.' + group.actionRadius) : '' }}
          </os-badge>
        </div>
        <!-- group categories -->
        <div
          class="categories"
          v-if="categoriesActive && group.categories && group.categories.length > 0"
        >
          <category
            v-for="category in group.categories"
            :key="category.id"
            v-os-tooltip="{
              content: $t(`contribution.category.description.${category.slug}`),
              placement: 'bottom-start',
            }"
            :icon="category.icon"
          />
        </div>
        <div v-else class="categories-placeholder"></div>
        <!-- group context menu -->
        <client-only>
          <group-content-menu :usage="'groupTeaser'" :group="group || {}" placement="bottom-end" />
        </client-only>
      </footer>
      <footer v-if="group && group.about" class="footer">
        <!-- group goal -->
        <div class="labeled-chip">
          <p class="ds-text ds-text-soft ds-text-size-small label-text hyphenate-text">
            {{ $t('group.goal') }}
          </p>
          <div class="chip">
            <os-badge>{{ group.about }}</os-badge>
          </div>
        </div>
      </footer>
    </os-card>
  </nuxt-link>
</template>

<script>
import { OsAvatar, OsBadge, OsCard, OsIcon } from '@ocelot-social/ui'
import { branding } from '@ocelot-social/branding'
import { iconRegistry } from '~/utils/iconRegistry'
import { avatarProps } from '~/utils/avatarProps'
import Category from '~/components/Category'
import GroupContentMenu from '~/components/ContentMenu/GroupContentMenu'
import GetCategories from '~/mixins/getCategoriesMixin.js'
import groupRights from '~/mixins/groupRights'

export default {
  name: 'GroupTeaser',
  mixins: [GetCategories, groupRights],
  components: {
    OsAvatar,
    Category,
    GroupContentMenu,
    OsBadge,
    OsCard,
    OsIcon,
  },
  props: {
    group: {
      type: Object,
      required: true,
    },
    width: {
      type: Object,
      default: () => {},
    },
  },
  created() {
    this.icons = iconRegistry
  },
  methods: {
    avatarProps,
    guardNavigation(event) {
      if (event.target.closest('.content-menu')) {
        event.preventDefault()
        return
      }
      // A group the viewer may not read has no page to go to — the Group query would answer
      // with nothing. It still appears on this card, because an applicant has to see THAT they
      // applied; the card then names their status and stays where it is.
      if (!this.mayOpen) {
        event.preventDefault()
        this.$toast.info(this.$t('group.teaser.notReadable'))
      }
    },
  },
  computed: {
    // Whether there is a group page to open: `group.read` is what the Group query asks for, so
    // without it the link would lead to an empty result.
    mayOpen() {
      return this.canInGroup('group.read', this.group)
    },
    // Cut here rather than in the database. This is trunc-html at the same length the
    // backend's excerptMiddleware used, so the card renders exactly what the stored
    // descriptionExcerpt used to hold — trailing "…" included — and the excerpt no
    // longer has to be persisted, indexed and shipped alongside the description it
    // was derived from.
    //
    // Truncate BEFORE removeLinks, in that order: the backend cut the full markup and
    // the webapp stripped the anchors afterwards, and swapping the two would count
    // the href characters against the limit.
    //
    // removeLinks stays: the whole card is a <nuxt-link>, and an <a> inside an <a> is
    // invalid HTML. Only the anchors go — their text is kept.
    descriptionExcerpt() {
      return this.$filters.removeLinks(
        this.$filters.truncate(this.group.description, branding.group.descriptionExcerptLength),
      )
    },
  },
}
</script>

<style scoped>
.group-teaser,
.group-teaser:hover,
.group-teaser:active {
  /* OsAvatar's size `lg`, size-17 */
  --group-teaser-avatar-size: calc(var(--spacing) * 17);

  position: relative;
  display: block;
  box-sizing: border-box;
  height: 100%;
  /* Room for the third of the avatar that stands out above the card, so it does not reach into
     the row above in a list. */
  padding-top: calc(var(--group-teaser-avatar-size) / 3);
  color: var(--text-color-base);

  > .ribbon {
    position: absolute;
    top: 50%;
    right: -7px;
  }
}

/* The list's gap between cards is a percentage of its width, so on a phone it is only a few
   pixels: the avatar would touch the card above. */
@media (--vp-mobile) {
  .group-teaser,
  .group-teaser:hover,
  .group-teaser:active {
    padding-top: calc(var(--group-teaser-avatar-size) / 3 + var(--space-small));
  }
}

/* No page to open: the card is still a link element (it carries the whole layout), but it
   says so and the click is stopped in guardNavigation. */
.group-teaser--not-readable {
  cursor: default;
}

.group-teaser > .os-card {
  display: flex;
  flex-direction: column;
  height: 100%;

  > .header {
    margin-bottom: var(--space-small);

    /* The avatar stands a third out of the card's top edge, as on the group page (the card's
       padding is --space-base); slug and location sit at the right, level with its lower edge, and the
       title gets the card's full width below. */
    > .header__meta {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: var(--space-small);
      margin-top: calc(-1 * var(--space-base) - var(--group-teaser-avatar-size) / 3);

      > .header__avatar {
        flex-shrink: 0;
      }

      /* One line, always: a second one would grow upwards, out of the card. A long slug or
         location ends in an ellipsis instead of running into the avatar. */
      > .slug-location {
        display: flex;
        justify-content: flex-end;
        min-width: 0;

        > .slug-item {
          min-width: 0;

          > p {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
        }

        > .location-item {
          min-width: 0;
          margin-left: var(--space-small);

          > p {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
        }
      }
    }

    /* Next to the avatar there is no room for a long slug on a phone: it would wrap upwards out
       of the card. The location stays; the slug is in the card's link anyway. */
    @media (--vp-mobile) {
      > .header__meta > .slug-location {
        > .slug-item {
          display: none;
        }

        > .location-item {
          margin-left: 0;
        }
      }
    }

    > .title {
      margin-top: var(--space-small);
      font-size: var(--font-size-xx-large);
    }
  }

  > .content {
    flex-grow: 1;
    margin-bottom: var(--space-small);
  }

  > .footer {
    display: flex;
    justify-content: space-between;
    align-items: center;

    > .categories-placeholder {
      flex-grow: 1;
    }

    > .labeled-chip {
      margin-top: var(--space-xx-small);

      > .chip {
        margin-top: calc(-1 * var(--space-small) + var(--space-x-small));
      }
    }

    > .content-menu {
      position: relative;
    }
  }

  .user-avatar {
    margin-bottom: var(--space-small);
  }
}
</style>
