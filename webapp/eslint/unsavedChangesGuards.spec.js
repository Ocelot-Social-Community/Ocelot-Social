/**
 * @jest-environment node
 */
// ESLint's RuleTester needs `structuredClone`, which the default jsdom environment lacks.
import { RuleTester } from 'eslint'
import vueParser from 'vue-eslint-parser'

import rule from './unsavedChangesGuards'

const ruleTester = new RuleTester({
  languageOptions: { parser: vueParser, ecmaVersion: 'latest', sourceType: 'module' },
})

const PAGE = '/app/webapp/pages/settings/example.vue'
const COMPONENT = '/app/webapp/components/Example/Example.vue'

const LEAVE = "import confirmLeaveIfUnsavedChanges from '~/mixins/confirmLeaveIfUnsavedChanges'"
const RELOAD = "import blockReloadWhileUnsaved from '~/mixins/blockReloadWhileUnsaved'"
const MODAL = '<confirm-modal v-if="showLeaveConfirmModal" :modalData="leaveConfirmModalData" />'

const vue = (template, script) => `<template><div>${template}</div></template>
<script>
${script}
</script>`

ruleTester.run('unsaved-changes-guards', rule, {
  valid: [
    // A form component and the page around it, each with its half.
    {
      filename: COMPONENT,
      code: vue(
        '<form />',
        `${RELOAD}
export default { mixins: [blockReloadWhileUnsaved], computed: { hasUnsavedChanges() { return false } } }`,
      ),
    },
    {
      filename: PAGE,
      code: vue(
        `<group-form ref="form" />${MODAL}`,
        `${LEAVE}
export default { mixins: [confirmLeaveIfUnsavedChanges], methods: { hasUnsavedChanges() { return false } } }`,
      ),
    },
    // A page holding the form's state itself has both.
    {
      filename: PAGE,
      code: vue(
        `<form />${MODAL}`,
        `${LEAVE}
${RELOAD}
export default {
  mixins: [confirmLeaveIfUnsavedChanges, blockReloadWhileUnsaved],
  methods: { hasUnsavedChanges() { return false } },
}`,
      ),
    },
    // (An exemption in the template, `<!-- eslint-disable-next-line … -->`, is honoured by
    // eslint-plugin-vue's comment-directive rule, which the RuleTester does not load.)
    // No form, no guard needed.
    { filename: PAGE, code: vue('<p />', 'export default {}') },
  ],
  invalid: [
    {
      filename: COMPONENT,
      code: vue('<form />', 'export default {}'),
      errors: [{ messageId: 'formNeedsReloadGuard' }],
    },
    {
      filename: PAGE,
      code: vue('<password-form />', 'export default {}'),
      errors: [{ messageId: 'pageNeedsLeaveGuard' }],
    },
    {
      filename: PAGE,
      code: vue(
        '<form />',
        `${RELOAD}
export default { mixins: [blockReloadWhileUnsaved], methods: { hasUnsavedChanges() { return false } } }`,
      ),
      errors: [{ messageId: 'pageNeedsLeaveGuard' }],
    },
    {
      filename: COMPONENT,
      code: vue('', `${RELOAD}\nexport default { mixins: [blockReloadWhileUnsaved] }`),
      errors: [{ messageId: 'reloadGuardNeedsState' }],
    },
    // beforeRouteLeave never fires below the page.
    {
      filename: COMPONENT,
      code: vue(
        MODAL,
        `${LEAVE}
export default { mixins: [confirmLeaveIfUnsavedChanges], methods: { hasUnsavedChanges() { return false } } }`,
      ),
      errors: [{ messageId: 'leaveGuardOnlyOnPages' }],
    },
    // The mixin calls it; a computed is no function.
    {
      filename: PAGE,
      code: vue(
        MODAL,
        `${LEAVE}
export default { mixins: [confirmLeaveIfUnsavedChanges], computed: { hasUnsavedChanges() { return false } } }`,
      ),
      errors: [{ messageId: 'leaveGuardNeedsMethod' }],
    },
    // Each form is reported on its own: an exemption before the first must not cover the second.
    {
      filename: COMPONENT,
      code: vue('<form /><form />', 'export default {}'),
      errors: [{ messageId: 'formNeedsReloadGuard' }, { messageId: 'formNeedsReloadGuard' }],
    },
    {
      filename: PAGE,
      code: vue('<group-form /><password-form />', 'export default {}'),
      errors: [{ messageId: 'pageNeedsLeaveGuard' }, { messageId: 'pageNeedsLeaveGuard' }],
    },
    // A condition that mentions the flag but hides the dialog when it is set.
    {
      filename: PAGE,
      code: vue(
        '<confirm-modal v-if="!showLeaveConfirmModal" />',
        `${LEAVE}
export default { mixins: [confirmLeaveIfUnsavedChanges], methods: { hasUnsavedChanges() { return false } } }`,
      ),
      errors: [{ messageId: 'leaveGuardNeedsModal' }],
    },
    // Without the dialog the navigation waits for an answer nobody can give.
    {
      filename: PAGE,
      code: vue(
        '<confirm-modal v-if="showOtherModal" />',
        `${LEAVE}
export default { mixins: [confirmLeaveIfUnsavedChanges], methods: { hasUnsavedChanges() { return false } } }`,
      ),
      errors: [{ messageId: 'leaveGuardNeedsModal' }],
    },
  ],
})
