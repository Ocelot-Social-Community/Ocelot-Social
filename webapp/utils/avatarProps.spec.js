import { avatarProps } from './avatarProps'

describe('avatarProps', () => {
  it.each([[null], [undefined], [{ name: null }], [{ name: 'Anonymous' }]])(
    'has no name for the anonymous profile %j',
    (profile) => {
      expect(avatarProps(profile).name).toBeUndefined()
    },
  )

  it('takes the name of a user', () => {
    expect(avatarProps({ name: 'Matt Rider' })).toEqual({ name: 'Matt Rider' })
  })

  it('takes the name of a group, also when it is called Anonymous', () => {
    expect(avatarProps({ __typename: 'Group', name: 'Anonymous' }).name).toBe('Anonymous')
  })

  it('takes the picture and its sizes', () => {
    const avatar = { url: 'a.jpg', w320: 'a-320.jpg', w640: 'a-640.jpg', w1024: 'a-1024.jpg' }
    expect(avatarProps({ name: 'Matt Rider', avatar })).toEqual({
      name: 'Matt Rider',
      title: 'Matt Rider',
      src: 'a.jpg',
      srcset: 'a-320.jpg 320w, a-640.jpg 640w, a-1024.jpg 1024w',
    })
  })

  it('has no title without a picture, nor when told so', () => {
    const profile = { name: 'Matt Rider', avatar: { url: 'a.jpg' } }
    expect(avatarProps({ name: 'Matt Rider' })).not.toHaveProperty('title')
    expect(avatarProps(profile, { title: false })).not.toHaveProperty('title')
  })

  it('leaves out the sizes a picture does not have', () => {
    expect(avatarProps({ name: 'M', avatar: { url: 'a.jpg', w320: 'b.jpg' } }).srcset).toBe(
      'b.jpg 320w',
    )
    expect(avatarProps({ name: 'M', avatar: { url: 'a.jpg' } }).srcset).toBeUndefined()
  })
})
