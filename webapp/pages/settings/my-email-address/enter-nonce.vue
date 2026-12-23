<template>
  <!-- eslint-disable-next-line ocelot/unsaved-changes-guards -- only the code from the email, quickly typed again -->
  <form @submit.prevent="onSubmit" novalidate>
    <os-card>
      <h2 class="title">{{ $t('settings.email.name') }}</h2>
      <ocelot-input
        id="email"
        model="email"
        icon="envelope"
        disabled
        :label="$t('settings.email.labelNewEmail')"
      />
      <ocelot-input
        id="nonce"
        model="nonce"
        icon="question-circle"
        :label="$t('settings.email.labelNonce')"
      />
      <os-button variant="primary" appearance="filled" type="submit" :disabled="!!formErrors">
        <template #icon><os-icon :icon="icons.check" /></template>
        {{ $t('actions.save') }}
      </os-button>
    </os-card>
  </form>
</template>

<script>
import { OsButton, OsCard, OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import formValidation from '~/mixins/formValidation'
import OcelotInput from '~/components/OcelotInput/OcelotInput.vue'

export default {
  mixins: [formValidation],
  components: { OsButton, OsCard, OsIcon, OcelotInput },
  data() {
    return {
      formData: {
        email: '',
        nonce: '',
      },
      formSchema: {
        nonce: { type: 'string', required: true },
      },
    }
  },
  mounted() {
    const { email = '', nonce = '' } = this.$route.query
    this.formData.email = email
    this.formData.nonce = nonce
  },
  created() {
    this.icons = iconRegistry
  },
  methods: {
    onSubmit() {
      this.formSubmit(this.submit)
    },
    async submit() {
      const { email, nonce } = this.formData
      this.$router.replace({
        path: 'verify',
        query: { email, nonce },
      })
    },
  },
}
</script>
