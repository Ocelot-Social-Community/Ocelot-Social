<template>
  <div
    :class="[
      'layout-default',
      {
        'layout-default--call-bars-movable': !['normal', 'docked'].includes(videoCallPageBars),
        'layout-default--call-bars-glass': ['overlay', 'hidden'].includes(videoCallPageBars),
        'layout-default--call-bars-away': ['hidden', 'collapsed'].includes(videoCallPageBars),
        'layout-default--call-docked': videoCallPageBars === 'docked',
      },
    ]"
  >
    <div class="main-navigation">
      <header-menu />
    </div>
    <div class="ds-container ds-container-x-large">
      <div class="main-container">
        <nuxt />
      </div>
    </div>
    <page-footer class="desktop-footer" />
    <div id="overlay" />
    <div
      v-if="(getShowChat.showChat && !isMobile && !chatRenderedElsewhere) || participantsInWindow"
      :class="['chat-modul', { 'chat-modul--with-video': showVideoCall && videoCallMinimized }]"
    >
      <!--
        Beside a parked call the window shows one of the call's two chats; the tabs
        switch between them, as they do in the call's own sidebar. The header sits above
        them — first where one is, then the choice — which is why it is drawn here: the
        chat's own header is part of the chat and cannot have anything put below it.
      -->
      <template v-if="showCallChatTabs">
        <room-header
          class="chat-modul__header"
          compact
          :profile="callGroupProfile"
          :title="callGroupProfile.name"
          :to="callGroupRoute"
          show-group-icon
        >
          <!-- No larger view for the call's conference chat: it is reached from the call only. -->
          <os-button
            v-if="callChatTab === 'group' && !participantsInWindow"
            data-test="chat-modul-expand"
            as="nuxt-link"
            :to="{ name: 'chat', query: { groupId: videoCallGroupId } }"
            variant="primary"
            appearance="outline"
            circle
            size="sm"
            :aria-label="$t('chat.expandChat')"
          >
            <template #icon>
              <os-icon :icon="icons.expand" />
            </template>
          </os-button>
          <os-button
            data-test="chat-modul-close"
            variant="primary"
            appearance="outline"
            circle
            size="sm"
            :aria-label="$t('chat.closeChat')"
            @click="closeSingleRoom"
          >
            <template #icon>
              <os-icon :icon="icons.close" />
            </template>
          </os-button>
        </room-header>
        <div class="chat-modul__tabs">
          <call-chat-tabs
            with-participants
            :participant-count="participantsView ? participantsView.people.length : 0"
          />
        </div>
        <!-- What can be done with the conference chat, below the tabs. -->
        <call-chat-toolbar v-if="callChatToolbar" :exporting="chatExporting" @export="exportChat" />
      </template>
      <!--
        The list of the call's participants, as in the call's own sidebar; what is done there for
        oneself (show somebody large, mute somebody for oneself, switch something off) is the
        call's doing.
      -->
      <div
        v-if="participantsInWindow"
        class="chat-modul__participants"
        :style="{ height: participantsHeight }"
      >
        <call-participants
          :people="participantsView.people"
          :moderation="participantsView.moderation"
          :may-take-over="participantsView.mayTakeOver"
          :locally-muted="participantsView.locallyMuted"
          @spotlight="callAction('spotlightPerson', $event)"
          @local-mute="(userId, muted) => callAction('muteForMe', userId, muted)"
          @switch-off="callAction('switchOff', $event)"
          @switch-on="callAction('switchOn', $event)"
        />
      </div>
      <client-only v-else>
        <chat
          ref="chat"
          :key="getShowChat.roomId || getShowChat.groupId || getShowChat.chatUserId"
          singleRoom
          :hideHeader="showCallChatTabs"
          :hint="callChatHint"
          :hintKey="showCallChatTabs ? 'call-chat-' + callChatTab : null"
          :reservedHeight="
            showCallChatTabs
              ? CALL_CHAT_TABS_HEIGHT +
                CALL_CHAT_HEADER_HEIGHT +
                (callChatToolbar ? CALL_CHAT_TOOLBAR_HEIGHT : 0)
              : 0
          "
          :userId="getShowChat.chatUserId"
          :groupId="getShowChat.groupId"
          :roomId="getShowChat.roomId"
          @close-single-room="closeSingleRoom"
        />
      </client-only>
    </div>
    <client-only>
      <dock side="left" />
      <dock side="right" />
      <video-call
        v-if="showVideoCall"
        ref="videoCall"
        @handover-cancelled="$refs.logoutGuard.handoverCancelled()"
      />
      <logout-guard ref="logoutGuard" @leave-call="leaveCallForLogout" />
    </client-only>
  </div>
</template>

<script>
import { mapGetters, mapMutations } from 'vuex'
import seo from '~/mixins/seo'
import mobile from '~/mixins/mobile'
import HeaderMenu from '~/components/HeaderMenu/HeaderMenu'
import PageFooter from '~/components/PageFooter/PageFooter'
import { OsButton, OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import Chat from '~/components/Chat/Chat.vue'
import RoomHeader from '~/components/_new/generic/RoomHeader/RoomHeader.vue'
import CallChatTabs from '~/components/VideoCall/CallChatTabs.vue'
import CallChatToolbar, {
  CALL_CHAT_TOOLBAR_HEIGHT,
} from '~/components/VideoCall/CallChatToolbar.vue'
import CallParticipants from '~/components/VideoCall/CallParticipants.vue'
import { activeCallChatTab } from '~/components/VideoCall/callChat'
import Dock from '~/components/Dock/Dock.vue'
import VideoCall from '~/components/VideoCall/VideoCall.vue'
import LogoutGuard from '~/components/LogoutGuard/LogoutGuard.vue'
import { videoCallConfigQuery } from '~/graphql/VideoCalls'
import { CALL_BLOCKER, reloadBlockers } from '~/utils/reloadGuard'

// Height of the tab row above the floating chat, in px. The chat is told, so it gives up
// that much and the window does not grow under the page header. Kept in step with the
// `.chat-modul__tabs` rule below.
const CALL_CHAT_TABS_HEIGHT = 36
// Height of the room header above those tabs, in px: RoomHeader's compact one, which is its
// small avatar (28) with a small space (8) above and below.
const CALL_CHAT_HEADER_HEIGHT = 44

export default {
  components: {
    HeaderMenu,
    PageFooter,
    Chat,
    CallChatTabs,
    CallChatToolbar,
    CallParticipants,
    RoomHeader,
    OsButton,
    OsIcon,
    Dock,
    VideoCall,
    LogoutGuard,
  },
  data() {
    return {
      CALL_CHAT_TABS_HEIGHT,
      CALL_CHAT_HEADER_HEIGHT,
      CALL_CHAT_TOOLBAR_HEIGHT,
      chatExporting: false,
    }
  },
  created() {
    this.icons = iconRegistry
  },
  mixins: [seo, mobile()],
  computed: {
    ...mapGetters({
      getShowChat: 'chat/showChat',
      showVideoCall: 'videoCall/showVideoCall',
      videoCallMinimized: 'videoCall/minimized',
      videoCallGroupId: 'videoCall/groupId',
      videoCallGroupName: 'videoCall/groupName',
      videoCallGroupSlug: 'videoCall/groupSlug',
      videoCallGroupAvatar: 'videoCall/groupAvatar',
      videoCallPhase: 'videoCall/phase',
      videoCallChatRoomId: 'videoCall/chatRoomId',
      videoCallPageBars: 'videoCall/pageBars',
      participantsOpen: 'videoCall/participantsOpen',
      participantsView: 'videoCall/participantsView',
    }),
    // The participants of the parked call, shown in this window: there is no sidebar while the
    // call is parked. Without a chat open as well — the list keeps the window open by itself.
    participantsInWindow() {
      return (
        this.showVideoCall &&
        this.videoCallMinimized &&
        !this.isMobile &&
        this.videoCallPhase === 'in-call' &&
        this.participantsOpen &&
        !!this.participantsView
      )
    },
    // Which chat is asked for, as one value to watch — anew with every opening, the same chat
    // opened again included.
    openChatTarget() {
      const { showChat, chatUserId, groupId, roomId, openings } = this.getShowChat
      return showChat ? [chatUserId, groupId, roomId, openings].join('|') : null
    },
    // As high as the chat it stands for (Chat.vue's chatHeight beside a parked call).
    participantsHeight() {
      return `calc(100dvh - ${420 + CALL_CHAT_TABS_HEIGHT + CALL_CHAT_HEADER_HEIGHT}px)`
    },
    chatLivesInVideoSidebar() {
      // Move the chat into the call's sidebar **only when the chat is for the
      // very same group as the video call** — or is the call's own conference
      // chat. Otherwise (different group or no group, e.g. user chat) keep the
      // floating chat-modul so the user doesn't lose their conversation when
      // the video gets maximized.
      // The phase check (instead of a route check) lets the modul → sidebar
      // hand-off happen in the same reactive tick as the maximize click,
      // avoiding a brief moment with two chats visible side by side.
      return (
        this.showVideoCall &&
        // On a phone the chat stays in the call even while the call is a bar below the header:
        // there is no chat window beside it, and it is there again as the call comes back.
        (!this.videoCallMinimized || this.isMobile) &&
        (this.videoCallPhase === 'in-call' || this.videoCallPhase === 'connecting') &&
        ((!!this.getShowChat.groupId && this.getShowChat.groupId === this.videoCallGroupId) ||
          (!!this.getShowChat.roomId && this.getShowChat.roomId === this.videoCallChatRoomId))
      )
    },
    // Which of the running call's two chats the window shows: 'call', 'group', or null
    // for any other chat.
    callChatTab() {
      return activeCallChatTab(this.getShowChat, {
        groupId: this.videoCallGroupId,
        chatRoomId: this.videoCallChatRoomId,
      })
    },
    // The conference chat's toolbar: while that chat is open below the tabs.
    callChatToolbar() {
      return this.showCallChatTabs && !this.participantsInWindow && this.callChatTab === 'call'
    },
    showCallChatTabs() {
      // Only where there is a choice: in a call whose conference chat the server has
      // confirmed, and for a chat that is one of the call's two.
      return (
        this.showVideoCall &&
        this.videoCallPhase === 'in-call' &&
        ((!!this.videoCallChatRoomId && this.callChatTab !== null) || !!this.participantsInWindow)
      )
    },
    // The hint above the messages, for the two chats of a running call only: the same as
    // the hint on their tabs. A chat outside a call has nothing to be told apart from.
    callChatHint() {
      if (!this.showCallChatTabs) return null
      return this.callChatTab === 'call'
        ? this.$t('videoCall.chatTabs.callHint')
        : this.$t('videoCall.chatTabs.groupHint')
    },
    // Both of the call's chats are the group's, so the header above them names the group —
    // as the call's own header does.
    callGroupProfile() {
      return {
        id: this.videoCallGroupId,
        name: this.videoCallGroupName || this.videoCallGroupSlug || '',
        avatar: this.videoCallGroupAvatar,
      }
    },
    callGroupRoute() {
      if (!this.videoCallGroupId || !this.videoCallGroupSlug) return null
      return {
        name: 'groups-id-slug',
        params: { id: this.videoCallGroupId, slug: this.videoCallGroupSlug },
      }
    },
    chatRenderedElsewhere() {
      // Don't draw the floating chat-modul when the chat is already shown by
      // some other surface: the maximized chat page (/chat) or the video
      // call's sidebar.
      return this.chatLivesInVideoSidebar || this.$route.name === 'chat'
    },
    // A reload the app asked for (a branding switch) waits for unsaved changes (#10354) — and not
    // only for the call, which tells its participants itself.
    reloadWaitsForUnsavedChanges() {
      return (
        !!this.$store.getters['reload/pending'] &&
        reloadBlockers(this.$store).some((name) => name !== CALL_BLOCKER)
      )
    },
  },
  watch: {
    reloadWaitsForUnsavedChanges(waits) {
      if (waits) this.$toast.info(this.$t('actions.unsavedChanges.reloadPending'))
    },
    // A chat opened from anywhere (a profile, a group) is shown, not hidden behind the call's
    // participants. The call's own chat following it to a new room is no such opening.
    openChatTarget(target) {
      if (!target || !this.participantsOpen) return
      if (this.getShowChat.roomId && this.getShowChat.roomId === this.videoCallChatRoomId) return
      this.setParticipantsOpen(false)
    },
    'getShowChat.showChat'(open) {
      // On a phone a chat opens on the chat page — except the chats of the call one is
      // in, which the call shows itself, below the video.
      if (open && this.isMobile && !this.chatLivesInVideoSidebar) {
        const { chatUserId, groupId } = this.getShowChat
        const query = {}
        if (chatUserId) query.userId = chatUserId
        if (groupId) query.groupId = groupId
        this.showChat({ showChat: false, chatUserId: null, groupId: null })
        if (this.$route.path === '/chat') {
          // Already on chat page — update query to trigger openFromQuery watcher
          this.$router.replace({ path: '/chat', query })
        } else {
          this.$router.push({ path: '/chat', query })
        }
      }
    },
  },
  methods: {
    // Logging out was confirmed during a call (LogoutGuard): leave it the usual way, the last
    // moderator asked who moderates next. Without the call window there is nothing to leave.
    leaveCallForLogout() {
      if (this.$refs.videoCall) this.$refs.videoCall.requestLeave()
      else this.$refs.logoutGuard.handoverCancelled()
    },
    ...mapMutations({
      showChat: 'chat/SET_OPEN_CHAT',
      setVideoCallEnabled: 'videoCall/SET_ENABLED',
      setParticipantsOpen: 'videoCall/SET_PARTICIPANTS_OPEN',
    }),
    closeSingleRoom() {
      this.setParticipantsOpen(false)
      this.showChat({ showChat: false, chatUserId: null, groupId: null })
    },
    // What the list asks of the call itself; the call is mounted while there is a list.
    callAction(method, ...args) {
      const call = this.$refs.videoCall
      if (call) call[method](...args)
    },
    // The export is the chat's own doing; only its button sits in the header drawn here.
    async exportChat() {
      const chat = this.$refs.chat
      if (!chat || this.chatExporting) return
      this.chatExporting = true
      try {
        await chat.exportRoom()
      } finally {
        this.chatExporting = false
      }
    },
  },
  beforeCreate() {
    this.$store.commit('chat/SET_OPEN_CHAT', { showChat: false, chatUserId: null, groupId: null })
  },
  apollo: {
    videoCallConfig: {
      query() {
        return videoCallConfigQuery()
      },
      result({ data }) {
        if (data && data.videoCallConfig) {
          this.setVideoCallEnabled(data.videoCallConfig.enabled)
        }
      },
      error(err) {
        // eslint-disable-next-line no-console
        console.warn('videoCallConfig query failed:', err)
      },
      fetchPolicy: 'cache-first',
    },
  },
}
</script>

<style>
.layout-default {
  /*  The dock rail is positioned against the layout, to line up with the page content. */
  position: relative;
}
.main-navigation {
  background-color: var(--color-header-background);
}

/*  Beside a maximized video call header and footer move out of the way with the call's own */
/*  bars: on a phone after a while without a touch, lying on the call see-through (glass), */
/*  on a desktop when the user asks to, solid (VideoCall.vue, barsOverlay / barsManual). */
.layout-default--call-bars-movable .main-navigation,
.layout-default--call-bars-movable .desktop-footer.ds-footer {
  transition: transform 0.3s ease;
}

.layout-default--call-bars-glass .main-navigation,
.layout-default--call-bars-glass .desktop-footer.ds-footer {
  backdrop-filter: blur(var(--video-call-bar-blur));
}

.layout-default--call-bars-glass .main-navigation {
  background-color: color-mix(
    in srgb,
    var(--video-call-bar-page-header-color) var(--video-call-bar-opacity),
    transparent
  );
}

.layout-default--call-bars-glass .desktop-footer.ds-footer {
  background-color: color-mix(
    in srgb,
    var(--video-call-bar-page-footer-color) var(--video-call-bar-opacity),
    transparent
  );
}

/*  Out of the keyboard's way too once they are gone: hidden when the slide has ended, and */
/*  back at once when they return (the transition above has no delay). */
.layout-default--call-bars-away .main-navigation,
.layout-default--call-bars-away .desktop-footer.ds-footer {
  box-shadow: none;
  visibility: hidden;
  transition:
    transform 0.3s ease,
    visibility 0s linear 0.3s;
}

.layout-default--call-bars-away .main-navigation {
  transform: translateY(-100%);
}

.layout-default--call-bars-away .desktop-footer.ds-footer {
  transform: translateY(100%);
}

@media (prefers-reduced-motion: reduce) {
  .layout-default--call-bars-movable .main-navigation,
  .layout-default--call-bars-movable .desktop-footer.ds-footer {
    transition: none;
  }
}
.main-container {
  padding-top: 6rem;
  padding-bottom: 8rem;
}

/*  On a phone the minimized call is a bar below the header (VideoCall.vue, docked): the page */
/*  moves down by its height, and so does what stands or sticks below the header. */
.layout-default--call-docked {
  --call-dock-height: 48px;
}

@media (--vp-mobile) {
  .main-container {
    padding-top: calc(4rem + var(--call-dock-height));
    padding-bottom: var(--space-x-small);
  }

  .desktop-footer {
    display: none;
  }

  .ds-container {
    padding-left: var(--space-x-small) !important;
    padding-right: var(--space-x-small) !important;
  }
}

.chat-modul {
  background-color: var(--chat-module-background);
  box-shadow: var(--box-shadow-large);
  width: 355px;
  position: fixed;
  bottom: 45px;
  right: 0;
  /*  Below the global tooltip/popover stack (var(--z-index-modal) - 2 = 9997) so header */
  /*  dropdowns (avatar menu, notifications) remain clickable on top of the chat. */
  z-index: var(--z-index-overlay);
  .close {
    padding: 10px;
    color: var(--chat-module-close-color);
    cursor: pointer;
  }
}

/*  The tabs between the two chats of a running call, below the room's header. Their */
/*  height is fixed, as the chat below is told how much room the two take */
/*  (CALL_CHAT_TABS_HEIGHT; the header's is RoomHeader's compact one, CALL_CHAT_HEADER_HEIGHT). */
.chat-modul__tabs {
  display: flex;
  align-items: center;
  box-sizing: border-box;
  height: 36px;
  /*  The tabs reach from edge to edge of the window, their underline with them. */
  padding: 0;
  background: var(--window-bar-background);
  border-bottom: 1px solid var(--border-color-softest);
}

.chat-modul__participants {
  display: flex;
  flex-direction: column;
  background: var(--background-color-base);
}

/*  When a minimized video call is anchored above the footer, lift the chat */
/*  above the video so both fit without overlap. Minimized video sits at */
/*  bottom: 45px (matching the chat's footer offset) and is 280px tall. */
/*  The inner chat content keeps its own height; whatever extends above the */
/*  viewport gets clipped by the browser, leaving the message input and the */
/*  latest messages visible — which is what the user interacts with. */
.chat-modul--with-video {
  bottom: 333px; /*  45 (video bottom) + 280 (video height) + 8 (gap) */
}
</style>
