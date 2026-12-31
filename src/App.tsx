import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ClubHeritage } from './components/ClubHeritage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { LiveMatchCenter } from './components/LiveMatchCenter';
import { LiveTicker } from './components/LiveTicker';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PlayerDrawer } from './components/PlayerDrawer';
import { ScheduleSection } from './components/ScheduleSection';
import { SquadSection } from './components/SquadSection';
import { TeamHero } from './components/TeamHero';
import { TeamManagerDrawer, type ManagerTab } from './components/TeamManagerDrawer';
import { TeamsSection } from './components/TeamsSection';
import {
  DEFAULT_LIVE_SCORE,
  DEFAULT_MATCHES,
  DEFAULT_PLAYERS,
  DEFAULT_TEAM_PROFILE,
  DEFAULT_TEAMS,
} from './data/seedData';
import {
  subscribeLiveScore,
  subscribeMatches,
  subscribePlayers,
  subscribeTeamProfile,
  subscribeTeams,
} from './lib/cricketService';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, testConnection } from './lib/firebase';
import { subscribeAllAppUsers, subscribeOwnAppUser } from './lib/userAccessService';
import type { AppUser, LiveScore, MatchFixture, Player, Team, TeamProfile } from './types/cricket';

function CricketApp() {
  const [user, setUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [appUsers, setAppUsers] = useState<AppUser[]>([]);
  const [profile, setProfile] = useState<TeamProfile>(DEFAULT_TEAM_PROFILE);
  const [teams, setTeams] = useState<Team[]>(DEFAULT_TEAMS);
  const [players, setPlayers] = useState<Player[]>(DEFAULT_PLAYERS);
  const [matches, setMatches] = useState<MatchFixture[]>(DEFAULT_MATCHES);
  const [liveScore, setLiveScore] = useState<LiveScore>(DEFAULT_LIVE_SCORE);
  const [isLiveSynced, setIsLiveSynced] = useState(false);

  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);
  const [managerTab, setManagerTab] = useState<ManagerTab>('teams');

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

    const unsubTeams = subscribeTeams((list) => {
      if (list.length > 0) {
        setTeams(list);
        setIsLiveSynced(true);
      }
    });

    const unsubPlayers = subscribePlayers((list) => {
      setPlayers(list);
    });

    const unsubMatches = subscribeMatches((list) => {
      setMatches(list);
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
      unsubTeams();
      unsubPlayers();
      unsubMatches();
      unsubLive();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setAppUser(null);
      setAppUsers([]);
      return;
    }

    const isAdmin =
      user.email === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified === true;

    if (isAdmin) {
      setAppUser(null);
      const unsubAll = subscribeAllAppUsers(setAppUsers);
      return () => unsubAll();
    }

    setAppUsers([]);
    const unsubOwn = subscribeOwnAppUser(user.uid, setAppUser);
    return () => unsubOwn();
  }, [user]);

  const openManager = (tab: ManagerTab = 'teams') => {
    setManagerTab(tab);
    setManagerOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8F6] text-[#141E1A]">
      <Header onOpenManager={() => openManager('teams')} />
      <LiveTicker live={liveScore} matches={matches} teams={teams} />

      <main className="flex-1">
        <TeamHero
          profile={profile}
          live={liveScore}
          teams={teams}
          players={players}
          matches={matches}
          isLiveSynced={isLiveSynced}
        />
        <TeamsSection
          teams={teams}
          players={players}
          onSelectPlayer={setSelectedPlayer}
          onOpenTeamManager={() => openManager('teams')}
        />
        <SquadSection
          players={players}
          teams={teams}
          onSelectPlayer={setSelectedPlayer}
          onOpenRegister={() => openManager('register')}
        />
        <ScheduleSection
          matches={matches}
          onOpenScheduleManager={() => openManager('schedule')}
        />
        <LiveMatchCenter
          live={liveScore}
          isLiveSynced={isLiveSynced}
          onOpenSchedule={() => openManager('schedule')}
        />
        <ClubHeritage profile={profile} />
      </main>

      <Footer
        clubName={profile.name}
        homeGround={profile.homeGround}
        city={profile.city}
      />

      <PlayerDrawer player={selectedPlayer} onClose={() => setSelectedPlayer(null)} />

      <TeamManagerDrawer
        open={managerOpen}
        initialTab={managerTab}
        onClose={() => setManagerOpen(false)}
        user={user}
        appUser={appUser}
        appUsers={appUsers}
        teams={teams}
        live={liveScore}
        players={players}
        matches={matches}
        isLiveSynced={isLiveSynced}
      />

      <OfflineIndicator />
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
