'use client';

interface ThreadsPortfolioTabBarProps {
  tabs: string[];
  activeTab: string;
  onTabChange: (tab: string) => void;
  /** Sits at the bottom of the profile card (public profile) instead of
   *  standing on its own with a divider above the feed. */
  contained?: boolean;
}

export default function ThreadsPortfolioTabBar({
  tabs,
  activeTab,
  onTabChange,
  contained = false,
}: ThreadsPortfolioTabBarProps) {
  return (
    <div
      role="tablist"
      aria-label="Portfolio filter"
      className={`flex w-full overflow-x-auto scrollbar-hide ${
        contained ? 'mt-5 border-t border-[#f0f0f0] sm:mt-6' : 'mt-4 border-b border-zinc-200 sm:mt-5'
      }`}
    >
      {tabs.map((tab) => {
        const isActive = tab === activeTab;
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onTabChange(tab)}
            className={`h-[46px] shrink-0 whitespace-nowrap px-4 text-[15px] font-semibold transition-colors sm:h-12 sm:flex-1 sm:px-[18px] ${
              isActive
                ? 'text-[#0f0f0f] shadow-[inset_0_-1px_0_#0f0f0f]'
                : 'text-[#999] hover:text-[#555]'
            }`}
          >
            {tab}
          </button>
        );
      })}
    </div>
  );
}
