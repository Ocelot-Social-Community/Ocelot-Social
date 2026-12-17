<template>
  <form @submit.prevent="onSubmit" novalidate>
    <div v-if="isEditing">
      <div class="ds-my-base">
        <h5 class="ds-heading ds-heading-h5">
          {{ isCreation ? texts.addNew : texts.edit + ' — ' + editingItem[namePropertyKey] }}
        </h5>
      </div>
      <div v-if="items" class="ds-mt-base ds-mb-large">
        <slot name="edit-item" />
      </div>
    </div>
    <div v-else>
      <div v-if="items" class="ds-mt-base ds-mb-large">
        <ul class="ds-list">
          <li v-for="item in items" :key="item.id" class="ds-list-item list-item--high">
            <template>
              <slot name="list-item" :item="item" />
              <span class="divider">|</span>
              <os-button
                variant="primary"
                appearance="ghost"
                circle
                @click="handleEditItem(item)"
                :title="$t('actions.edit')"
                :aria-label="$t('actions.edit')"
                data-test="edit-button"
              >
                <template #icon>
                  <os-icon :icon="icons.edit" />
                </template>
              </os-button>
              <os-button
                variant="primary"
                appearance="ghost"
                circle
                :title="$t('actions.delete')"
                :aria-label="$t('actions.delete')"
                @click="handleDeleteItem(item)"
                data-test="delete-button"
              >
                <template #icon>
                  <os-icon :icon="icons.trash" />
                </template>
              </os-button>
            </template>
          </li>
        </ul>
      </div>
    </div>

    <div class="ds-mt-base ds-mb-large">
      <os-button
        variant="primary"
        appearance="filled"
        :disabled="loading || (isEditing && disabled)"
        :loading="loading"
        type="submit"
        data-test="add-save-button"
      >
        {{ isEditing ? $t('actions.save') : texts.addButton }}
      </os-button>
      <os-button
        v-if="isEditing"
        id="cancel"
        variant="primary"
        appearance="outline"
        @click="handleCancel()"
      >
        {{ $t('actions.cancel') }}
      </os-button>
    </div>
    <confirm-modal v-if="showConfirmModal" :modalData="currentModalData" @close="closeModal" />
  </form>
</template>

<script>
import { OsButton, OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import ConfirmModal from '~/components/Modal/ConfirmModal'
import formValidation from '~/mixins/formValidation'
import blockReloadWhileUnsaved from '~/mixins/blockReloadWhileUnsaved'

export default {
  name: 'MySomethingList',
  mixins: [formValidation, blockReloadWhileUnsaved],
  components: { ConfirmModal, OsButton, OsIcon },
  props: {
    useFormData: { type: Object, default: () => ({}) },
    useFormSchema: { type: Object, default: () => ({}) },
    useItems: { type: Array, default: () => [] },
    defaultItem: { type: Object, default: () => ({}) },
    namePropertyKey: { type: String, required: true },
    texts: {
      type: Object,
      required: true,
    },
    callbacks: {
      type: Object,
      default: () => ({
        handleInput: () => {},
        handleInputValid: () => {},
        edit: () => {},
        submit: () => {},
        delete: () => {},
      }),
    },
  },
  data() {
    return {
      formData: this.useFormData,
      formSchema: this.useFormSchema,
      items: this.useItems,
      disabled: true,
      loading: false,
      editingItem: null,
      showConfirmModal: false,
      currentModalData: null,
      // The form as it was when adding or editing began, to tell a change from none.
      formDataAtEditStart: null,
    }
  },
  computed: {
    isEditing() {
      return this.editingItem !== null
    },
    isCreation() {
      return this.editingItem !== null && this.editingItem.id === ''
    },
    // Asked by blockReloadWhileUnsaved, and by the page (through its ref) before leaving: an open
    // add or edit whose fields differ from what they held when it began. Saving or cancelling
    // closes it.
    hasUnsavedChanges() {
      return this.isEditing && JSON.stringify(this.formData) !== this.formDataAtEditStart
    },
  },
  watch: {
    // can change by a parents callback and again given trough by v-bind from there
    useItems(newItems) {
      this.items = newItems
    },
  },
  created() {
    this.icons = iconRegistry
  },
  methods: {
    onSubmit() {
      this.formSubmit(this.handleSubmitItem)
    },
    handleInput(data) {
      this.callbacks.handleInput(this, data)
      this.disabled = true
    },
    handleInputValid(data) {
      this.callbacks.handleInputValid(this, data)
    },
    handleEditItem(item) {
      this.editingItem = item
      this.callbacks.edit(this, item)
      this.formDataAtEditStart = JSON.stringify(this.formData)
    },
    async handleSubmitItem() {
      if (!this.isEditing) {
        this.handleEditItem({ ...this.defaultItem, id: '' })
      } else {
        this.loading = true
        if (await this.callbacks.submit(this, this.isCreation, this.editingItem, this.formData)) {
          this.disabled = true
          this.editingItem = null
        }
        this.loading = false
      }
    },
    handleCancel() {
      this.editingItem = null
      this.disabled = true
    },
    handleDeleteItem(item) {
      this.openModal(item)
    },
    openModal(item) {
      this.currentModalData = this.modalData(item)
      this.showConfirmModal = true
    },
    closeModal() {
      this.showConfirmModal = false
      this.currentModalData = null
    },
    modalData(item) {
      return {
        titleIdent: this.texts.deleteModal.titleIdent,
        messageIdent: this.texts.deleteModal.messageIdent,
        messageParams: {
          name: item[this.namePropertyKey],
        },
        buttons: {
          confirm: {
            danger: true,
            icon: this.texts.deleteModal.confirm.icon,
            textIdent: this.texts.deleteModal.confirm.buttonTextIdent,
            callback: () => this.callbacks.delete(this, item),
          },
          cancel: {
            icon: this.icons.close,
            textIdent: 'actions.cancel',
            callback: () => {},
          },
        },
      }
    },
  },
}
</script>

<style scoped>
.divider {
  opacity: 0.4;
  padding: 0 var(--space-small);
}

.list-item--high {
  display: flex;
  align-items: center;
}
</style>
