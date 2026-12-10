/** Durable settings namespace for product-wide GUI onboarding facts. */
export const WELCOME_NOTICE_SETTINGS_NAMESPACE = 'ui-onboarding'

/** Field storing the last welcome notice version the user acknowledged. */
export const WELCOME_NOTICE_ACK_FIELD = 'welcomeNoticeVersion'

/**
 * Bump only when the notice changes materially and every user should see it
 * again. The acknowledgement is compared for exact equality.
 */
export const WELCOME_NOTICE_VERSION = '2026-12-10.1'

/** The complete editable welcome notice in both supported GUI locales. */
export const WELCOME_NOTICE_COPY = {
  zh: {
    title: '欢迎使用 UQMR',
    body: 'UQMR 基于开源的 DeepSeek Harness（MIT 许可）构建，面向不确定性量化与多尺度可靠性领域。当前 0.1 版本仍处在持续改进与打磨阶段，欢迎随时反馈使用建议；核心插件与基础 API 将随上游与领域需求快速迭代、持续演化。\n\n我们期待在开源、开放、可复用、可组合的基础设施之上，与研究者、工程师一起探索智能上限。',
    continueLabel: '继续',
  },
  en: {
    title: 'Welcome to UQMR',
    body: 'UQMR is built on the open-source DeepSeek Harness (MIT licensed) for uncertainty quantification and multiscale reliability. The current 0.1 release is still being refined — feedback is welcome, and core plugins and foundational APIs will keep evolving rapidly with upstream and domain needs.\n\nWe look forward to exploring the limits of intelligence with researchers and engineers, building on open-source, open, reusable, and composable infrastructure.',
    continueLabel: 'Continue',
  },
} as const
