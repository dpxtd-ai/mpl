import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AboutDeveloperModal } from './components/AboutDeveloperModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Header, type AppView } from './components/Header';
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
  subscribeAuctionArchives,
  subscribeHomeSlides,
  subscribeLiveScore,
  subscribeMatchDeliveries,
  subscribeMatches,
  subscribePlayers,
  subscribeTeamProfile,
  subscribeTeams,
} from './lib/cricketService';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, testConnection } from './lib/firebase';
import { subscribeAllAppUsers, subscribeOwnAppUser } from './lib/userAccessService';
import type {
  AppUser,
  AuctionArchive,
  HomeSlide,
  LiveScore,
  MatchDelivery,
  MatchFixture,
  Player,
  Team,
  TeamProfile,
} from './types/cricket';

const VALID_VIEWS: AppView[] = ['home', 'teams', 'players', 'schedule', 'live'];

function viewFromHash(): AppView {
  const raw = window.location.hash.replace(/^#/, '').toLowerCase();
  if (raw === 'squad') return 'players';
  if (VALID_VIEWS.includes(raw as AppView)) return raw as AppView;
  return 'home';
}

function CricketApp() {
  const [user, setUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [appUsers, setAppUsers] = useState<AppUser[]>([]);
  const [profile, setProfile] = useState<TeamProfile>(DEFAULT_TEAM_PROFILE);
  const [homeSlides, setHomeSlides] = useState<HomeSlide[]>([]);
  const [auctionArchives, setAuctionArchives] = useState<AuctionArchive[]>([]);
  const [teams, setTeams] = useState<Team[]>(DEFAULT_TEAMS);
  const [players, setPlayers] = useState<Player[]>(DEFAULT_PLAYERS);
  const [matches, setMatches] = useState<MatchFixture[]>(DEFAULT_MATCHES);
  const [liveScore, setLiveScore] = useState<LiveScore>(DEFAULT_LIVE_SCORE);
  const [liveDeliveries, setLiveDeliveries] = useState<MatchDelivery[]>([]);
  const [isLiveSynced, setIsLiveSynced] = useState(false);

  const [activeView, setActiveView] = useState<AppView>(() => viewFromHash());
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);
  const [managerTab, setManagerTab] = useState<ManagerTab>('teams');
  const [aboutOpen, setAboutOpen] = useState(false);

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

    const unsubSlides = subscribeHomeSlides((list) => {
      setHomeSlides(list);
    });

    const onHashChange = () => {
      setActiveView(viewFromHash());
    };
    window.addEventListener('hashchange', onHashChange);

    return () => {
      unsubAuth();
      unsubProfile();
      unsubTeams();
      unsubPlayers();
      unsubMatches();
      unsubLive();
      unsubSlides();
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setAppUser(null);
      setAppUsers([]);
      setAuctionArchives([]);
      return;
    }

    const isAdmin =
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
      user.emailVerified === true;

    if (isAdmin) {
      setAppUser(null);
      const unsubAll = subscribeAllAppUsers(setAppUsers);
      const unsubArchives = subscribeAuctionArchives(setAuctionArchives);
      return () => {
        unsubAll();
        unsubArchives();
      };
    }

    setAppUsers([]);
    setAuctionArchives([]);
    if (!user.email || !user.emailVerified) {
      setAppUser(null);
      return;
    }

    const unsubOwn = subscribeOwnAppUser(user.email, setAppUser);
    return () => unsubOwn();
  }, [user]);

  useEffect(() => {
    const matchId = liveScore.activeMatchId || '';
    if (!matchId) {
      setLiveDeliveries([]);
      return;
    }
    const unsub = subscribeMatchDeliveries(matchId, setLiveDeliveries);
    return () => unsub();
  }, [liveScore.activeMatchId]);

  const activeSelectedPlayer = selectedPlayer
    ? players.find((p) => p.id === selectedPlayer.id) ?? selectedPlayer
    : null;

  const navigate = (view: AppView) => {
    setActiveView(view);
    window.location.hash = view === 'home' ? '' : view;
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const openManager = (tab: ManagerTab = 'teams') => {
    setManagerTab(tab);
    setManagerOpen(true);
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setManagerOpen(false);
  };

  const isAdmin =
    Boolean(user) &&
    user?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
    user?.emailVerified === true;
  const isActiveStaff = Boolean(user) && !isAdmin && Boolean(appUser?.active);
  const canTeams = isAdmin || (isActiveStaff && Boolean(appUser?.canTeams));
  const canRegister = isAdmin || (isActiveStaff && Boolean(appUser?.canRegister));
  const canSchedule = isAdmin || (isActiveStaff && Boolean(appUser?.canSchedule));

  return (
    <div className="min-h-dvh flex flex-col bg-[#F6F8F6] text-[#141E1A] w-full">
      <Header
        activeView={activeView}
        onNavigate={navigate}
        onOpenManager={() => openManager('teams')}
        isSignedIn={Boolean(user)}
        onSignOut={() => void handleSignOut()}
      />
      <LiveTicker live={liveScore} matches={matches} teams={teams} />

      <main className="flex-1 w-full">
        {activeView === 'home' && <TeamHero profile={profile} slides={homeSlides} />}
        {activeView === 'teams' && (
          <TeamsSection
            teams={teams}
            players={players}
            onSelectPlayer={setSelectedPlayer}
            onOpenTeamManager={() => openManager('teams')}
            canManage={canTeams}
          />
        )}
        {activeView === 'players' && (
          <SquadSection
            players={players}
            teams={teams}
            onSelectPlayer={setSelectedPlayer}
            onOpenRegister={() => openManager('register')}
            canRegister={canRegister}
          />
        )}
        {activeView === 'schedule' && (
          <ScheduleSection
            matches={matches}
            players={players}
            onOpenScheduleManager={() => openManager('schedule')}
            canSchedule={canSchedule}
          />
        )}
        {activeView === 'live' && (
          <LiveMatchCenter
            live={liveScore}
            players={players}
            deliveries={liveDeliveries}
            matches={matches}
            isLiveSynced={isLiveSynced}
            onOpenSchedule={() => openManager('schedule')}
            canSchedule={canSchedule}
          />
        )}
      </main>

      <Footer clubName={profile.name} onOpenAbout={() => setAboutOpen(true)} />

      <AboutDeveloperModal open={aboutOpen} onClose={() => setAboutOpen(false)} />

      <PlayerDrawer player={activeSelectedPlayer} onClose={() => setSelectedPlayer(null)} />

      <TeamManagerDrawer
        open={managerOpen}
        initialTab={managerTab}
        onClose={() => setManagerOpen(false)}
        user={user}
        appUser={appUser}
        appUsers={appUsers}
        profile={profile}
        homeSlides={homeSlides}
        auctionArchives={auctionArchives}
        teams={teams}
        live={liveScore}
        deliveries={liveDeliveries}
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
