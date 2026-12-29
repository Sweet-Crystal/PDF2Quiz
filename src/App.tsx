import { useCallback, useEffect, useState } from 'react';
import { db, getSettings } from './db';
import type { AppRoute } from './types';
import { BottomNav } from './components/BottomNav';
import { LongPressTooltip } from './components/LongPressTooltip';
import { HomePage } from './pages/HomePage';
import { WrongBookPage } from './pages/WrongBookPage';
import { SlashedPage } from './pages/SlashedPage';
import { StatsPage } from './pages/StatsPage';
import { SettingsPage } from './pages/SettingsPage';
import { ImportPage } from './pages/ImportPage';
import { BankOverviewPage } from './pages/BankOverviewPage';
import { PracticePage } from './pages/PracticePage';

export default function App() {
  const [routeStack, setRouteStack] = useState<AppRoute[]>([{ name: 'home' }]);
  const [wrongCount, setWrongCount] = useState(0);
  const [slashedCount, setSlashedCount] = useState(0);

  const current = routeStack[routeStack.length - 1];

  const refreshCounts = useCallback(async () => {
    const [w, s] = await Promise.all([db.wrongBook.count(), db.slashed.count()]);
    setWrongCount(w);
    setSlashedCount(s);
  }, []);

  useEffect(() => {
    refreshCounts();
    getSettings().then((s) => {
      document.documentElement.classList.toggle('dark', Boolean(s.darkMode));
    });
  }, [refreshCounts]);

  const navigate = useCallback((next: AppRoute) => {
    const isTab = ['home', 'wrong', 'slashed', 'stats', 'settings'].includes(next.name);
    if (isTab) {
      setRouteStack([next]);
    } else {
      setRouteStack((prev) => [...prev, next]);
    }
  }, []);

  const goBack = useCallback(() => {
    setRouteStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : [{ name: 'home' }]));
    refreshCounts();
  }, [refreshCounts]);

  const showBottomNav = ['home', 'wrong', 'slashed', 'stats', 'settings'].includes(current.name);

  if (current.name === 'practice') {
    return (
      <>
        <PracticePage
          bankId={current.bankId}
          mode={current.mode}
          studyMode={current.studyMode}
          initialParentId={current.initialParentId}
          initialSubIndex={current.initialSubIndex}
          wrongOnly={current.wrongOnly}
          filterQuestionIds={current.filterQuestionIds}
          onBack={goBack}
          onRefreshCounts={refreshCounts}
        />
        <LongPressTooltip />
      </>
    );
  }

  if (current.name === 'bank_overview') {
    return (
      <>
        <BankOverviewPage
          bankId={current.bankId}
          onNavigate={navigate}
          onBack={goBack}
          onRefreshCounts={refreshCounts}
        />
        <LongPressTooltip />
      </>
    );
  }

  if (current.name === 'import') {
    return (
      <>
        <div className="soft-scroll h-full overflow-y-auto bg-paper-100">
          <ImportPage bankId={current.bankId} onNavigate={navigate} />
        </div>
        <LongPressTooltip />
      </>
    );
  }

  return (
    <div className="flex h-full flex-col bg-paper-100">
      <main className="soft-scroll min-h-0 flex-1 overflow-y-auto">
        {current.name === 'home' && (
          <HomePage onNavigate={navigate} onRefreshCounts={refreshCounts} />
        )}
        {current.name === 'wrong' && (
          <WrongBookPage onNavigate={navigate} onRefreshCounts={refreshCounts} />
        )}
        {current.name === 'slashed' && (
          <SlashedPage onNavigate={navigate} onRefreshCounts={refreshCounts} />
        )}
        {current.name === 'stats' && <StatsPage />}
        {current.name === 'settings' && <SettingsPage />}
      </main>

      {showBottomNav && (
        <BottomNav
          current={current.name}
          wrongCount={wrongCount}
          slashedCount={slashedCount}
          onNavigate={navigate}
        />
      )}
      <LongPressTooltip />
    </div>
  );
}
