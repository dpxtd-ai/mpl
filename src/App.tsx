import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ClubHeritage } from './components/ClubHeritage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { LiveMatchCenter } from './components/LiveMatchCenter';
import { LiveTicker } from './components/LiveTicker';
import { PlayerDrawer } from './components/PlayerDrawer';
import { ScheduleSection } from './components/ScheduleSection';
import { SquadSection } from './components/SquadSection';
import { TeamHero } from './components/TeamHero';
import { TeamManagerDrawer, type ManagerTab } from './components/TeamManagerDrawer';
import {
  DEFAULT_LIVE_SCORE,
  DEFAULT_MATCHES,
  DEFAULT_PLAYERS,
  DEFAULT_TEAM_PROFILE,
} from './data/seedData';
import {
  subscribeLiveScore,
  subscribeMatches,
  subscribePlayers,
  subscribeTeamProfile,
} from './lib/cricketService';
import { auth, testConnection } from './lib/firebase';
import type { LiveScore, MatchFixture, Player, TeamProfile } from './types/cricket';

function CricketApp() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<TeamProfile>(DEFAULT_TEAM_PROFILE);
  const [players, setPlayers] = useState<Player[]>(DEFAULT_PLAYERS);
  const [matches, setMatches] = useState<MatchFixture[]>(DEFAULT_MATCHES);
  const [liveScore, setLiveScore] = useState<LiveScore>(DEFAULT_LIVE_SCORE);
  const [isLiveSynced, setIsLiveSynced] = useState(false);

  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);
  const [managerTab, setManagerTab] = useState<ManagerTab>('scorer');

  useEffect(() => {
    void testConnection();

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });

    const unsubProfile = subscribeTeamProfile((data) => {
      if (data) {
        setProfile(data);
        setIsLiveSynced(true);
      }
    });

    const unsubPlayers = subscribePlayers((list) => {
      if (list.length > 0) {
        setPlayers(list);
        setIsLiveSynced(true);
      }
    });

    const unsubMatches = subscribeMatches((list) => {
      if (list.length > 0) {
        setMatches(list);
        setIsLiveSynced(true);
      }
    });

    const unsubLive = subscribeLiveScore((score) => {
      if (score) {
        setLiveScore(score);
        setIsLiveSynced(true);
      }
    });

    return () => {
      unsubAuth();
      unsubProfile();
      unsubPlayers();
      unsubMatches();
      unsubLive();
    };
  }, []);

  const openManager = (tab: ManagerTab = 'scorer') => {
    setManagerTab(tab);
    setManagerOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8F6] text-[#141E1A]">
      <Header onOpenManager={() => openManager('scorer')} />
      <LiveTicker live={liveScore} matches={matches} />

      <main className="flex-1">
        <TeamHero profile={profile} live={liveScore} isLiveSynced={isLiveSynced} />
        <LiveMatchCenter live={liveScore} isLiveSynced={isLiveSynced} />
        <SquadSection players={players} onSelectPlayer={setSelectedPlayer} />
        <ScheduleSection matches={matches} />
        <ClubHeritage profile={profile} />
      </main>

      <Footer
        clubName={profile.name}
        homeGround={profile.homeGround}
        city={profile.city}
        onOpenDeployGuide={() => openManager('deploy')}
      />

      <PlayerDrawer player={selectedPlayer} onClose={() => setSelectedPlayer(null)} />

      <TeamManagerDrawer
        open={managerOpen}
        initialTab={managerTab}
        onClose={() => setManagerOpen(false)}
        user={user}
        live={liveScore}
        players={players}
        matches={matches}
        isLiveSynced={isLiveSynced}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CricketApp />
    </ErrorBoundary>
  );
}
