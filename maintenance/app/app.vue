<template>
  <div class="container">
    <OsCard>
      <div class="card-inner">
        <div class="locale-switch">
          <LocaleSwitch />
        </div>
        <div class="layout">
          <div class="layout__image">
            <img
              class="logo"
              :alt="t('maintenance.title', metadata)"
              :src="logoUrl"
            />
          </div>
          <div class="layout__content">
            <h1 class="heading">{{ t("maintenance.title", metadata) }}</h1>
            <p class="text">{{ t("maintenance.explanation") }}</p>
            <p class="text">
              {{ t("maintenance.questions") }}
              <a :href="'mailto:' + supportEmail">{{ supportEmail }}</a>.
            </p>
          </div>
        </div>
      </div>
    </OsCard>
  </div>
</template>

<script setup lang="ts">
import { OsCard } from "@ocelot-social/ui";

import LocaleSwitch from "~/components/LocaleSwitch.vue";
import emails, { isSupportAddress } from "~/constants/emails";
import metadata from "~/constants/metadata";

const { t } = useI18n();

// $SUPPORT_EMAIL, injected at build time or by the nginx entrypoint (see constants/emails.ts).
// Anything that is not an address means neither happened — `nuxt dev` without the env, or a preview
// of the built files without nginx — so fall back rather than render a raw token.
//
// Asking what the value IS, not whether it equals the placeholder: the token also lives in this
// bundle, so a comparison against it turns a SUCCESSFUL substitution into a fallback. See
// isSupportAddress().
const configured = useRuntimeConfig().public.supportEmail;
const supportEmail = isSupportAddress(configured)
  ? configured
  : emails.SUPPORT_EMAIL;
// From the metadata, not hard-coded: a brand's logo has its own filename and extension, and the
// generator points LOGO at the copy it serves from /img/brand/ (vanilla → /img/custom/…).
const logoUrl = metadata.LOGO;

const pageTitle = computed(() => t("maintenance.title", metadata));

useHead({
  title: pageTitle,
  meta: [
    { name: "description", content: metadata.APPLICATION_DESCRIPTION },
    // The page has no theme switch: the browser's own setting decides which of the two applies.
    {
      name: "theme-color",
      media: "(prefers-color-scheme: light)",
      content: metadata.THEME_COLOR,
    },
    {
      name: "theme-color",
      media: "(prefers-color-scheme: dark)",
      content: metadata.THEME_COLOR_DARK,
    },
    { property: "og:title", content: pageTitle },
    { property: "og:description", content: metadata.APPLICATION_DESCRIPTION },
    // og:image* and og:type are static, in nuxt.config.ts — they have to be in the prerendered
    // markup, and nothing about them changes with the locale.
  ],
});
</script>

<style scoped>
.container {
  max-width: 700px;
  margin: 80px auto;
  padding: 0 16px;
}

.card-inner {
  position: relative;
  min-height: 280px;
  display: flex;
  align-items: center;
}

.locale-switch {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 10;
}

.layout {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
  padding: 0 16px;
  width: 100%;
}

.layout__image {
  display: flex;
  justify-content: center;
}

@media (min-width: 640px) {
  .layout {
    flex-direction: row;
    align-items: center;
  }

  .layout__image {
    flex: 0 0 35%;
  }

  .layout__content {
    flex: 1 1 0;
  }
}

.logo {
  width: 90%;
  max-width: 200px;
  height: auto;
}

.heading {
  font-family: LatoWeb, sans-serif;
  font-size: 1.5rem;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.1;
  color: var(--text-color-base);
  margin: 0 0 1em;
}

.text {
  font-family: LatoWeb, sans-serif;
  color: var(--text-color-base);
  line-height: 1.3;
  margin: 0 0 1em;
}

.text a {
  color: var(--color-primary);
  text-decoration: none;
}

.text a:hover {
  text-decoration: underline;
}
</style>
