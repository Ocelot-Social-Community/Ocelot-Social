// Unsaved changes are guarded against two ways of leaving, by two mixins, in two places:
//
// - confirmLeaveIfUnsavedChanges: navigation inside the app (Vue Router). On the PAGE, because
//   `beforeRouteLeave` only fires on the component the router matched. The page implements the
//   method `hasUnsavedChanges()` and renders the dialog:
//   `<confirm-modal v-if="showLeaveConfirmModal" …>` — without it the navigation waits for an
//   answer to a dialog nobody sees.
// - blockReloadWhileUnsaved: reloading, closing the tab, typing a new address, and a reload the app
//   asks for. On the component that holds the form's state, because it watches `hasUnsavedChanges`,
//   which therefore has to be reactive (a method or a computed of the component itself).
//
// This rule checks that a component using one of them does so as described, and that a form is
// guarded at all:
// - a component whose template has a `<form>` uses blockReloadWhileUnsaved,
// - a page with a `<form>`, or with one of the form components below, uses
//   confirmLeaveIfUnsavedChanges.
// "Has a form" stands in for "has something to lose", and is not the same: a login or a search has
// nothing worth asking about. Such a form is exempted where it stands, with the reason:
//   <!-- eslint-disable-next-line ocelot/unsaved-changes-guards -- only a search -->
// A page without a `<form>` (a list of checkboxes) is not found by it at all.

const LEAVE = 'confirmLeaveIfUnsavedChanges'
const RELOAD = 'blockReloadWhileUnsaved'
const MIXIN_PATHS = {
  [LEAVE]: /(^|\/)mixins\/confirmLeaveIfUnsavedChanges(\.js)?$/,
  [RELOAD]: /(^|\/)mixins\/blockReloadWhileUnsaved(\.js)?$/,
}

// Components that hold a form a page embeds; the page needs the leave guard for them.
const FORM_COMPONENTS = [
  'comment-form',
  'contribution-form',
  'group-form',
  'my-something-list',
  'password-form',
]

const isPage = (filename) => /(^|[\\/])pages[\\/]/.test(filename)

const propertyName = (property) =>
  property.type === 'Property' && !property.computed
    ? (property.key.name ?? property.key.value)
    : undefined

const findProperty = (object, name) =>
  object?.type === 'ObjectExpression'
    ? object.properties.find((property) => propertyName(property) === name)
    : undefined

// Every element of the template, depth first.
const elementsOf = (node, found = []) => {
  for (const child of node?.children ?? []) {
    if (child.type === 'VElement') {
      found.push(child)
      elementsOf(child, found)
    }
  }
  return found
}

const directive = (element, name) =>
  element.startTag.attributes.find(
    (attribute) => attribute.directive && attribute.key.name.name === name,
  )

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Guard forms against losing unsaved changes, and use the two guard mixins as they need',
    },
    schema: [],
    messages: {
      formNeedsReloadGuard:
        'A form with state of its own needs the `blockReloadWhileUnsaved` mixin, or say why it has nothing to lose: `<!-- eslint-disable-next-line ocelot/unsaved-changes-guards -- reason -->`.',
      pageNeedsLeaveGuard:
        'A page with a form needs the `confirmLeaveIfUnsavedChanges` mixin, or say why it has nothing to lose: `<!-- eslint-disable-next-line ocelot/unsaved-changes-guards -- reason -->`.',
      leaveGuardOnlyOnPages:
        '`confirmLeaveIfUnsavedChanges` only works on a page: `beforeRouteLeave` never fires on a component inside one.',
      leaveGuardNeedsMethod:
        '`confirmLeaveIfUnsavedChanges` needs the method `hasUnsavedChanges()` in `methods`.',
      leaveGuardNeedsModal:
        '`confirmLeaveIfUnsavedChanges` needs `<confirm-modal v-if="showLeaveConfirmModal" …>` in the template, or a navigation waits for a dialog nobody sees.',
      reloadGuardNeedsState:
        '`blockReloadWhileUnsaved` needs `hasUnsavedChanges` in `methods` or `computed`.',
    },
  },
  create(context) {
    const filename = context.filename
    // The local names the two mixins are imported as.
    const imported = {}
    let component

    return {
      ImportDeclaration(node) {
        for (const [mixin, path] of Object.entries(MIXIN_PATHS)) {
          if (!path.test(node.source.value)) continue
          const specifier = node.specifiers.find((s) => s.type === 'ImportDefaultSpecifier')
          if (specifier) imported[mixin] = specifier.local.name
        }
      },
      ExportDefaultDeclaration(node) {
        if (node.declaration.type === 'ObjectExpression') component = node.declaration
      },
      'Program:exit'(program) {
        const mixinList = findProperty(component, 'mixins')?.value
        const used = {}
        if (mixinList?.type === 'ArrayExpression') {
          for (const entry of mixinList.elements) {
            for (const mixin of [LEAVE, RELOAD]) {
              if (entry?.type === 'Identifier' && entry.name === imported[mixin])
                used[mixin] = entry
            }
          }
        }
        const defines = (section) =>
          !!findProperty(findProperty(component, section)?.value, 'hasUnsavedChanges')
        const elements = elementsOf(program.templateBody)

        if (used[RELOAD] && !defines('methods') && !defines('computed')) {
          context.report({ node: used[RELOAD], messageId: 'reloadGuardNeedsState' })
        }

        if (used[LEAVE]) {
          if (!isPage(filename)) {
            context.report({ node: used[LEAVE], messageId: 'leaveGuardOnlyOnPages' })
          }
          if (!defines('methods')) {
            context.report({ node: used[LEAVE], messageId: 'leaveGuardNeedsMethod' })
          }
          // Exactly the flag: `!showLeaveConfirmModal` would mention it and hide the dialog.
          const hasModal = elements.some((element) => {
            if (element.rawName !== 'confirm-modal') return false
            const expression = directive(element, 'if')?.value?.expression
            return expression?.type === 'Identifier' && expression.name === 'showLeaveConfirmModal'
          })
          if (!hasModal) {
            context.report({ node: used[LEAVE], messageId: 'leaveGuardNeedsModal' })
          }
        }

        // Each form on its own, so an exemption stays with the form it stands before.
        for (const element of elements) {
          const isForm = element.rawName === 'form'
          if (isForm && !used[RELOAD]) {
            context.report({ loc: element.startTag.loc, messageId: 'formNeedsReloadGuard' })
          }
          const holdsForm = isForm || FORM_COMPONENTS.includes(element.rawName)
          if (holdsForm && isPage(filename) && !used[LEAVE]) {
            context.report({ loc: element.startTag.loc, messageId: 'pageNeedsLeaveGuard' })
          }
        }
      },
    }
  },
}
