import { useState, useMemo, useCallback, useRef } from 'react';
import { format, isToday } from 'date-fns';
import { RefreshCw, ArrowLeft, Home as HomeIcon, Activity, DollarSign, Users2, Users, Dumbbell, LogOut, BarChart3, Menu, Contact, Mountain, CalendarCheck, BookOpen, Plane, TrendingUp, Trophy, ClipboardList, Megaphone, Settings as SettingsIcon } from 'lucide-react';
import Sidebar             from './Sidebar.jsx';
import Home                from './Home.jsx';
import AiAssistant         from './AiAssistant.jsx';
import Scorecard           from './Scorecard.jsx';
import StatsGrid          from './StatsGrid.jsx';
import ClientMixSnapshot  from './ClientMixSnapshot.jsx';
import AttendanceChart    from './AttendanceChart.jsx';
import NoShowsList        from './NoShowsList.jsx';
import SuspensionsList    from './SuspensionsList.jsx';
import RedsList           from './RedsList.jsx';
import FringeClientsTable from './FringeClientsTable.jsx';
import FinancesTab        from './FinancesTab.jsx';
import OnboardingTab          from './OnboardingTab.jsx';
import PersonalTrainingTab    from './PersonalTrainingTab.jsx';
import MilestonesTab       from './MilestonesTab.jsx';
import ClientsList         from './ClientsList.jsx';
import ClientDetail        from './ClientDetail.jsx';
import TeamTab             from './TeamTab.jsx';
import RocksTab            from './RocksTab.jsx';
import MarketingTab        from './marketing/MarketingTab.jsx';
import MeetingsTab         from './MeetingsTab.jsx';
import PlaybookTab         from './playbook/PlaybookTab.jsx';
import HRTab               from './hr/HRTab.jsx';
import AdminTab            from './admin/AdminTab.jsx';
import AcquisitionTab      from './acquisition/AcquisitionTab.jsx';
import NotificationBell    from './NotificationBell.jsx';
import SettingsTab         from './settings/SettingsTab.jsx';
import { useTabAccess }    from '../utils/useTabAccess.js';
import { usePlaybook }     from '../utils/usePlaybook.js';
import { PlaybookLinkProvider } from '../utils/playbookLink.jsx';
import { restoreScroll } from '../utils/restoreScroll.js';
import { MEETING_TYPES } from '../utils/meetingAgendas.js';
import { useOnboardingRollover } from '../utils/useOnboardingRollover.js';

// Sidebar order. Tabs sharing a `group` sit together under a collapsible
// heading (see Sidebar.jsx); ungrouped ones are top-level items, and
// `pinBottom` ones sit at the foot of the sidebar.
// Who sees which tab is configurable per role (Settings → Permissions,
// useTabAccess.js): `managerOnly` is just the default; `lockedManagerOnly`
// tabs hold manager-only data so coaches can never be given them;
// `alwaysVisible` tabs aren't configurable at all.
const TABS = [
  { key: 'home',              label: 'Home',              Icon: HomeIcon,      alwaysVisible: true },
  { key: 'clients',           label: 'Clients',           Icon: Contact,       group: 'Coaching' },
  { key: 'onboarding',        label: 'Onboarding',        Icon: Users2,        group: 'Coaching' },
  { key: 'personalTraining',  label: 'Personal Training', Icon: Dumbbell,      group: 'Coaching' },
  { key: 'operations',        label: 'Group Training',    Icon: Activity,      group: 'Coaching' },
  { key: 'milestones',        label: 'Milestones',        Icon: Trophy,        group: 'Coaching' },
  { key: 'finances',          label: 'Finances',          Icon: DollarSign,    group: 'Business', managerOnly: true, lockedManagerOnly: true },
  { key: 'scorecard',         label: 'Scorecard',         Icon: BarChart3,     group: 'Business' },
  { key: 'acquisition',       label: 'Acquisition',       Icon: TrendingUp,    group: 'Business' },
  { key: 'team',              label: 'Team',              Icon: Users,         group: 'Business', managerOnly: true, lockedManagerOnly: true },
  { key: 'rocks',             label: 'Rocks',             Icon: Mountain,      group: 'Business' },
  { key: 'marketing',         label: 'Marketing',         Icon: Megaphone,     group: 'Business' },
  { key: 'meetings',          label: 'Meetings',          Icon: CalendarCheck, group: 'Business' },
  { key: 'hr',                label: 'HR',                Icon: Plane,         group: 'Business' },
  { key: 'admin',             label: 'Admin',             Icon: ClipboardList, group: 'Business' },
  { key: 'playbook',          label: 'Playbook',          Icon: BookOpen  },
  { key: 'settings',          label: 'Settings',          Icon: SettingsIcon,  alwaysVisible: true, pinBottom: true },
];

// Which meeting / which Team page view a fresh visit lands on.
const DEFAULT_MEETING_VIEW = { type: 'team', offset: 0 };
const DEFAULT_TEAM_MODE = 'coach';
// The same wording and check as the Playbook's own unsaved-edit guard.
const UNSAVED_MSG = 'You have unsaved changes on this page. Leave without saving?';

// Short-program products: removed from pipeline on no-rollover
const SHORT_PRODUCTS = new Set(['3-Session', '14-Day']);

export default function Dashboard({ data, loading, errors, lastRefresh, onRefresh, refreshOnboarding, contactLog, user, staff, isManager, isAdmin, reloadStaff, appSettings, onSignOut }) {
  const [selectedTab, setTab] = useState('home');
  const tabAccess = useTabAccess(!!user);
  const visibleTabs = useMemo(
    () => TABS.filter((t) => t.alwaysVisible || tabAccess.isAllowed(staff?.role, t)),
    [tabAccess.isAllowed, staff?.role],
  );
  // A hidden tab (permissions changed, or a notification deep link) falls back to Home.
  const tab = visibleTabs.some((t) => t.key === selectedTab) ? selectedTab : 'home';
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedClientMindbodyId, setSelectedClientMindbodyId] = useState(null);
  const anyLoading    = Object.values(loading).some(Boolean);

  // Cross-page links — see "Back to where you were" below.
  const [trail, setTrail] = useState([]);
  const hereRef = useRef(null);
  const applyRef = useRef(null);
  const cancelScrollRef = useRef(null);
  const goTo = useCallback((patch) => {
    const from = hereRef.current;
    const to = { ...from, ...patch };
    if (JSON.stringify(from) === JSON.stringify(to)) return;
    const scrollY = window.scrollY;
    cancelScrollRef.current?.();
    setTrail((t) => [...t, { ...from, scrollY }]);
    applyRef.current(to);
    window.scrollTo({ top: 0 });
  }, []);

  // Deep-link into a client's profile from anywhere in the app (Red's List,
  // Fringe Clients, PT Red's List) — the app has no router, so this is just
  // lifted tab-state, same pattern as every other tab switch here.
  const onViewClient = (mindbodyId) => goTo({ tab: 'clients', clientId: mindbodyId });

  const { decisions, getDecision, setDecision } = useOnboardingRollover();

  // Playbook: owned here so any task's "How to" link can open a page.
  const playbook = usePlaybook();
  const [playbookPageId, setPlaybookPageId] = useState(null);
  const openPlaybookPage = useCallback((id) => goTo({ tab: 'playbook', pageId: id }), [goTo]);
  const playbookDirtyRef = useRef(false);

  // Which rock's full page is open (lifted so Meetings' Rock Review can link to one).
  const [openRockId, setOpenRockId] = useState(null);
  const openRock = useCallback((id) => goTo({ tab: 'rocks', rockId: id || null }), [goTo]);

  // Which campaign's page is open on the Marketing calendar (lifted for notifications and Back).
  const [openCampaignId, setOpenCampaignId] = useState(null);
  const openCampaign = useCallback((id) => goTo({ tab: 'marketing', campaignId: id || null }), [goTo]);

  // Team tab: null = gallery, 'team' = whole-team page, or a staff id (their profile).
  const [openTeamId, setOpenTeamId] = useState(null);
  const [teamMode, setTeamMode] = useState(DEFAULT_TEAM_MODE);

  // Meetings: which meeting and week/month is showing.
  const [meetingView, setMeetingView] = useState(DEFAULT_MEETING_VIEW);

  // ── Back to where you were ──
  // Following a link to another page (a rock from a meeting, a client from a
  // list, a "How to" guide…) goes through goTo(), which remembers where you
  // were; the header's Back button returns there. Picking something from the
  // sidebar is a fresh start and clears it.
  const here = { tab, clientId: selectedClientMindbodyId, pageId: playbookPageId, rockId: openRockId, campaignId: openCampaignId, teamId: openTeamId, teamMode, meetingView };
  hereRef.current = here;
  applyRef.current = (loc) => {
    setSelectedClientMindbodyId(loc.clientId);
    setPlaybookPageId(loc.pageId);
    setOpenRockId(loc.rockId);
    setOpenCampaignId(loc.campaignId ?? null);
    setOpenTeamId(loc.teamId);
    setTeamMode(loc.teamMode);
    setMeetingView(loc.meetingView);
    setTab(loc.tab);
  };

  const backLabel = (loc) => {
    if (loc.tab === 'meetings') return MEETING_TYPES[loc.meetingView.type]?.label || 'Meetings';
    if (loc.tab === 'clients' && loc.clientId) return 'client profile';
    if (loc.tab === 'rocks' && loc.rockId) return 'rock';
    if (loc.tab === 'marketing' && loc.campaignId) return 'campaign';
    if (loc.tab === 'team' && loc.teamId) return loc.teamId === 'team' ? 'Whole team' : 'team profile';
    if (loc.tab === 'playbook' && loc.pageId) return playbook.pages.find((p) => p.id === loc.pageId)?.title || 'Playbook';
    return TABS.find((t) => t.key === loc.tab)?.label || 'previous page';
  };
  const backTo = trail[trail.length - 1] || null;
  const goBack = () => {
    if (tab === 'playbook' && playbookDirtyRef.current && !window.confirm(UNSAVED_MSG)) return;
    setTrail((t) => t.slice(0, -1));
    applyRef.current(backTo);
    cancelScrollRef.current?.();
    cancelScrollRef.current = restoreScroll(backTo.scrollY);
  };

  // All onboarding clients (from each week column)
  const allOnboardingClients = useMemo(() => [
    ...(data.onboarding?.week1 || []),
    ...(data.onboarding?.week2 || []),
    ...(data.onboarding?.week3 || []),
    ...(data.onboarding?.week4 || []),
  ], [data.onboarding]);

  // IDs of currently active onboarding clients — excludes any short-product
  // clients who have explicitly said no-rollover (they're done with onboarding)
  const onboardingIds = useMemo(() => new Set(
    allOnboardingClients
      .filter((c) => {
        if (!SHORT_PRODUCTS.has(c.shortProduct)) return true;
        return decisions[c.id]?.decision !== 'no-rollover';
      })
      .map((c) => c.id)
  ), [allOnboardingClients, decisions]);

  const atRiskCount = useMemo(() => {
    const reds = data.onboarding?.pipelineReds || [];
    return reds.filter((c) => {
      if (!SHORT_PRODUCTS.has(c.shortProduct)) return true;
      return decisions[c.id]?.decision !== 'no-rollover';
    }).length;
  }, [data.onboarding, decisions]);

  // Mindbody IDs of clients currently on a genuine front-end offer/intro
  // pass — same active-pipeline + decision filtering as onboardingIds above,
  // but excluding straight-in members (they joined straight onto a full
  // membership, so they're correctly 'Active' already, not a trial/offer
  // client). Feeds the Clients tab's third "Trial" status — see
  // clientStatus.js's simplifiedStatus().
  const tradeOnboardingIds = useMemo(() => new Set(
    allOnboardingClients
      .filter((c) => !c.isStraightIn)
      .filter((c) => decisions[c.id]?.decision !== 'removed')
      .filter((c) => {
        if (!SHORT_PRODUCTS.has(c.shortProduct)) return true;
        return decisions[c.id]?.decision !== 'no-rollover';
      })
      .map((c) => c.id)
  ), [allOnboardingClients, decisions]);

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      {/* ── Header ── */}
      <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/90 backdrop-blur px-6 py-4">
        <div className="mx-auto max-w-7xl flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="-ml-1 rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900 md:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <img src={appSettings.logo} alt={appSettings.settings.business_name} className="h-8 w-auto max-w-[140px] object-contain" />
            <div className="hidden sm:block border-l border-gray-200 pl-3">
              <h1 className="text-lg font-semibold tracking-tight text-gray-900">{appSettings.settings.system_name}</h1>
              <p className="text-xs text-gray-500 mt-0.5">{appSettings.settings.business_name}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            {backTo && (
              <button
                onClick={goBack}
                title={`Back to ${backLabel(backTo)}`}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500 transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">Back</span>
                <span className="hidden sm:inline max-w-[14rem] truncate">Back to {backLabel(backTo)}</span>
              </button>
            )}
            {lastRefresh && (
              <span className="hidden sm:block text-xs text-gray-500">
                Data from {isToday(lastRefresh) ? format(lastRefresh, 'h:mm a') : format(lastRefresh, 'EEE d MMM, h:mm a')}
              </span>
            )}
            {user && (
              <NotificationBell
                staff={staff} isManager={isManager}
                onNavigate={(key, linkId) => {
                  if (key === 'rocks' && linkId) openRock(linkId);
                  else if (key === 'marketing' && linkId) openCampaign(linkId);
                  else goTo({ tab: key });
                }}
              />
            )}
            <button
              onClick={onRefresh}
              disabled={anyLoading}
              className="flex items-center gap-1.5 rounded-lg bg-gray-200 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-300 hover:text-gray-900 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${anyLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {user && (
              <button
                onClick={onSignOut}
                title={user.email}
                className="flex items-center gap-1.5 rounded-lg bg-gray-200 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-300 hover:text-gray-900 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="flex items-start">
        <Sidebar
          tabs={visibleTabs}
          activeTab={tab}
          onSelect={(key) => {
            if (key === 'rocks') setOpenRockId(null);
            if (key === 'marketing') setOpenCampaignId(null);
            if (key === 'team') { setOpenTeamId(null); setTeamMode(DEFAULT_TEAM_MODE); }
            if (key === 'meetings') setMeetingView(DEFAULT_MEETING_VIEW);
            setTrail([]);
            cancelScrollRef.current?.();
            setTab(key);
          }}
          atRiskCount={atRiskCount}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
          isManager={isManager}
        />

        {/* ── Tab content ── */}
        <PlaybookLinkProvider pages={playbook.pages} open={openPlaybookPage}>
        <main className="flex-1 min-w-0 mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-8">

        {/* ─ Home ─ */}
        {tab === 'home' && (
          <Home
            user={user} staff={staff} isManager={isManager} onViewClient={onViewClient}
            onboardingData={data.onboarding} pipelineIds={tradeOnboardingIds}
            week4Clients={data.onboarding?.week4} decisions={decisions} setDecision={setDecision}
            onOpenHR={() => goTo({ tab: 'hr' })}
            onOpenAdmin={() => goTo({ tab: 'admin' })}
          />
        )}

        {/* ─ Group Training (key 'operations') ─ */}
        {tab === 'operations' && (
          <>
            <StatsGrid
              attendance={data.attendance}
              clientAnalytics={data.clientAnalytics}
              loading={loading}
            />
            <ClientMixSnapshot
              clientAnalytics={data.clientAnalytics}
              onboarding={data.onboarding}
              decisions={decisions}
              loading={loading}
            />
            <AttendanceChart />
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <NoShowsList
                data={data.clientAnalytics}
                loading={loading.clientAnalytics}
                error={errors.clientAnalytics}
              />
              <SuspensionsList
                data={data.clientAnalytics}
                loading={loading.clientAnalytics}
                error={errors.clientAnalytics}
              />
            </div>
            <RedsList
              data={data.clientAnalytics}
              loading={loading.clientAnalytics}
              error={errors.clientAnalytics}
              contactLog={contactLog}
              onboardingIds={onboardingIds}
              onViewClient={onViewClient}
            />
            <FringeClientsTable
              contactLog={contactLog}
              onboardingIds={onboardingIds}
              onViewClient={onViewClient}
            />
          </>
        )}

        {/* ─ Milestones ─ */}
        {tab === 'milestones' && (
          <MilestonesTab
            pipelineIds={tradeOnboardingIds}
            onViewClient={onViewClient}
            appSettings={appSettings}
            staff={staff}
            isManager={isManager}
          />
        )}

        {/* ─ Acquisition (GHL Leads Pipeline) ─ */}
        {tab === 'acquisition' && <AcquisitionTab staff={staff} isManager={isManager} />}

        {/* ─ Finances ─ */}
        {tab === 'finances' && isManager && (
          <FinancesTab data={data} loading={loading} errors={errors} isManager={isManager} />
        )}

        {/* ─ Onboarding ─ */}
        {tab === 'onboarding' && (
          <OnboardingTab
            data={data.onboarding}
            loading={loading.onboarding}
            error={errors.onboarding}
            contactLog={contactLog}
            decisions={decisions}
            getDecision={getDecision}
            setDecision={setDecision}
            staff={staff}
            isManager={isManager}
            refreshOnboarding={refreshOnboarding}
          />
        )}

        {/* ─ Personal Training ─ */}
        {tab === 'personalTraining' && (
          <PersonalTrainingTab
            data={data.pt}
            loading={loading.pt}
            error={errors.pt}
            contactLog={contactLog}
            onViewClient={onViewClient}
            isManager={isManager}
          />
        )}

        {/* ─ Clients ─ */}
        {tab === 'clients' && (
          selectedClientMindbodyId ? (
            <ClientDetail
              mindbodyId={selectedClientMindbodyId}
              isManager={isManager}
              staff={staff}
              pipelineIds={tradeOnboardingIds}
              onBack={() => setSelectedClientMindbodyId(null)}
            />
          ) : (
            <ClientsList onSelect={setSelectedClientMindbodyId} isManager={isManager} pipelineIds={tradeOnboardingIds} />
          )
        )}

        {/* ─ Team ─ */}
        {tab === 'team' && isManager && (
          <TeamTab
            isManager={isManager}
            staff={staff}
            currentStaffId={staff?.id}
            openId={openTeamId}
            onOpenChange={setOpenTeamId}
            mode={teamMode}
            onModeChange={setTeamMode}
            onOpenWages={() => goTo({ tab: 'team', teamId: 'team', teamMode: 'wages' })}
            ptData={data.pt}
            ptLoading={loading.pt}
            ptError={errors.pt}
            pipelineIds={tradeOnboardingIds}
            onViewClient={onViewClient}
          />
        )}

        {/* ─ Scorecard ─ */}
        {tab === 'scorecard' && <Scorecard staff={staff} isManager={isManager} />}

        {/* ─ Rocks ─ */}
        {tab === 'rocks' && <RocksTab staff={staff} isManager={isManager} openRockId={openRockId} onOpenRockChange={setOpenRockId} />}

        {/* ─ Marketing calendar ─ */}
        {tab === 'marketing' && (
          <MarketingTab
            staff={staff}
            isManager={isManager}
            openCampaignId={openCampaignId}
            onOpenCampaignChange={setOpenCampaignId}
            onOpenRock={openRock}
          />
        )}

        {/* ─ Meetings ─ */}
        {tab === 'meetings' && (
          <MeetingsTab
            staff={staff}
            isManager={isManager}
            view={meetingView}
            onViewChange={setMeetingView}
            onOpenRocks={openRock}
            reds={{
              data: data.clientAnalytics,
              loading: loading.clientAnalytics,
              error: errors.clientAnalytics,
              contactLog,
              onboardingIds,
              onViewClient,
            }}
          />
        )}

        {/* ─ HR (Leave Planner) ─ */}
        {tab === 'hr' && <HRTab staff={staff} isManager={isManager} />}

        {/* ─ Admin (debit adjustments log) ─ */}
        {tab === 'admin' && <AdminTab staff={staff} isManager={isManager} />}

        {/* ─ Settings ─ */}
        {tab === 'settings' && (
          <SettingsTab
            staff={staff} isManager={isManager} isAdmin={isAdmin} reloadStaff={reloadStaff}
            tabs={TABS} tabAccess={tabAccess} appSettings={appSettings}
          />
        )}

        {/* ─ Playbook ─ */}
        {tab === 'playbook' && (
          <PlaybookTab playbook={playbook} isManager={isManager} pageId={playbookPageId} onSelectPage={setPlaybookPageId} dirtyRef={playbookDirtyRef} />
        )}
        </main>
        </PlaybookLinkProvider>
      </div>

      {/* ─ Ask AI (managers/admins only for now) ─ */}
      {isManager && <AiAssistant />}
    </div>
  );
}
