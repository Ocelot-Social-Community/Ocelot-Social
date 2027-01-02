/**
 * What OsAvatar shows for a user or a group of the API. Without a `name` it stands for someone
 * anonymous, so that is decided here and not in the library.
 *
 *   <os-avatar v-bind="avatarProps(user)" />
 *
 * A picture has the name as its title, initials have none. `title: false` leaves it out, where a
 * popover or a tooltip says who it is.
 */
export function avatarProps(profile, { title = true } = {}) {
  const name = avatarName(profile)
  const picture = pictureOf(profile)
  return { name, ...picture, ...(title && name && picture.src ? { title: name } : {}) }
}

function avatarName(profile) {
  if (!profile?.name) return undefined
  // The name only marks an anonymous author; a group may simply be called that.
  const isAnonymous = profile.__typename !== 'Group' && profile.name.toLowerCase() === 'anonymous'
  return isAnonymous ? undefined : profile.name
}

function pictureOf(profile) {
  const { url, w320, w640, w1024 } = profile?.avatar || {}
  if (!url) return {}
  const sizes = [
    [w320, 320],
    [w640, 640],
    [w1024, 1024],
  ].filter(([src]) => src)
  return {
    src: url,
    srcset: sizes.map(([src, width]) => `${src} ${width}w`).join(', ') || undefined,
  }
}
