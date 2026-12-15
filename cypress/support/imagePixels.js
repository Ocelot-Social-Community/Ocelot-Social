// Pixel checks on teaser images. The fixtures are one light colour, so a black border (#3185)
// shows up in the pixels along the edges.

// `img` must be loaded and readable from the page: same origin, or a data: URL.
export const expectNoBlackBorder = (img) => {
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  const context = canvas.getContext('2d')
  context.drawImage(img, 0, 0)
  const right = canvas.width - 1
  const bottom = canvas.height - 1
  const edges = [
    [0, 0],
    [right, 0],
    [0, bottom],
    [right, bottom],
    [right, Math.floor(bottom / 2)],
  ]
  edges.forEach(([x, y]) => {
    const [red, green, blue] = context.getImageData(x, y, 1, 1).data
    expect(red + green + blue, `brightness at ${x},${y}`).to.be.greaterThan(300)
  })
}

// An image on another origin (the image server) taints a canvas, so its pixels cannot be read
// from the page. cy.request fetches it outside the browser, and as a data: URL it is readable.
// Yields the image wrapped in jQuery: Cypress wraps every DOM element a command yields, so the
// next callback has to take the element out of it.
export const loadReadableImage = (url) =>
  cy.request({ url, encoding: 'base64' }).then(
    ({ body, headers }) =>
      new Cypress.Promise((resolve, reject) => {
        const img = new Image()
        img.onload = () => resolve(img)
        img.onerror = () => reject(new Error(`cannot load ${url}`))
        img.src = `data:${headers['content-type']};base64,${body}`
      }),
  )
