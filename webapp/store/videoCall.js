export const state = () => {
  return {
    enabled: false,
    showVideoCall: false,
    minimized: false,
    groupId: null,
    groupName: null,
    groupSlug: null,
    groupAvatar: null,
    participantCount: 0,
    // The conference chat of the call the user is in: the room only its participants
    // share. Null outside a call, and until the server has confirmed the participation.
    chatRoomId: null,
    // Unread messages in that conference chat. It is kept out of the header's chat badge,
    // so the call shows the number itself: on its chat button and on the "Call" tab.
    conferenceUnread: 0,
    // Unread messages in the chat of the group the call takes place in — the other of the
    // call's two chats, counted here for the tab that leads to it.
    groupChatUnread: 0,
    // Which of the call's two chats was looked at last: 'call' or 'group'. Kept across
    // closing the chat and across calls, so the chat button opens where one left off.
    lastChatTab: 'call',
    // Whether the viewer may read the chat of the call's group (group.chat.read): without it the
    // group's tab is offered greyed, with the reason, and never opened. Unknown counts as yes —
    // the chat refuses anyway — until the call has asked the group (VideoCall).
    groupChatReadable: true,
    // Whether the call's sidebar shows its participants rather than one of its chats. The
    // third tab beside the two chats; the chat store knows nothing of it.
    participantsOpen: false,
    // What the participant list shows, as the call keeps it: { people, moderation,
    // mayTakeOver, locallyMuted }. Here for the floating window beside the parked call, which
    // shows the list without being the call.
    participantsView: null,
    // 'idle' | 'prejoin' | 'connecting' | 'in-call' — mirrors VideoCall's local
    // phase so the layout can decide where the chat lives.
    phase: 'idle',
    // How the page's header and footer stand to the call. 'normal': the call sits between
    // them. 'overlay': the call fills the window and they lie on it, see-through; 'hidden':
    // they have moved out of the way along with the call's own bars (nobody touched it).
    // 'manual': solid around the maximized call on a desktop; 'collapsed': moved out of the
    // way there, by the user's button. 'docked': as 'normal', with the minimized call as a bar
    // below the header on a phone, which the page makes room for.
    pageBars: 'normal',
  }
}

export const mutations = {
  SET_ENABLED(state, enabled) {
    state.enabled = !!enabled
  },
  OPEN(state, { groupId, groupName, groupSlug, groupAvatar }) {
    // The group's call is running already (its button pressed again while the call is
    // parked): bring it up, and leave what the running call knows — its conference chat,
    // the unread counts, the number of participants. Nothing would set them again, as the
    // call stays connected. Group info only where it is given.
    if (state.showVideoCall && state.groupId === groupId) {
      state.minimized = false
      if (groupName) state.groupName = groupName
      if (groupSlug) state.groupSlug = groupSlug
      if (groupAvatar) state.groupAvatar = groupAvatar
      return
    }
    state.showVideoCall = true
    state.minimized = false
    state.groupId = groupId
    state.groupName = groupName || null
    state.groupSlug = groupSlug || null
    state.groupAvatar = groupAvatar || null
    // Reset stale count from a previous call so the badge doesn't briefly show
    // another group's participant number before the query/subscription updates.
    state.participantCount = 0
    state.chatRoomId = null
    state.conferenceUnread = 0
    state.groupChatUnread = 0
    state.groupChatReadable = true
    state.participantsOpen = false
    state.participantsView = null
  },
  // Update group info post-hoc (e.g. after fetching by ID for a direct URL).
  SET_GROUP_INFO(state, { groupId, groupName, groupSlug, groupAvatar }) {
    if (!groupId || state.groupId !== groupId) return
    if (groupName !== undefined) state.groupName = groupName || null
    if (groupSlug !== undefined) state.groupSlug = groupSlug || null
    if (groupAvatar !== undefined) state.groupAvatar = groupAvatar || null
  },
  CLOSE(state) {
    state.showVideoCall = false
    state.minimized = false
    state.groupId = null
    state.groupName = null
    state.groupSlug = null
    state.groupAvatar = null
    state.phase = 'idle'
    state.pageBars = 'normal'
    state.participantCount = 0
    state.chatRoomId = null
    state.conferenceUnread = 0
    state.groupChatUnread = 0
    state.groupChatReadable = true
    state.participantsOpen = false
    state.participantsView = null
  },
  SET_MINIMIZED(state, minimized) {
    state.minimized = !!minimized
  },
  SET_PHASE(state, phase) {
    state.phase = phase || 'idle'
  },
  SET_PARTICIPANT_COUNT(state, count) {
    state.participantCount = Number(count) || 0
  },
  SET_CHAT_ROOM_ID(state, roomId) {
    const next = roomId || null
    // Another room, or none: what was unread belongs to the room before.
    if (next !== state.chatRoomId) state.conferenceUnread = 0
    state.chatRoomId = next
  },
  SET_CONFERENCE_UNREAD(state, count) {
    state.conferenceUnread = Number(count) || 0
  },
  SET_GROUP_CHAT_UNREAD(state, count) {
    state.groupChatUnread = Number(count) || 0
  },
  SET_GROUP_CHAT_READABLE(state, readable) {
    state.groupChatReadable = !!readable
  },
  SET_PARTICIPANTS_VIEW(state, view) {
    state.participantsView = view || null
  },
  SET_PARTICIPANTS_OPEN(state, open) {
    state.participantsOpen = !!open
  },
  SET_LAST_CHAT_TAB(state, tab) {
    state.lastChatTab = tab === 'group' ? 'group' : 'call'
  },
  SET_PAGE_BARS(state, pageBars) {
    state.pageBars = ['overlay', 'hidden', 'manual', 'collapsed', 'docked'].includes(pageBars)
      ? pageBars
      : 'normal'
  },
}

export const getters = {
  enabled(state) {
    return state.enabled
  },
  showVideoCall(state) {
    return state.showVideoCall
  },
  minimized(state) {
    return state.minimized
  },
  groupId(state) {
    return state.groupId
  },
  groupName(state) {
    return state.groupName
  },
  groupSlug(state) {
    return state.groupSlug
  },
  groupAvatar(state) {
    return state.groupAvatar
  },
  participantCount(state) {
    return state.participantCount
  },
  chatRoomId(state) {
    return state.chatRoomId
  },
  conferenceUnread(state) {
    return state.conferenceUnread
  },
  groupChatUnread(state) {
    return state.groupChatUnread
  },
  lastChatTab(state) {
    return state.lastChatTab
  },
  groupChatReadable(state) {
    return state.groupChatReadable
  },
  participantsOpen(state) {
    return state.participantsOpen
  },
  participantsView(state) {
    return state.participantsView
  },
  phase(state) {
    return state.phase
  },
  pageBars(state) {
    return state.pageBars
  },
}
