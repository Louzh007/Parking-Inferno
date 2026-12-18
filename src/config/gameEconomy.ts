/** 官方关卡每次碰撞统一的扣款。 */
export const CAMPAIGN_PENALTY_PER_HIT = 1000;

/**
 * 各官方关卡初始钱包（键为关卡 id）。
 * 数值 = 该关 HUD 显示的碰撞上限 × 每次扣款；钱包扣到 0 的那次碰撞即失败。
 */
export const CAMPAIGN_WALLETS = {
  1: 3000, // 旧城区：可碰 3 次
  2: 3000, // 樱花海岸：可碰 3 次
  3: 3000, // 荒漠公路：可碰 3 次
  4: 2000, // 地下车库：可碰 2 次
  5: 2000, // 高空作业：可碰 2 次
  6: 1000, // 弗雷尔卓德：可碰 1 次
  7: 2000, // 远洋甲板：可碰 2 次
} as const;

export function campaignWallet(levelId: keyof typeof CAMPAIGN_WALLETS) {
  return CAMPAIGN_WALLETS[levelId];
}
