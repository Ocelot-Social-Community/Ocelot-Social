/**
 * Component exports
 *
 * Single source of truth for all components.
 * Add new components here - they will automatically be:
 * - Available as named exports: import { OsButton } from '@ocelot-social/ui'
 * - Registered globally when using the plugin: app.use(OcelotUI)
 */

export { OsButton, buttonVariants, type ButtonSize, type ButtonVariants } from './OsButton'
export {
  OsIcon,
  ICON_SIZES,
  IconCheck,
  IconClose,
  IconEyeSlash,
  IconPlus,
  IconQuestionCircle,
  IconWarning,
  SYSTEM_ICONS,
  type SystemIconName,
} from './OsIcon'
export { OsAvatar, avatarVariants, type AvatarSize, type AvatarVariants } from './OsAvatar'
export { OsSpinner, SPINNER_SIZES } from './OsSpinner'
export { OsCard } from './OsCard'
export {
  OsBadge,
  badgeVariants,
  type BadgeShape,
  type BadgeSize,
  type BadgeVariant,
  type BadgeVariants,
} from './OsBadge'
export {
  OsEmptyState,
  emptyStateVariants,
  type EmptyStateAppearance,
  type EmptyStateSize,
  type EmptyStateVariants,
} from './OsEmptyState'
export { OsNumber, numberVariants, type NumberVariants } from './OsNumber'
export { OsModal, modalPanelVariants, type ModalPanelVariants, type ModalSize } from './OsModal'
export { OsConfirmDialog, type ConfirmDialogVariant } from './OsConfirmDialog'
export { OsDrawer, drawerPanelVariants, type DrawerSide, type DrawerVariants } from './OsDrawer'
export {
  OsMenu,
  OsMenuItem,
  menuItemVariants,
  type MenuItemVariant,
  type MenuItemVariants,
} from './OsMenu'
export { OsValidationHint } from './OsValidationHint'
export { OsToggleGroup, type ToggleGroupActivation, type ToggleGroupOption } from './OsToggleGroup'
export { OsFieldset } from './OsFieldset'
export {
  OsTabs,
  titleFits,
  TITLE_LEAST_EM,
  type TabMeasure,
  type TabsOption,
  type TabsSize,
} from './OsTabs'
export {
  OsTooltip,
  vOsTooltip,
  createTooltip,
  normalizeTooltipValue,
  tooltipsFromTitles,
  TOOLTIP_DELAY,
  type TitleTooltips,
  type Tooltip,
  type TooltipOptions,
  type TooltipPlacement,
  type TooltipValue,
} from './OsTooltip'
export { OsPopover, type PopoverPlacement, type PopoverStrategy } from './OsPopover'
export {
  OsDropdown,
  type DropdownDelay,
  type DropdownHoverListeners,
  type DropdownPlacement,
  type DropdownSlotProps,
  type DropdownStrategy,
  type DropdownTrigger,
} from './OsDropdown'
