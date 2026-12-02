/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Distinct Google Brand Color Themes for NewsPress Commercial Plans
 * Blue (#4285F4) · Yellow (#FBBC05) · Green (#34A853) · Red (#EA4335) · Purple (#9334E6)
 */

import { PublishingPlanId } from '../types/billing';

export interface PlanGoogleColorTheme {
  colorName: string;
  hex: string;
  topBarClass: string;
  cardSurfaceClass: string;
  cardBorderClass: string;
  activeRingClass: string;
  accentTextClass: string;
  dividerClass: string;
  buttonSolidClass: string;
  buttonOutlineClass: string;
  currentBadgeClass: string;
  landingSurfaceClass: string;
  landingBorderClass: string;
  landingDividerClass: string;
  landingLabelClass: string;
  landingButtonClass: string;
  handoverCardClass: string;
  handoverTitleClass: string;
}

const GOOGLE_BLUE_THEME: PlanGoogleColorTheme = {
  colorName: 'Google Blue',
  hex: '#4285F4',
  topBarClass: 'bg-[#4285F4]',
  cardSurfaceClass: 'bg-[#F4F8FE] dark:bg-[#131E33]',
  cardBorderClass: 'border-[#4285F4]/40 dark:border-[#4285F4]/45',
  activeRingClass: 'ring-2 ring-[#4285F4] border-[#4285F4]',
  accentTextClass: 'text-[#1967D2] dark:text-[#8AB4F8]',
  dividerClass: 'border-[#4285F4]/20 dark:border-[#4285F4]/25',
  buttonSolidClass: 'bg-[#1A73E8] hover:bg-[#1557B0] text-white border-transparent',
  buttonOutlineClass:
    'bg-white/90 dark:bg-slate-900/80 text-[#1967D2] dark:text-[#8AB4F8] border-[#4285F4]/50 hover:bg-[#E8F0FE] dark:hover:bg-[#1A3154]',
  currentBadgeClass: 'bg-[#1A73E8] text-white',
  landingSurfaceClass: 'bg-[#F4F8FE]',
  landingBorderClass: 'border-[#4285F4]/45',
  landingDividerClass: 'border-[#4285F4]/20',
  landingLabelClass: 'text-[#1967D2]',
  landingButtonClass: 'bg-[#1A73E8] hover:bg-[#1557B0] text-white',
  handoverCardClass: 'bg-[#131E33] border-[#4285F4]/50',
  handoverTitleClass: 'text-[#8AB4F8]',
};

const GOOGLE_YELLOW_THEME: PlanGoogleColorTheme = {
  colorName: 'Google Yellow',
  hex: '#FBBC05',
  topBarClass: 'bg-[#FBBC05]',
  cardSurfaceClass: 'bg-[#FEFBF0] dark:bg-[#29220E]',
  cardBorderClass: 'border-[#FBBC05]/65 dark:border-[#FBBC05]/45',
  activeRingClass: 'ring-2 ring-[#F9AB00] border-[#F9AB00]',
  accentTextClass: 'text-[#B06000] dark:text-[#FDD663]',
  dividerClass: 'border-[#FBBC05]/30 dark:border-[#FBBC05]/25',
  buttonSolidClass: 'bg-[#E37400] hover:bg-[#B06000] text-white border-transparent',
  buttonOutlineClass:
    'bg-white/90 dark:bg-slate-900/80 text-[#B06000] dark:text-[#FDD663] border-[#FBBC05]/60 hover:bg-[#FEF7E0] dark:hover:bg-[#3A2E10]',
  currentBadgeClass: 'bg-[#E37400] text-white',
  landingSurfaceClass: 'bg-[#FEFBF0]',
  landingBorderClass: 'border-[#FBBC05]/70',
  landingDividerClass: 'border-[#FBBC05]/30',
  landingLabelClass: 'text-[#B06000]',
  landingButtonClass: 'bg-[#E37400] hover:bg-[#B06000] text-white',
  handoverCardClass: 'bg-[#29220E] border-[#FBBC05]/50',
  handoverTitleClass: 'text-[#FDD663]',
};

const GOOGLE_GREEN_THEME: PlanGoogleColorTheme = {
  colorName: 'Google Green',
  hex: '#34A853',
  topBarClass: 'bg-[#34A853]',
  cardSurfaceClass: 'bg-[#F2FAF4] dark:bg-[#102619]',
  cardBorderClass: 'border-[#34A853]/45 dark:border-[#34A853]/45',
  activeRingClass: 'ring-2 ring-[#34A853] border-[#34A853]',
  accentTextClass: 'text-[#137333] dark:text-[#81C995]',
  dividerClass: 'border-[#34A853]/20 dark:border-[#34A853]/25',
  buttonSolidClass: 'bg-[#1E8E3E] hover:bg-[#137333] text-white border-transparent',
  buttonOutlineClass:
    'bg-white/90 dark:bg-slate-900/80 text-[#137333] dark:text-[#81C995] border-[#34A853]/50 hover:bg-[#E6F4EA] dark:hover:bg-[#173824]',
  currentBadgeClass: 'bg-[#1E8E3E] text-white',
  landingSurfaceClass: 'bg-[#F2FAF4]',
  landingBorderClass: 'border-[#34A853]/50',
  landingDividerClass: 'border-[#34A853]/20',
  landingLabelClass: 'text-[#137333]',
  landingButtonClass: 'bg-[#1E8E3E] hover:bg-[#137333] text-white',
  handoverCardClass: 'bg-[#102619] border-[#34A853]/50',
  handoverTitleClass: 'text-[#81C995]',
};

const GOOGLE_RED_THEME: PlanGoogleColorTheme = {
  colorName: 'Google Red',
  hex: '#EA4335',
  topBarClass: 'bg-[#EA4335]',
  cardSurfaceClass: 'bg-[#FEF4F3] dark:bg-[#2B1413]',
  cardBorderClass: 'border-[#EA4335]/45 dark:border-[#EA4335]/50',
  activeRingClass: 'ring-2 ring-[#EA4335] border-[#EA4335]',
  accentTextClass: 'text-[#C5221F] dark:text-[#F28B82]',
  dividerClass: 'border-[#EA4335]/20 dark:border-[#EA4335]/25',
  buttonSolidClass: 'bg-[#D93025] hover:bg-[#A50E0E] text-white border-transparent',
  buttonOutlineClass:
    'bg-white/90 dark:bg-slate-900/80 text-[#C5221F] dark:text-[#F28B82] border-[#EA4335]/50 hover:bg-[#FCE8E6] dark:hover:bg-[#3F1B19]',
  currentBadgeClass: 'bg-[#D93025] text-white',
  landingSurfaceClass: 'bg-[#FEF4F3]',
  landingBorderClass: 'border-[#EA4335]/55',
  landingDividerClass: 'border-[#EA4335]/20',
  landingLabelClass: 'text-[#C5221F]',
  landingButtonClass: 'bg-[#D93025] hover:bg-[#A50E0E] text-white',
  handoverCardClass: 'bg-[#2B1413] border-[#EA4335]/50',
  handoverTitleClass: 'text-[#F28B82]',
};

const GOOGLE_PURPLE_THEME: PlanGoogleColorTheme = {
  colorName: 'Google Purple',
  hex: '#9334E6',
  topBarClass: 'bg-[#9334E6]',
  cardSurfaceClass: 'bg-[#F8F3FE] dark:bg-[#221533]',
  cardBorderClass: 'border-[#9334E6]/45 dark:border-[#A142F4]/50',
  activeRingClass: 'ring-2 ring-[#9334E6] border-[#9334E6]',
  accentTextClass: 'text-[#7627BB] dark:text-[#D7AEFB]',
  dividerClass: 'border-[#9334E6]/20 dark:border-[#A142F4]/25',
  buttonSolidClass: 'bg-[#8430CE] hover:bg-[#681DA8] text-white border-transparent',
  buttonOutlineClass:
    'bg-white/90 dark:bg-slate-900/80 text-[#7627BB] dark:text-[#D7AEFB] border-[#9334E6]/50 hover:bg-[#F3E8FD] dark:hover:bg-[#321E4A]',
  currentBadgeClass: 'bg-[#8430CE] text-white',
  landingSurfaceClass: 'bg-[#F8F3FE]',
  landingBorderClass: 'border-[#9334E6]/50',
  landingDividerClass: 'border-[#9334E6]/20',
  landingLabelClass: 'text-[#7627BB]',
  landingButtonClass: 'bg-[#8430CE] hover:bg-[#681DA8] text-white',
  handoverCardClass: 'bg-[#221533] border-[#9334E6]/50',
  handoverTitleClass: 'text-[#D7AEFB]',
};

export const PLAN_GOOGLE_THEMES: Record<PublishingPlanId, PlanGoogleColorTheme> = {
  BASIC: GOOGLE_BLUE_THEME,
  PAY_AS_YOU_GO: GOOGLE_YELLOW_THEME,
  STANDARD: GOOGLE_GREEN_THEME,
  BROADCAST_PRO: GOOGLE_RED_THEME,
  PREMIUM: GOOGLE_PURPLE_THEME,
  CREATOR: GOOGLE_GREEN_THEME,
  ENTERPRISE: GOOGLE_PURPLE_THEME,
};

export function getPlanGoogleTheme(planId: PublishingPlanId): PlanGoogleColorTheme {
  return PLAN_GOOGLE_THEMES[planId] || GOOGLE_BLUE_THEME;
}
