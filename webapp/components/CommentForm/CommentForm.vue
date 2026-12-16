<template>
  <form @submit.prevent="handleSubmit" class="comment-form" novalidate>
    <os-card>
      <editor
        ref="editor"
        :mention-suggestions="mentionSuggestions"
        :value="form.content"
        @input="updateEditorContent"
        @input-pending="editorInputPending = $event"
      />
      <div class="buttons">
        <os-button
          variant="primary"
          appearance="outline"
          :disabled="disabled && !update"
          @click="handleCancel"
          data-test="cancel-button"
        >
          {{ $t('actions.cancel') }}
        </os-button>
        <os-button
          variant="primary"
          appearance="filled"
          type="submit"
          :loading="loading"
          :disabled="disabled"
        >
          <template #icon>
            <os-icon :icon="icons.comment" />
          </template>
          {{ $t('post.comment.submit') }}
        </os-button>
      </div>
    </os-card>
  </form>
</template>

<script>
import { OsButton, OsCard, OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import Editor from '~/components/Editor/Editor'
import { branding } from '@ocelot-social/branding'
import { fetchMentionSuggestions } from '~/components/Editor/mentionSuggestions'
import CommentMutations from '~/graphql/CommentMutations'
import blockReloadWhileUnsaved from '~/mixins/blockReloadWhileUnsaved'

// The name of a comment's reload blocker, so the post page can ask for comments only.
export const COMMENT_BLOCKER = 'comment'

export default {
  components: {
    OsButton,
    OsCard,
    OsIcon,
    Editor,
  },
  mixins: [blockReloadWhileUnsaved],
  reloadBlockerName: COMMENT_BLOCKER,
  props: {
    update: { type: Boolean, default: () => false },
    post: { type: Object, default: () => {} },
    // Editing a comment (CommentCard) comes with the id only, not with the post.
    postId: { type: String, default: null },
    comment: {
      type: Object,
      default: () => {},
    },
  },
  created() {
    this.icons = iconRegistry
  },
  computed: {
    // Creating a comment is gated by comment.create; editing an existing one is not
    // (that path is author-gated). Consumers normally hide the create form entirely
    // when this is true (see the post page); this guards handleSubmit as a defence-in-
    // depth safety net so a stray ungated render can't silently no-op a submit.
    cannotComment() {
      return !this.update && !this.$can('comment.create')
    },
    // Typed and not sent (#11146): a new comment with any text, an edited one that differs from
    // what is saved. Holds back a reload and has the browser ask before the tab is left
    // (blockReloadWhileUnsaved); the post page asks before an in-app navigation. Text the editor
    // has not reported yet (its throttle) counts as well.
    hasUnsavedChanges() {
      if (this.editorInputPending) return true
      if (this.update) return this.form.content !== (this.comment.content || '')
      return this.$filters.removeHtml(this.form.content, false).trim().length > 0
    },
  },
  data() {
    return {
      disabled: true,
      loading: false,
      editorInputPending: false,
      form: {
        content: !this.update || !this.comment.content ? '' : this.comment.content,
      },
    }
  },
  methods: {
    mentionSuggestions(query) {
      return fetchMentionSuggestions(this.$apollo, {
        query,
        postId: (this.post && this.post.id) || this.postId,
      })
    },
    reply(message) {
      this.$refs.editor.insertReply(message)
    },
    updateEditorContent(value) {
      const sanitizedContent = this.$filters.removeHtml(value, false)
      if (!this.update) {
        this.disabled = sanitizedContent.length < branding.comment.minLength
      } else {
        this.disabled =
          value === this.comment.content || sanitizedContent.length < branding.comment.minLength
      }
      this.form.content = value
    },
    // Also empties the form's own copy at once, for Cancel as for a sent comment: the editor's
    // report of the emptied text must not be what ends the unsaved state.
    clear() {
      this.$refs.editor.clear()
      this.form.content = ''
    },
    closeEditWindow() {
      this.$emit('finishEditing')
    },
    handleCancel() {
      if (!this.update) {
        this.clear()
      } else {
        this.closeEditWindow()
      }
    },
    async handleSubmit() {
      // The submit button is grayed but stays clickable (so the tooltip works); give
      // feedback instead of a silent no-op when the viewer lacks comment.create.
      if (this.cannotComment) {
        this.$toast.error(this.$t('permissions.deniedHint'))
        return
      }
      const mutateParams = !this.update
        ? {
            mutation: CommentMutations().CreateComment,
            variables: {
              postId: this.post.id,
              content: this.form.content,
            },
          }
        : {
            mutation: CommentMutations().UpdateComment,
            variables: {
              id: this.comment.id,
              content: this.form.content,
            },
          }

      this.loading = true
      this.disabled = true
      try {
        const res = await this.$apollo.mutate(mutateParams)
        if (!this.update) {
          const {
            data: { CreateComment },
          } = res
          this.$emit('createComment', CreateComment)
          this.clear()
          this.$toast.success(this.$t('post.comment.submitted'))
        } else {
          const {
            data: { UpdateComment },
          } = res
          this.$emit('updateComment', UpdateComment)
          this.$emit('collapse')
          this.$toast.success(this.$t('post.comment.updated'))
          this.closeEditWindow()
        }
      } catch (err) {
        this.$toastBackendError(err)
        this.disabled = false
      } finally {
        this.loading = false
      }
    },
  },
}
</script>

<style>
.comment-form {
  .editor {
    margin-bottom: var(--space-small);
  }

  .buttons {
    display: flex;
    justify-content: flex-end;

    > button {
      margin-left: var(--space-x-small);
    }
  }
}
</style>
