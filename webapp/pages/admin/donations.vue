<template>
  <os-card>
    <h2 class="title">{{ $t('admin.donations.name') }}</h2>
    <form @submit.prevent="submit" novalidate>
      <p class="ds-text show-donations-checkbox">
        <input id="showDonations" type="checkbox" v-model="showDonations" />
        <label for="showDonations">
          {{ $t('admin.donations.showDonationsCheckboxLabel') }}
        </label>
      </p>
      <ocelot-input
        id="donations-goal"
        class="donations-data"
        model="goal"
        :label="$t('admin.donations.goal')"
        placeholder="15000"
        icon="money"
        :disabled="!showDonations"
        data-test="donations-goal"
      />
      <ocelot-input
        id="donations-progress"
        class="donations-data"
        model="progress"
        :label="$t('admin.donations.progress')"
        placeholder="1200"
        icon="money"
        :disabled="!showDonations"
        data-test="donations-progress"
      />
      <os-button
        class="donations-info-button"
        variant="primary"
        appearance="filled"
        type="submit"
        :class="{ 'permission-denied': !hasUnsavedChanges() }"
        v-os-tooltip="{ content: hasUnsavedChanges() ? '' : $t('common.noChangesHint') }"
      >
        {{ $t('actions.save') }}
      </os-button>
    </form>
    <confirm-modal
      v-if="showLeaveConfirmModal"
      :modalData="leaveConfirmModalData"
      @close="showLeaveConfirmModal = false"
    />
  </os-card>
</template>

<script>
import { OsButton, OsCard } from '@ocelot-social/ui'
import { DonationsQuery, UpdateDonations } from '~/graphql/Donations'
import formValidation from '~/mixins/formValidation'
import blockReloadWhileUnsaved from '~/mixins/blockReloadWhileUnsaved'
import confirmLeaveIfUnsavedChanges from '~/mixins/confirmLeaveIfUnsavedChanges'
import ConfirmModal from '~/components/Modal/ConfirmModal'
import OcelotInput from '~/components/OcelotInput/OcelotInput.vue'

export default {
  mixins: [formValidation, confirmLeaveIfUnsavedChanges, blockReloadWhileUnsaved],
  components: { ConfirmModal, OsButton, OsCard, OcelotInput },
  data() {
    return {
      formData: {
        goal: null,
        progress: null,
      },
      // TODO: Our styleguide does not support checkmarks.
      // Integrate showDonations into `this.formData` once we
      // have checkmarks available.
      showDonations: false,
      // The values as loaded or last saved, to tell a change from none. Until they are loaded (or
      // if loading fails) the form's own starting values, so an edit made meanwhile counts too.
      savedDonations: { showDonations: false, goal: '', progress: '' },
    }
  },
  methods: {
    // Asked by confirmLeaveIfUnsavedChanges and blockReloadWhileUnsaved.
    hasUnsavedChanges() {
      const { showDonations, goal, progress } = this.savedDonations
      return (
        this.showDonations !== showDonations ||
        (this.formData.goal ?? '') !== goal ||
        (this.formData.progress ?? '') !== progress
      )
    },
    // Takes over what the server holds, as the form's values and as the saved ones.
    applyDonations({ showDonations, goal, progress }) {
      this.showDonations = showDonations
      this.formData = {
        goal: goal.toString(10),
        progress: progress < goal ? progress.toString(10) : goal.toString(10),
      }
      this.savedDonations = { showDonations, ...this.formData }
    },
    submit() {
      const { showDonations } = this
      let { goal, progress } = this.formData
      goal = typeof goal === 'string' && goal.length > 0 ? goal : '15000'
      progress = typeof progress === 'string' && progress.length > 0 ? progress : '0'
      this.$apollo
        .mutate({
          mutation: UpdateDonations(),
          variables: {
            showDonations,
            goal: parseInt(goal),
            progress: parseInt(progress) < parseInt(goal) ? parseInt(progress) : parseInt(goal),
          },
          update: (_store, { data }) => {
            if (!data || !data.UpdateDonations) return
            this.applyDonations(data.UpdateDonations)
          },
        })
        .then(() => {
          this.$toast.success(this.$t('admin.donations.successfulUpdate'))
        })
        .catch((error) => this.$toastBackendError(error))
    },
  },
  apollo: {
    Donations: {
      query() {
        return DonationsQuery()
      },
      update({ Donations }) {
        if (!Donations) return
        this.applyDonations(Donations)
      },
    },
  },
}
</script>

<style scoped>
.show-donations-checkbox {
  margin-top: var(--space-base);
  margin-bottom: var(--space-small);
}

.donations-data {
  margin-left: var(--space-small);
}

.donations-info-button {
  margin-top: var(--space-small);
}
</style>
