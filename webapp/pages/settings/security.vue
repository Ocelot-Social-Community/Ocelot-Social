<template>
  <os-card>
    <h2 class="title" ref="oldpassword">{{ $t('settings.security.name') }}</h2>
    <password-form ref="form" require-old-password @submit="handleSubmit" />
  </os-card>
</template>

<script>
import { OsCard } from '@ocelot-social/ui'
import { useChangePassword } from '~/composables/useChangePassword'
import PasswordForm from '~/components/Password/PasswordForm'
import scrollToContent from './scroll-to-content.js'

export default {
  mixins: [scrollToContent],
  components: {
    OsCard,
    PasswordForm,
  },
  created() {
    const { changePassword } = useChangePassword({
      apollo: this.$apollo,
      store: this.$store,
      toast: this.$toast,
      t: (key, ...args) => this.$t(key, ...args),
      backendError: (error) => this.$backendError(error),
    })
    this._changePassword = changePassword
  },

mounted() {
  this.$nextTick(() => {
    this.$refs.oldpassword.$el.querySelector('input').focus()
  })
},

  methods: {
    async handleSubmit(formData) {
      const { success } = await this._changePassword(formData)
      if (success) {
        this.$refs.form.done()
      } else {
        this.$refs.form.fail()
      }
    },
  },
}
</script>
