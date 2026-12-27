import { setElementTooltip, removeElementTooltip, hasElementTooltip } from './elementTooltip'

describe('elementTooltip', () => {
  let element
  const tooltip = () => document.getElementById(element.getAttribute('aria-describedby'))

  beforeEach(() => {
    element = document.createElement('button')
    document.body.appendChild(element)
  })

  afterEach(() => {
    removeElementTooltip(element)
    element.remove()
  })

  it('gives an element a tooltip', () => {
    setElementTooltip(element, { content: 'Hint', placement: 'left' })
    expect(hasElementTooltip(element)).toBe(true)
    expect(tooltip().getAttribute('role')).toBe('tooltip')
    expect(tooltip().textContent).toBe('Hint')
  })

  it('changes the tooltip it has, instead of adding a second', () => {
    setElementTooltip(element, 'Hint')
    const id = element.getAttribute('aria-describedby')
    setElementTooltip(element, 'Other hint')
    expect(element.getAttribute('aria-describedby')).toBe(id)
    expect(tooltip().textContent).toBe('Other hint')
    expect(document.querySelectorAll('[role="tooltip"]')).toHaveLength(1)
  })

  it('takes the tooltip off again', () => {
    setElementTooltip(element, 'Hint')
    const id = element.getAttribute('aria-describedby')
    removeElementTooltip(element)
    expect(hasElementTooltip(element)).toBe(false)
    expect(element.hasAttribute('aria-describedby')).toBe(false)
    expect(document.getElementById(id)).toBeNull()
  })

  it('leaves an element without a tooltip as it is', () => {
    removeElementTooltip(element)
    expect(hasElementTooltip(element)).toBe(false)
  })
})
