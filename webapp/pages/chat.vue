<template>
  <div class="chat-page">
    <add-chat-room-by-user-search
      v-if="showSearch"
      ref="searchPanel"
      @add-chat-room="addChatRoom"
      @add-group-chat-room="addGroupChatRoom"
      @close-user-search="showSearch = false"
    />
    <client-only>
      <chat
        :userId="getShowChat.showChat ? getShowChat.chatUserId : null"
        ref="chat"
        @toggle-user-search="toggleSearch"
        :show-room="showRoom"
      />
    </client-only>
  </div>
</template>

<script>
import { mapGetters, mapMutations } from 'vuex'
import AddChatRoomByUserSearch from '~/components/Chat/AddChatRoomByUserSearch'
import Chat from '../components/Chat/Chat.vue'

export default {
  components: {
    AddChatRoomByUserSearch,
    Chat,
  },
  data() {
    return {
      showSearch: false,
    }
  },
  mounted() {
    // Adopt the URL's room context (if any) into the Vuex state. Without this,
    // returning from /chat to /call/<group> would find showChat=false and the
    // call's chat sidebar would not re-appear after the user maximised the
    // chat away from the sidebar and then re-maximised the video.
    const { userId, groupId } = this.$route.query
    if (groupId) {
      this.showChat({ showChat: true, chatUserId: null, groupId })
    } else if (userId) {
      this.showChat({ showChat: true, chatUserId: userId, groupId: null })
    } else {
      this.showChat({ showChat: false, chatUserId: null, groupId: null })
    }
    this.openFromQuery()
  },
  watch: {
    '$route.query': 'openFromQuery',
  },
  computed: {
    ...mapGetters({
      getShowChat: 'chat/showChat',
    }),
  },
  methods: {
    ...mapMutations({
      showChat: 'chat/SET_OPEN_CHAT',
    }),
    toggleSearch() {
      this.showSearch = !this.showSearch
      if (this.showSearch) {
        this.$nextTick(() => {
          this.$refs.searchPanel?.$el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        })
      }
    },
    openFromQuery() {
      const { userId, groupId } = this.$route.query
      if (!userId && !groupId) return
      // Wait for client-only chat component to be available
      const tryOpen = () => {
        if (this.$refs.chat) {
          if (groupId) {
            this.$refs.chat.newGroupRoom(groupId)
          } else if (userId) {
            this.$refs.chat.newRoom(userId)
          }
          // Clean query params from URL
          this.$router.replace({ path: '/chat', query: {} })
        } else {
          setTimeout(tryOpen, 100)
        }
      }
      tryOpen()
    },
    addChatRoom(user) {
      this.$refs.chat.newRoom(user)
    },
    addGroupChatRoom(groupId) {
      this.$refs.chat.newGroupRoom(groupId)
    },
    showRoom(roomId) {
      this.showChat({ showChat: true, chatUserId: roomId })
    },
  },
}
</script>

<style>
.layout-default:has(.chat-page) {
  > .ds-container {
    padding-left: 0 !important;
    padding-right: 0 !important;
  }

  .main-container {
    padding-top: calc(var(--header-height) + var(--call-dock-height)) !important;
    padding-bottom: 0 !important;
  }
}

.chat-page {
  --footer-height: 40px;
  display: flex;
  flex-direction: column;
  height: calc(100dvh - var(--header-height) - var(--call-dock-height) - var(--footer-height));
  overflow: hidden;

  > * {
    flex-shrink: 0;
  }

  > :last-child {
    flex: 1;
    min-height: 0;
  }
}

@media (max-width: 768px) {
  .layout-default:has(.chat-page) {
    > .ds-container {
      max-width: 100% !important;
      padding-left: 0 !important;
      padding-right: 0 !important;
    }
  }

  .chat-page {
    --footer-height: 0px;
  }
}
</style>
