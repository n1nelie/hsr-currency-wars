import { useMemo, useState } from 'react';
import { SEASONS, SEASONS_BY_ID } from './data/seasons';
import { useAuth } from './hooks/useAuth';
import { useTrackerState } from './hooks/useTrackerState';
import type { ActiveTab, BondInfo, CategoryFilter, StatusFilter } from './types/tracker';
import { getBondCompletion, getSeasonStats, matchesBondSearch } from './utils/bondMetrics';
import { AccountDialog } from './components/AccountDialog';
import { AuthScreen } from './components/AuthScreen';
import { BackupDialog } from './components/BackupDialog';
import { BondCard } from './components/BondCard';
import { FilterBar } from './components/FilterBar';
import { Header } from './components/Header';
import { RecoveryCodeDialog } from './components/RecoveryCodeDialog';
import { RunPlanner } from './components/RunPlanner';

export function App() {
  const {
    mode,
    needsSetup,
    user,
    pendingRecoveryCode,
    setupOwner,
    login,
    register,
    resetPassword,
    dismissRecoveryCode,
    logout,
  } = useAuth();

  const {
    syncStatus,
    activeSeasonId,
    locale,
    completedMap,
    plannedBondIds,
    plannedSquadIds,
    plannedEmblems,
    setLocale,
    setActiveSeasonId,
    toggleBondTask,
    setTasksBatch,
    togglePlannedBond,
    setPlannedBonds,
    toggleSquadCharacter,
    setPlannedSquad,
    setEmblemCount,
    clearPlanner,
    resetActiveSeasonProgress,
    exportBackupJson,
    importBackupJson,
  } = useTrackerState(mode, user);

  const season = SEASONS_BY_ID[activeSeasonId] ?? SEASONS[0];

  const [activeTab, setActiveTab] = useState<ActiveTab>('tracker');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [hideCompleted, setHideCompleted] = useState(false);
  const [highlightedBondId, setHighlightedBondId] = useState<number | null>(null);
  const [backupOpen, setBackupOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const bondsById = useMemo<Record<number, BondInfo>>(
    () => Object.fromEntries(season.bonds.map((b) => [b.id, b])),
    [season],
  );

  const stats = useMemo(() => getSeasonStats(season, completedMap), [season, completedMap]);

  const plannedSet = useMemo(() => new Set(plannedBondIds), [plannedBondIds]);

  const filteredBonds = useMemo(() => {
    return season.bonds.filter((bond) => {
      if (categoryFilter !== 'all' && bond.category !== categoryFilter) {
        return false;
      }

      const comp = getBondCompletion(bond, completedMap);
      if (hideCompleted && comp.status === 'completed') {
        return false;
      }

      if (statusFilter === 'incomplete' && comp.status === 'completed') {
        return false;
      }
      if (statusFilter === 'missing_rank' && comp.isRankCompleted) {
        return false;
      }
      if (statusFilter === 'completed' && comp.status !== 'completed') {
        return false;
      }

      return matchesBondSearch(bond, season, searchQuery);
    });
  }, [season, completedMap, categoryFilter, statusFilter, hideCompleted, searchQuery]);

  const visibleSchools = useMemo(
    () => filteredBonds.filter((b) => b.category === 'school'),
    [filteredBonds],
  );
  const visibleFactions = useMemo(
    () => filteredBonds.filter((b) => b.category === 'faction'),
    [filteredBonds],
  );

  if (mode === 'checking') {
    return (
      <div className="auth-shell">
        <div className="auth-loading">Загрузка трекера...</div>
      </div>
    );
  }

  if (mode === 'server' && !user) {
    return (
      <AuthScreen
        needsSetup={needsSetup}
        onSetupOwner={setupOwner}
        onLogin={login}
        onRegister={register}
        onResetPassword={resetPassword}
      />
    );
  }

  // Переход к другой связи по клику на её тег в карточке персонажа
  const handleJumpToBond = (bondId: number) => {
    setActiveTab('tracker');
    setSearchQuery('');
    setCategoryFilter('all');
    setStatusFilter('all');
    setHideCompleted(false);
    setHighlightedBondId(bondId);

    requestAnimationFrame(() => {
      const target = document.getElementById(`bond-${bondId}`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });

    window.setTimeout(() => {
      setHighlightedBondId((curr) => (curr === bondId ? null : curr));
    }, 2000);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setStatusFilter('all');
    setHideCompleted(false);
  };

  return (
    <div className="app-shell">
      <Header
        season={season}
        seasons={SEASONS}
        locale={locale}
        stats={stats}
        activeTab={activeTab}
        plannedCount={plannedBondIds.length}
        user={user}
        syncStatus={syncStatus}
        onSeasonChange={setActiveSeasonId}
        onLocaleChange={setLocale}
        onTabChange={setActiveTab}
        onOpenBackup={() => setBackupOpen(true)}
        onOpenAccount={() => setAccountOpen(true)}
      />

      {activeTab === 'tracker' ? (
        <main>
          <FilterBar
            searchQuery={searchQuery}
            categoryFilter={categoryFilter}
            statusFilter={statusFilter}
            hideCompleted={hideCompleted}
            shownCount={filteredBonds.length}
            totalCount={season.bonds.length}
            onSearchChange={setSearchQuery}
            onCategoryChange={setCategoryFilter}
            onStatusChange={setStatusFilter}
            onHideCompletedChange={setHideCompleted}
          />

          {filteredBonds.length === 0 ? (
            <div className="empty-state" style={{ marginBlockStart: '1rem' }}>
              <div>По текущим фильтрам связи не найдены.</div>
              <button type="button" className="icon-btn primary" onClick={resetFilters}>
                Сбросить фильтры
              </button>
            </div>
          ) : (
            <>
              {visibleSchools.length > 0 && (
                <section aria-labelledby="heading-schools" style={{ marginBlockStart: '1rem' }}>
                  <div className="bond-section-header">
                    <h2 id="heading-schools" className="bond-section-title">
                      Направления ({visibleSchools.length})
                    </h2>
                  </div>
                  <div className="bond-grid">
                    {visibleSchools.map((bond) => (
                      <BondCard
                        key={bond.id}
                        bond={bond}
                        locale={locale}
                        characters={season.characters}
                        bondsById={bondsById}
                        completedMap={completedMap}
                        isPlanned={plannedSet.has(bond.id)}
                        isHighlighted={highlightedBondId === bond.id}
                        onToggleTask={toggleBondTask}
                        onToggleAllBondTasks={setTasksBatch}
                        onTogglePlanned={togglePlannedBond}
                        onJumpToBond={handleJumpToBond}
                      />
                    ))}
                  </div>
                </section>
              )}

              {visibleFactions.length > 0 && (
                <section aria-labelledby="heading-factions" style={{ marginBlockStart: '1.25rem' }}>
                  <div className="bond-section-header">
                    <h2 id="heading-factions" className="bond-section-title">
                      Фракции ({visibleFactions.length})
                    </h2>
                  </div>
                  <div className="bond-grid">
                    {visibleFactions.map((bond) => (
                      <BondCard
                        key={bond.id}
                        bond={bond}
                        locale={locale}
                        characters={season.characters}
                        bondsById={bondsById}
                        completedMap={completedMap}
                        isPlanned={plannedSet.has(bond.id)}
                        isHighlighted={highlightedBondId === bond.id}
                        onToggleTask={toggleBondTask}
                        onToggleAllBondTasks={setTasksBatch}
                        onTogglePlanned={togglePlannedBond}
                        onJumpToBond={handleJumpToBond}
                      />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      ) : (
        <main>
          <RunPlanner
            season={season}
            locale={locale}
            bondsById={bondsById}
            completedMap={completedMap}
            selectedBondIds={plannedBondIds}
            squadAvatarIds={plannedSquadIds}
            extraEmblems={plannedEmblems}
            onToggleBond={togglePlannedBond}
            onSelectBonds={setPlannedBonds}
            onToggleSquadChar={toggleSquadCharacter}
            onSetSquad={setPlannedSquad}
            onAdjustEmblem={setEmblemCount}
            onClearPlanner={clearPlanner}
            onJumpToBond={handleJumpToBond}
          />
        </main>
      )}

      <BackupDialog
        open={backupOpen}
        seasonName={season.name[locale]}
        exportJson={exportBackupJson}
        onImportJson={importBackupJson}
        onResetSeason={resetActiveSeasonProgress}
        onClose={() => setBackupOpen(false)}
      />

      {user && (
        <>
          <AccountDialog
            open={accountOpen}
            user={user}
            onLogout={logout}
            onClose={() => setAccountOpen(false)}
          />
          <RecoveryCodeDialog
            recovery={pendingRecoveryCode}
            onClose={dismissRecoveryCode}
          />
        </>
      )}
    </div>
  );
}
export default App;
