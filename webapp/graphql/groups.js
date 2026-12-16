import gql from 'graphql-tag'
import { location } from './fragments/location'
import { imageUrls } from './fragments/imageUrls'

// ------ mutations

export const createGroupMutation = () => {
  return gql`
    mutation (
      $id: ID
      $name: String!
      $slug: String
      $about: String
      $description: String!
      $template: String!
      $actionRadius: GroupActionRadius!
      $categoryIds: [ID]
      $locationName: String # empty string '' sets it to null
      $locationId: ID
      $lat: Float
      $lng: Float
    ) {
      CreateGroup(
        id: $id
        name: $name
        slug: $slug
        about: $about
        description: $description
        template: $template
        actionRadius: $actionRadius
        categoryIds: $categoryIds
        locationName: $locationName
        locationId: $locationId
        lat: $lat
        lng: $lng
      ) {
        id
        name
        slug
        createdAt
        updatedAt
        disabled
        deleted
        about
        description
        visibility
        actionRadius
        categories {
          id
          slug
          name
          icon
        }
        locationName
        myGroupRole {
          name
          label
        }
        myGroupPermissions
        mayElevateInGroup
        myGroupElevation {
          expiresAt
          reason
          outranksMembers
        }
        showMembers
      }
    }
  `
}

export const updateGroupMutation = () => {
  return gql`
    ${imageUrls}

    mutation (
      $id: ID!
      $name: String
      $slug: String
      $about: String
      $description: String
      $visibility: GroupVisibility
      $actionRadius: GroupActionRadius
      $categoryIds: [ID]
      $avatar: ImageInput
      $locationName: String # empty string '' sets it to null
      $locationId: ID
      $lat: Float
      $lng: Float
    ) {
      UpdateGroup(
        id: $id
        name: $name
        slug: $slug
        about: $about
        description: $description
        visibility: $visibility
        actionRadius: $actionRadius
        categoryIds: $categoryIds
        avatar: $avatar
        locationName: $locationName
        locationId: $locationId
        lat: $lat
        lng: $lng
      ) {
        id
        name
        slug
        createdAt
        updatedAt
        disabled
        deleted
        about
        description
        visibility
        actionRadius
        categories {
          id
          slug
          name
          icon
        }
        avatar {
          ...imageUrls
        }
        locationName
        myGroupRole {
          name
          label
        }
        myGroupPermissions
        mayElevateInGroup
        myGroupElevation {
          expiresAt
          reason
          outranksMembers
        }
        showMembers
      }
    }
  `
}

export const joinGroupMutation = () => {
  return gql`
    mutation ($groupId: ID!, $userId: ID!) {
      JoinGroup(groupId: $groupId, userId: $userId) {
        user {
          id
          name
          slug
        }
        membership {
          role
        }
      }
    }
  `
}

export const leaveGroupMutation = () => {
  return gql`
    mutation ($groupId: ID!, $userId: ID!) {
      LeaveGroup(groupId: $groupId, userId: $userId) {
        user {
          id
          name
          slug
        }
        membership {
          role
        }
      }
    }
  `
}

export const removeUserFromGroupMutation = () => {
  return gql`
    mutation ($groupId: ID!, $userId: ID!) {
      RemoveUserFromGroup(groupId: $groupId, userId: $userId) {
        user {
          id
          name
          slug
        }
        membership {
          role
        }
      }
    }
  `
}

// ------ queries

export const myGroupsForPostCreation = () => gql`
  query {
    Group(isMember: true) {
      id
      name
      slug
      visibility
      categories {
        id
        slug
      }
    }
  }
`

export const groupQuery = (i18n) => {
  const lang = i18n ? i18n.locale().toUpperCase() : 'EN'
  return gql`
    ${location('Group', lang)}
    ${imageUrls}

    query ($isMember: Boolean, $id: ID, $slug: String, $first: Int, $offset: Int) {
      Group(isMember: $isMember, id: $id, slug: $slug, first: $first, offset: $offset) {
        id
        name
        slug
        createdAt
        updatedAt
        disabled
        deleted
        about
        description
        visibility
        actionRadius
        isMutedByMe
        categories {
          id
          slug
          name
          icon
        }
        avatar {
          ...imageUrls
        }
        ...locationOnGroup
        membersCount
        myGroupRole {
          name
          label
        }
        myGroupPermissions
        mayElevateInGroup
        myGroupElevation {
          expiresAt
          reason
          outranksMembers
        }
        showMembers
      }
    }
  `
}

export const groupEditQuery = () => {
  return gql`
    ${imageUrls}

    query ($id: ID) {
      Group(id: $id) {
        id
        name
        slug
        about
        description
        visibility
        template
        actionRadius
        locationName
        categories {
          id
          slug
          name
          icon
        }
        avatar {
          ...imageUrls
        }
        myGroupRole {
          name
          label
        }
        myGroupPermissions
        mayElevateInGroup
        myGroupElevation {
          expiresAt
          reason
          outranksMembers
        }
        showMembers
        inviteCodes {
          createdAt
          code
          isValid
          redeemedBy {
            id
          }
          comment
          redeemedByCount
        }
      }
    }
  `
}

export const groupMembersQuery = () => {
  return gql`
    ${imageUrls}

    query ($id: ID!, $first: Int, $offset: Int, $includePending: Boolean, $nameFilter: String) {
      GroupMembers(
        id: $id
        first: $first
        offset: $offset
        includePending: $includePending
        nameFilter: $nameFilter
      ) {
        user {
          id
          name
          slug
          avatar {
            ...imageUrls
          }
        }
        membership {
          role
        }
      }
    }
  `
}

export const groupShowMembersChangedSubscription = () => {
  return gql`
    subscription GroupShowMembersChanged($groupId: ID!) {
      groupShowMembersChanged(groupId: $groupId) {
        groupId
      }
    }
  `
}

// Somebody joined, left, was removed or changed role: the member list is to be read again.
export const groupMembersChangedSubscription = () => {
  return gql`
    subscription GroupMembersChanged($groupId: ID!) {
      groupMembersChanged(groupId: $groupId) {
        groupId
      }
    }
  `
}

// The group was edited — its picture, name, description: the page reads it again.
export const groupUpdatedSubscription = () => {
  return gql`
    subscription GroupUpdated($groupId: ID!) {
      groupUpdated(groupId: $groupId) {
        groupId
      }
    }
  `
}

export const groupCountQuery = () => {
  return gql`
    query ($isMember: Boolean) {
      GroupCount(isMember: $isMember)
    }
  `
}

export const groupTeaserQuery = (i18n) => {
  const lang = i18n ? i18n.locale().toUpperCase() : 'EN'
  return gql`
    ${location('Group', lang)}
    ${imageUrls}

    query ($id: ID!) {
      Group(id: $id) {
        id
        name
        slug
        about
        visibility
        actionRadius
        myGroupRole {
          name
          label
        }
        myGroupPermissions
        mayElevateInGroup
        myGroupElevation {
          expiresAt
          reason
          outranksMembers
        }
        membersCount
        postsCount
        avatar {
          ...imageUrls
        }
        ...locationOnGroup
      }
    }
  `
}
