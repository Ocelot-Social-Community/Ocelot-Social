import _IconCheck from './svgs/check.svg?icon'
import _IconClose from './svgs/close.svg?icon'
import _IconEyeSlash from './svgs/eye-slash.svg?icon'
import _IconPlus from './svgs/plus.svg?icon'
import _IconQuestionCircle from './svgs/question-circle.svg?icon'
import _IconWarning from './svgs/warning.svg?icon'

import type { Component } from 'vue-demi'

export const IconCheck = _IconCheck
export const IconClose = _IconClose
export const IconEyeSlash = _IconEyeSlash
export const IconPlus = _IconPlus
export const IconQuestionCircle = _IconQuestionCircle
export const IconWarning = _IconWarning

export const SYSTEM_ICONS = {
  check: IconCheck,
  close: IconClose,
  eyeSlash: IconEyeSlash,
  plus: IconPlus,
  questionCircle: IconQuestionCircle,
  warning: IconWarning,
} as const satisfies Record<string, Component>

export type SystemIconName = keyof typeof SYSTEM_ICONS
