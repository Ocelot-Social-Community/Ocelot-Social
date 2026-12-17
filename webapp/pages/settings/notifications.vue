<template>
  <os-card>
    <h2 class="title">{{ $t('settings.notifications.name') }}</h2>
    <div
      class="ds-mt-small ds-mb-small"
      v-for="topic in emailNotificationSettings"
      :key="topic.type"
    >
      <div class="ds-mb-x-small">
        <h4>{{ $t(`settings.notifications.${topic.type}`) }}</h4>
      </div>
      <div class="notifcation-settings-section">
        <div class="ds-mb-x-small" v-for="setting in topic.settings" :key="setting.name">
          <input :id="setting.name" type="checkbox" v-model="setting.value" />
          <label :for="setting.name" class="label">
            {{ $t(`settings.notifications.${setting.name}`) }}
          </label>
        </div>
      </div>
    </div>
    <div class="ds-mt-base ds-mb-x-small">
      <os-button
        appearance="outline"
        variant="primary"
        @click="checkAll"
        :disabled="isCheckAllDisabled"
      >
        {{ $t('settings.notifications.checkAll') }}
      </os-button>
      <os-button
        appearance="outline"
        variant="primary"
        @click="uncheckAll"
        :disabled="isUncheckAllDisabled"
      >
        {{ $t('settings.notifications.uncheckAll') }}
      </os-button>
      <os-button class="save-button" variant="primary" @click="submit" :disabled="isSubmitDisabled">
        {{ $t('actions.save') }}
      </os-button>
    </div>
    <confirm-modal
      v-if="showLeaveConfirmModal"
      :modalData="leaveConfirmModalData"
      @close="showLeaveConfirmModal = false"
    />
  </os-card>
</template>

<script>
import { OsButton, OsCard } from '@ocelot-social/ui'
import { mapGetters, mapMutations } from 'vuex'
import { updateUserMutation } from '~/graphql/User'
import ConfirmModal from '~/components/Modal/ConfirmModal'
import blockReloadWhileUnsaved from '~/mixins/blockReloadWhileUnsaved'
import confirmLeaveIfUnsavedChanges from '~/mixins/confirmLeaveIfUnsavedChanges'
import scrollToContent from './scroll-to-content.js'

export default {
  components: { ConfirmModal, OsButton, OsCard },
  mixins: [scrollToContent, confirmLeaveIfUnsavedChanges, blockReloadWhileUnsaved],
  data() {
    return {
      emailNotificationSettings: [],
    }
  },
  computed: {
    ...mapGetters({
      currentUser: 'auth/user',
    }),
    isSubmitDisabled() {
      return this.emailNotificationSettings.every((topic) =>
        topic.settings.every(
          (setting) =>
            setting.value ===
            this.currentUser.emailNotificationSettings
              .find((t) => t.type === topic.type)
              .settings.find((s) => s.name === setting.name).value,
        ),
      )
    },
    isCheckAllDisabled() {
      return this.emailNotificationSettings.every((topic) =>
        topic.settings.every((setting) => setting.value),
      )
    },
    isUncheckAllDisabled() {
      return this.emailNotificationSettings.every((topic) =>
        topic.settings.every((setting) => !setting.value),
      )
    },
  },
  created() {
    this.emailNotificationSettings = [
      ...this.currentUser.emailNotificationSettings.map((topic) => ({
        type: topic.type,
        settings: topic.settings.map((setting) => ({
          name: setting.name,
          value: setting.value,
        })),
      })),
    ]
  },
  methods: {
    ...mapMutations({
      setCurrentUser: 'auth/SET_USER',
    }),
    // Asked by confirmLeaveIfUnsavedChanges and blockReloadWhileUnsaved: a setting differs from
    // the saved one exactly when there is something to save.
    hasUnsavedChanges() {
      return !this.isSubmitDisabled
    },
    setAll(value) {
      for (const topic of this.emailNotificationSettings) {
        for (const setting of topic.settings) {
          setting.value = value
        }
      }
    },
    checkAll() {
      this.setAll(true)
    },
    uncheckAll() {
      this.setAll(false)
    },
    transformToEmailSettingsInput(emailSettings) {
      const emailSettingsInput = []
      for (const topic of emailSettings) {
        for (const setting of topic.settings) {
          emailSettingsInput.push({
            name: setting.name,
            value: setting.value,
          })
        }
      }
      return emailSettingsInput
    },
    async submit() {
      try {
        await this.$apollo.mutate({
          mutation: updateUserMutation(),
          variables: {
            id: this.currentUser.id,
            emailNotificationSettings: this.transformToEmailSettingsInput(
              this.emailNotificationSettings,
            ),
          },
          update: (_, { data: { UpdateUser } }) => {
            const { emailNotificationSettings } = UpdateUser
            this.setCurrentUser({
              ...this.currentUser,
              emailNotificationSettings,
            })
          },
        })
        this.$toast.success(this.$t('settings.notifications.success-update'))
      } catch (error) {
        this.$toastBackendError(error)
      }
    },
  },
}
</script>

<style scoped>
.notifcation-settings-section {
  margin-left: var(--space-x-small);
}
.label {
  margin-left: var(--space-xx-small);
}
button + button {
  margin-left: var(--space-x-small);
}
</style>
