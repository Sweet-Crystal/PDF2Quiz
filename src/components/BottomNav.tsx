import { BookOpen, BookmarkCheck, BarChart3, CircleAlert, Settings } from 'lucide-react';
import type { AppRoute } from '../types';

interface BottomNavProps {
  current: AppRoute['name'];
  wrongCount: number;
  slashedCount: number;
  onNavigate: (route: AppRoute) => void;
}

export function BottomNav({ current, wrongCount, slashedCount, onNavigate }: BottomNavProps) {
  const items: Array<{
    name: AppRoute['name'];
    label: string;
    icon: typeof BookOpen;
    badge?: number;
  }> = [
    { name: 'home', label: '题库', icon: BookOpen },
    { name: 'wrong', label: '错题', icon: CircleAlert, badge: wrongCount },
    { name: 'slashed', label: '已斩', icon: BookmarkCheck, badge: slashedCount },
    { name: 'stats', label: '统计', icon: BarChart3 },
    { name: 'settings', label: '设置', icon: Settings },
  ];

  return (
    <nav className="safe-bottom sticky bottom-0 z-30 border-t border-paper-300/80 bg-paper-50/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-3xl items-stretch justify-around px-1">
        {items.map((item) => {
          const active = current === item.name;
          const Icon = item.icon;
          return (
            <button
              key={item.name}
              type="button"
              onClick={() => onNavigate({ name: item.name } as AppRoute)}
              className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors ${
                active ? 'text-brand-600' : 'text-ink-500 active:text-ink-900'
              }`}
            >
              <div className="relative">
                <Icon className="h-5 w-5" strokeWidth={active ? 2.3 : 1.8} />
                {item.badge != null && item.badge > 0 && (
                  <span
                    className={`absolute -right-2.5 -top-1.5 min-w-[16px] rounded-full px-1 text-center text-[10px] font-semibold leading-4 text-white ${
                      item.name === 'wrong' ? 'bg-rose-500' : 'bg-brand-500'
                    }`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
