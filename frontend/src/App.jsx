import React, { lazy, useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { Preloader } from './components/Preloader';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { AboutWheelSection } from './components/AboutWheelSection';
import { SkylineCountdownSection } from './components/SkylineCountdownSection';
import { ScheduleSection } from './components/ScheduleSection';
import { EventMapSection } from './components/EventMapSection';
import { NewsSection } from './components/NewsSection';
import { ContactSection } from './components/ContactSection';
import { FooterSection } from './components/FooterSection';
import { ClubPage } from './components/ClubPage';
import { AuthPage } from './components/AuthPage';
import { ProtectedView } from './components/ProtectedView';
import { AccountPage } from './components/AccountPage';
import { MobileBottomNav } from './components/MobileBottomNav';
import { RouteChunkBoundary } from './components/RouteChunkBoundary';
import { buildLoginHash, parseHashRoute } from './context/hashRoutes';

const MyPassesPage = lazy(() =>
  import('./components/MyPassesPage').then((m) => ({ default: m.MyPassesPage }))
);
const ScannerAttendancePage = lazy(() =>
  import('./components/ScannerAttendancePage').then((m) => ({ default: m.ScannerAttendancePage }))
);
const TeamsPage = lazy(() =>
  import('./components/TeamsPage').then((m) => ({ default: m.TeamsPage }))
);
const ApplicationsReviewPage = lazy(() =>
  import('./components/ApplicationsReviewPage').then((m) => ({ default: m.ApplicationsReviewPage }))
);
const FormBuilderPage = lazy(() =>
  import('./components/FormBuilderPage').then((m) => ({ default: m.FormBuilderPage }))
);
const FormResponsesPage = lazy(() =>
  import('./components/FormResponsesPage').then((m) => ({ default: m.FormResponsesPage }))
);
const NotificationsPage = lazy(() =>
  import('./components/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const ClubManagementPage = lazy(() =>
  import('./components/ClubManagementPage').then((m) => ({ default: m.ClubManagementPage }))
);
const ClubPlatformPage = lazy(() =>
  import('./components/ClubPlatformPage').then((m) => ({ default: m.ClubPlatformPage }))
);
const EventManagementPage = lazy(() =>
  import('./components/EventManagementPage').then((m) => ({ default: m.EventManagementPage }))
);
const OrganizerManagementPage = lazy(() =>
  import('./components/OrganizerManagementPage').then((m) => ({ default: m.OrganizerManagementPage }))
);

gsap.registerPlugin(ScrollTrigger);

export function App() {
  const [route, setRoute] = useState(() => parseHashRoute(window.location.hash));
  const activeClubSlug = route.view === 'club' ? route.clubSlug : null;
  const isLandingView = route.view === 'landing';
  const [loaded, setLoaded] = useState(false);
  const [headerClipped, setHeaderClipped] = useState(false);
  const [headerHidden, setHeaderHidden] = useState(false);
  const [docInverted, setDocInverted] = useState(false);
  const [sectionInverted, setSectionInverted] = useState(false);
  const [activeSlide, setActiveSlide] = useState(0);

  const lenisRef = useRef(null);
  const headerRef = useRef(null);
  const logoZoomRef = useRef(null);

  const aboutRef = useRef(null);
  const leftWheelRef = useRef(null);
  const rightWheelRef = useRef(null);
  const galleryTrackRef = useRef(null);

  const countdownRef = useRef(null);
  const topCurtainRef = useRef(null);
  const bottomCurtainRef = useRef(null);

  const scheduleRef = useRef(null);
  const mapRef = useRef(null);
  const newsRef = useRef(null);
  const contactRef = useRef(null);
  const footerRef = useRef(null);

  // Sync browser back/forward navigation with hash routes
  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateToHash = useCallback((nextHash) => {
    window.location.hash = nextHash;
    setRoute(parseHashRoute(nextHash));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const openClubPage = useCallback(
    (slug) => {
      navigateToHash(`#club/${slug}`);
    },
    [navigateToHash]
  );

  const backToLanding = useCallback(() => {
    if (window.location.hash) {
      window.history.pushState('', document.title, window.location.pathname + window.location.search);
    }
    setRoute({ view: 'landing', clubSlug: null, redirectTo: null });
    setDocInverted(false);
    setHeaderClipped(false);
    setHeaderHidden(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
    setTimeout(() => ScrollTrigger.refresh(), 60);
  }, []);

  useEffect(() => {
    if (!isLandingView) return;

    const lenis = new Lenis({
      lerp: 0.09,
      smoothWheel: true,
    });
    lenisRef.current = lenis;
    lenis.on('scroll', ScrollTrigger.update);

    const tick = (time) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [isLandingView]);

  useEffect(() => {
    if (!lenisRef.current || !isLandingView) return;
    if (!loaded) {
      lenisRef.current.stop();
    } else {
      lenisRef.current.start();
      ScrollTrigger.refresh();
    }
  }, [loaded, isLandingView]);

  useEffect(() => {
    if (!isLandingView) return;

    const mm = gsap.matchMedia();

    mm.add('(min-width: 1024px)', () => {
      const getLogoMax = () => Math.min(window.innerWidth * 0.72, window.innerHeight * 0.82);
      const getLogoCenterY = () => {
        const rect = logoZoomRef.current?.parentElement?.getBoundingClientRect();
        const parentTop = rect?.top ?? 0;
        return Math.max(0, (window.innerHeight - getLogoMax()) / 2 - parentTop);
      };

      gsap.fromTo(
        logoZoomRef.current,
        {
          width: () => getLogoMax(),
          x: 0,
          y: () => getLogoCenterY(),
        },
        {
          width: 76,
          x: 0,
          y: 0,
          ease: 'none',
          scrollTrigger: {
            trigger: document.documentElement,
            start: 0,
            end: () => Math.max(460, window.innerHeight * 0.9),
            scrub: 0.15,
            invalidateOnRefresh: true,
            onLeave: () => setHeaderClipped(true),
            onEnterBack: () => setHeaderClipped(false),
          },
        }
      );

      gsap.fromTo(
        leftWheelRef.current,
        { xPercent: 0 },
        {
          xPercent: 28,
          ease: 'none',
          scrollTrigger: {
            trigger: aboutRef.current,
            start: 'top bottom',
            end: '40% center',
            scrub: true,
          },
        }
      );
      gsap.fromTo(
        leftWheelRef.current?.querySelector('img, svg'),
        { rotate: 0 },
        {
          rotate: 120,
          ease: 'none',
          scrollTrigger: {
            trigger: aboutRef.current,
            start: 'top bottom',
            end: 'bottom top',
            scrub: true,
          },
        }
      );

      gsap.fromTo(
        rightWheelRef.current,
        { xPercent: 0 },
        {
          xPercent: -28,
          ease: 'none',
          scrollTrigger: {
            trigger: aboutRef.current,
            start: 'top bottom',
            end: '40% center',
            scrub: true,
          },
        }
      );
      gsap.fromTo(
        rightWheelRef.current?.querySelector('img, svg'),
        { rotate: 0 },
        {
          rotate: -120,
          ease: 'none',
          scrollTrigger: {
            trigger: aboutRef.current,
            start: 'top bottom',
            end: 'bottom top',
            scrub: true,
          },
        }
      );

      gsap.to(galleryTrackRef.current, {
        xPercent: -28,
        ease: 'none',
        scrollTrigger: {
          trigger: '.s2-2',
          start: '45% bottom',
          end: 'bottom top',
          scrub: 0.5,
        },
      });
    });

    mm.add('(max-width: 1023.98px)', () => {
      const getMobLogoWidth = () =>
        Math.min(window.innerWidth * 0.94, window.innerHeight * 0.82);
      const getMobCenterX = () => {
        const rect = logoZoomRef.current?.parentElement?.getBoundingClientRect();
        const parentLeft = rect?.left ?? 16;
        return (window.innerWidth - getMobLogoWidth()) / 2 - parentLeft;
      };
      const getMobCenterY = () => {
        const rect = logoZoomRef.current?.parentElement?.getBoundingClientRect();
        const parentCenterY = rect ? rect.top + rect.height / 2 : 34;
        return window.innerHeight / 2 - parentCenterY;
      };

      gsap.fromTo(
        logoZoomRef.current,
        {
          width: () => getMobLogoWidth(),
          x: () => getMobCenterX(),
          y: () => getMobCenterY(),
        },
        {
          width: 48,
          x: 0,
          y: 0,
          ease: 'none',
          scrollTrigger: {
            trigger: document.documentElement,
            start: 0,
            end: () => Math.max(360, window.innerHeight * 0.85),
            scrub: 0.15,
            invalidateOnRefresh: true,
            onLeave: () => setHeaderClipped(true),
            onEnterBack: () => setHeaderClipped(false),
          },
        }
      );

      gsap.fromTo(
        rightWheelRef.current?.querySelector('img, svg'),
        { rotate: 0 },
        {
          rotate: 140,
          ease: 'none',
          scrollTrigger: {
            trigger: aboutRef.current,
            start: 'top bottom',
            end: 'bottom top',
            scrub: true,
          },
        }
      );
    });

    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: aboutRef.current,
        start: '38% center',
        end: 'bottom top',
        onEnter: () => setActiveSlide(1),
        onLeaveBack: () => setActiveSlide(0),
      });

      ScrollTrigger.create({
        trigger: aboutRef.current,
        start: '55% center',
        end: 'bottom top',
        onEnter: () => {
          setDocInverted(true);
          setSectionInverted(true);
        },
        onLeave: () => {
          setDocInverted(false);
          setSectionInverted(false);
        },
        onEnterBack: () => {
          setDocInverted(true);
          setSectionInverted(true);
        },
        onLeaveBack: () => {
          setDocInverted(false);
          setSectionInverted(false);
        },
      });

      gsap.fromTo(
        topCurtainRef.current,
        { height: '0%' },
        {
          height: '100%',
          ease: 'none',
          scrollTrigger: {
            trigger: countdownRef.current,
            start: 'top 95%',
            end: 'top 14%',
            scrub: true,
          },
        }
      );

      gsap.to(bottomCurtainRef.current, {
        height: '0%',
        ease: 'none',
        scrollTrigger: {
          trigger: scheduleRef.current,
          start: 'top 92%',
          end: 'top 22%',
          scrub: true,
        },
      });

      gsap.utils.toArray('.s4-4').forEach((row) => {
        gsap.from(row, {
          y: 24,
          opacity: 0,
          duration: 0.5,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: row,
            start: 'top 92%',
            once: true,
          },
        });
      });

      ScrollTrigger.create({
        trigger: mapRef.current,
        start: 'top 115px',
        end: 'bottom 115px',
        onEnter: () => setDocInverted(true),
        onLeave: () => setDocInverted(false),
        onEnterBack: () => setDocInverted(true),
        onLeaveBack: () => setDocInverted(false),
      });

      ScrollTrigger.create({
        trigger: contactRef.current,
        start: 'top 115px',
        end: 'bottom 115px',
        onEnter: () => setDocInverted(true),
        onLeave: () => setDocInverted(false),
        onEnterBack: () => setDocInverted(true),
        onLeaveBack: () => setDocInverted(false),
      });

      ScrollTrigger.create({
        trigger: footerRef.current,
        start: 'top top',
        onEnter: () => setHeaderHidden(true),
        onLeaveBack: () => setHeaderHidden(false),
      });
    });

    return () => {
      mm.revert();
      ctx.revert();
    };
  }, [isLandingView]);

  useEffect(() => {
    if (aboutRef.current) {
      aboutRef.current.classList.toggle('invert', sectionInverted);
    }
  }, [sectionInverted]);

  const handleNavigate = useCallback(
    (selector) => {
      if (
        selector === '#login' ||
        selector === '#register' ||
        selector === '#account' ||
        selector === '#passes' ||
        selector === '#scanner' ||
        selector === '#attendance' ||
        selector === '#teams' ||
        selector === '#applications' ||
        selector === '#forms' ||
        selector === '#form-responses' ||
        selector === '#notifications' ||
        selector === '#clubs-manage' ||
        selector === '#events-manage' ||
        selector === '#organizers-manage'
      ) {
        navigateToHash(selector);
        return;
      }
      const target = document.querySelector(selector);
      if (!target) return;
      if (lenisRef.current) {
        lenisRef.current.scrollTo(target, { duration: 1.1 });
      } else {
        target.scrollIntoView({ behavior: 'smooth' });
      }
    },
    [navigateToHash]
  );

  const handleBottomNavigate = useCallback(
    (href) => {
      if (href === '#top') {
        backToLanding();
        return;
      }
      if (href.startsWith('#section-')) {
        if (!isLandingView) {
          backToLanding();
          window.setTimeout(() => {
            const el = document.querySelector(href);
            el?.scrollIntoView({ behavior: 'smooth' });
          }, 120);
        } else {
          handleNavigate(href);
        }
        return;
      }
      navigateToHash(href);
    },
    [backToLanding, isLandingView, handleNavigate, navigateToHash]
  );

  const bottomNav = (
    <MobileBottomNav currentView={route.view} onNavigate={handleBottomNavigate} />
  );

  if (route.view === 'login' || route.view === 'register') {
    return (
      <AuthPage
        mode={route.view}
        redirectTo={route.redirectTo}
        onNavigateHash={navigateToHash}
        onBackHome={backToLanding}
      />
    );
  }

  if (route.view === 'account') {
    return (
      <ProtectedView
        returnHash="#account"
        onRequireAuth={navigateToHash}
        onBackHome={backToLanding}
      >
        <AccountPage
          onBackHome={backToLanding}
          onOpenClub={openClubPage}
          onOpenPasses={() => navigateToHash('#passes')}
          onNavigateHash={navigateToHash}
        />
        {bottomNav}
      </ProtectedView>
    );
  }

  if (route.view === 'scanner' || route.view === 'attendance') {
    return (
      <ProtectedView
        returnHash={`#${route.view}`}
        onRequireAuth={navigateToHash}
        onBackHome={backToLanding}
      >
        <RouteChunkBoundary label="Loading scanner & attendance..." onBackHome={backToLanding}>
          <ScannerAttendancePage
            mode={route.view}
            onBackHome={backToLanding}
            onNavigateHash={navigateToHash}
          />
        </RouteChunkBoundary>
        {bottomNav}
      </ProtectedView>
    );
  }

  if (route.view === 'teams') {
    return (
      <ProtectedView
        returnHash={route.eventId ? `#teams?event=${route.eventId}` : '#teams'}
        onRequireAuth={navigateToHash}
        onBackHome={backToLanding}
      >
        <RouteChunkBoundary label="Loading teams..." onBackHome={backToLanding}>
          <TeamsPage
            initialEventId={route.eventId || null}
            onBackHome={backToLanding}
            onOpenPasses={() => navigateToHash('#passes')}
            onNavigateHash={navigateToHash}
          />
        </RouteChunkBoundary>
        {bottomNav}
      </ProtectedView>
    );
  }

  if (route.view === 'applications') {
    return (
      <ProtectedView
        returnHash="#applications"
        onRequireAuth={navigateToHash}
        onBackHome={backToLanding}
      >
        <RouteChunkBoundary label="Loading team applications..." onBackHome={backToLanding}>
          <ApplicationsReviewPage
            onBackHome={backToLanding}
            onNavigateHash={navigateToHash}
          />
        </RouteChunkBoundary>
        {bottomNav}
      </ProtectedView>
    );
  }

  if (route.view === 'forms') {
    return (
      <ProtectedView
        returnHash="#forms"
        onRequireAuth={navigateToHash}
        onBackHome={backToLanding}
      >
        <RouteChunkBoundary label="Loading form builder..." onBackHome={backToLanding}>
          <FormBuilderPage
            onBackHome={backToLanding}
            onNavigateHash={navigateToHash}
          />
        </RouteChunkBoundary>
        {bottomNav}
      </ProtectedView>
    );
  }

  if (route.view === 'form-responses') {
    const qs = new URLSearchParams();
    if (route.eventId) qs.set('event', route.eventId);
    if (route.formId) qs.set('form', route.formId);
    const returnHash = qs.toString() ? `#form-responses?${qs.toString()}` : '#form-responses';
    return (
      <ProtectedView
        returnHash={returnHash}
        onRequireAuth={navigateToHash}
        onBackHome={backToLanding}
      >
        <RouteChunkBoundary label="Loading form responses..." onBackHome={backToLanding}>
          <FormResponsesPage
            initialEventId={route.eventId || null}
            initialFormId={route.formId || null}
            onBackHome={backToLanding}
            onNavigateHash={navigateToHash}
          />
        </RouteChunkBoundary>
        {bottomNav}
      </ProtectedView>
    );
  }

  if (route.view === 'notifications') {
    return (
      <ProtectedView
        returnHash="#notifications"
        onRequireAuth={navigateToHash}
        onBackHome={backToLanding}
      >
        <RouteChunkBoundary label="Loading notifications..." onBackHome={backToLanding}>
          <NotificationsPage
            onBackHome={backToLanding}
            onNavigateHash={navigateToHash}
          />
        </RouteChunkBoundary>
        {bottomNav}
      </ProtectedView>
    );
  }

  if (route.view === 'clubs-manage') {
    return (
      <ProtectedView
        returnHash="#clubs-manage"
        onRequireAuth={navigateToHash}
        onBackHome={backToLanding}
      >
        <RouteChunkBoundary label="Loading club management..." onBackHome={backToLanding}>
          <ClubManagementPage
            onBackHome={backToLanding}
            onOpenClub={openClubPage}
            onNavigateHash={navigateToHash}
          />
        </RouteChunkBoundary>
        {bottomNav}
      </ProtectedView>
    );
  }

  if (route.view === 'club-studio') {
    return (
      <ProtectedView
        returnHash="#club-studio"
        onRequireAuth={navigateToHash}
        onBackHome={backToLanding}
      >
        <RouteChunkBoundary label="Loading club website studio..." onBackHome={backToLanding}>
          <ClubPlatformPage
            onBackHome={backToLanding}
            onOpenClub={openClubPage}
            onNavigateHash={navigateToHash}
          />
        </RouteChunkBoundary>
        {bottomNav}
      </ProtectedView>
    );
  }

  if (route.view === 'events-manage') {
    return (
      <ProtectedView
        returnHash="#events-manage"
        onRequireAuth={navigateToHash}
        onBackHome={backToLanding}
      >
        <RouteChunkBoundary label="Loading event management..." onBackHome={backToLanding}>
          <EventManagementPage
            onBackHome={backToLanding}
            onNavigateHash={navigateToHash}
          />
        </RouteChunkBoundary>
        {bottomNav}
      </ProtectedView>
    );
  }

  if (route.view === 'organizers-manage') {
    return (
      <ProtectedView
        returnHash="#organizers-manage"
        onRequireAuth={navigateToHash}
        onBackHome={backToLanding}
      >
        <RouteChunkBoundary label="Loading organizer management..." onBackHome={backToLanding}>
          <OrganizerManagementPage
            onBackHome={backToLanding}
            onNavigateHash={navigateToHash}
          />
        </RouteChunkBoundary>
        {bottomNav}
      </ProtectedView>
    );
  }

  if (route.view === 'passes') {
    return (
      <ProtectedView
        returnHash="#passes"
        onRequireAuth={navigateToHash}
        onBackHome={backToLanding}
      >
        <RouteChunkBoundary label="Loading your passes..." onBackHome={backToLanding}>
          <MyPassesPage
            onBackHome={backToLanding}
            onOpenSchedule={() => {
              backToLanding();
              setTimeout(() => handleNavigate('#section-schedule'), 120);
            }}
          />
        </RouteChunkBoundary>
        {bottomNav}
      </ProtectedView>
    );
  }

  if (activeClubSlug) {
    return (
      <>
        <ClubPage
          clubSlug={activeClubSlug}
          onBack={backToLanding}
          onSelectClub={openClubPage}
          onOpenLogin={(nextHash) => navigateToHash(buildLoginHash(nextHash))}
          onOpenPasses={() => navigateToHash('#passes')}
          onOpenTeams={(eventId) =>
            navigateToHash(eventId ? `#teams?event=${encodeURIComponent(eventId)}` : '#teams')
          }
        />
        {bottomNav}
      </>
    );
  }

  return (
    <div className={`document ${docInverted ? 'invert' : ''}`}>
      {!loaded && <Preloader onComplete={() => setLoaded(true)} />}

      <Header
        headerRef={headerRef}
        logoZoomRef={logoZoomRef}
        clipped={headerClipped}
        hidden={headerHidden}
        inverted={docInverted}
        onNavigate={handleNavigate}
      />

      <main>
        <HeroSection />

        <AboutWheelSection
          sectionRef={aboutRef}
          leftWheelRef={leftWheelRef}
          rightWheelRef={rightWheelRef}
          galleryTrackRef={galleryTrackRef}
          activeSlide={activeSlide}
        />

        <SkylineCountdownSection
          sectionRef={countdownRef}
          topCurtainRef={topCurtainRef}
          bottomCurtainRef={bottomCurtainRef}
        />

        <ScheduleSection
          sectionRef={scheduleRef}
          onOpenClub={openClubPage}
          onOpenLogin={(nextHash) => navigateToHash(buildLoginHash(nextHash))}
          onOpenPasses={() => navigateToHash('#passes')}
          onOpenTeams={(eventId) =>
            navigateToHash(eventId ? `#teams?event=${encodeURIComponent(eventId)}` : '#teams')
          }
        />

        <EventMapSection sectionRef={mapRef} />

        <NewsSection sectionRef={newsRef} />

        <ContactSection sectionRef={contactRef} />
      </main>

      <FooterSection
        footerRef={footerRef}
        onNavigate={handleNavigate}
        onOpenClub={openClubPage}
      />

      {bottomNav}
    </div>
  );
}

export default App;
