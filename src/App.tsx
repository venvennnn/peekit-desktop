import { useCallback, useEffect, useRef, useState } from 'react';
import { mountBlip, startIdleBlinks, type BlipHandle } from './character/blip';
import { api, licenceConfig, resolveLocalFileSrc } from './lib/ipc';
import { highlightHtml, kindClass, kindIcon, kindLabel } from './lib/highlight';
import {
  defaultQuickShortcut,
  formatBytes,
  humanizeErrorCode,
  isMacOS,
  isTauriRuntime,
  modKey,
  revealLabel,
  startupLabel,
} from './lib/platform';
import type {
  AppSettings,
  FolderItem,
  HomeData,
  JumpCard,
  LicenceState,
  MediaDetail,
  PowerInfo,
  QueueSummary,
  SearchFilter,
  SearchResponse,
  StorageInfo,
} from './lib/types';
import { anim, calmMotion, clamp, fmtMs, lerp, numRoll, Spring, SOFT } from './motion/spring';
import { growAt, leapHeight, leapPose, leapResponse, matchColor, rippleBoost, type Leap, type Ripple, type WaveMatch } from './motion/wave';
import { bindCard, layoutWall, peekaboo } from './motion/wall';
import { bindSeg, measureGeom, placeSearch, type SearchGeom } from './motion/place';
import { openSpring, paintOpen, relRect, slotRect } from './motion/playerMotion';
import { sheetShouldClose } from './motion/sheet';
import { listen } from '@tauri-apps/api/event';
import { Icons, Ico } from './ui/Icons';
import callArt from './assets/art/call.svg';
import paintArt from './assets/art/paint.svg';
import pastaArt from './assets/art/pasta.svg';
import routerArt from './assets/art/router.svg';
import { QuickSearchWindow } from './screens/QuickSearchWindow';

type View = 'search' | 'library' | 'settings';

const FILTERS: { k: SearchFilter; l: string }[] = [
  { k: 'all', l: 'All' },
  { k: 'spoken', l: 'Spoken' },
  { k: 'screen', l: 'On screen' },
  { k: 'image', l: 'Images' },
];

export default function App() {
  if (typeof window !== 'undefined' && window.location.hash === '#quick') {
    return <QuickSearchWindow />;
  }
  return <MainApp />;
}

function MainApp() {
  const mac = isMacOS();
  const appRef = useRef<HTMLElement>(null);
  const blipHost = useRef<HTMLDivElement>(null);
  const nblipHost = useRef<HTMLDivElement>(null);
  const wallRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLFormElement>(null);
  const pk = useRef<Spring | null>(null);
  const mode = useRef<Spring | null>(null);
  const dip = useRef<Spring | null>(null);
  const vs = useRef<Spring | null>(null);
  const geom = useRef<SearchGeom | null>(null);
  const B = useRef<BlipHandle | null>(null);
  const NB = useRef<BlipHandle | null>(null);
  const searchRef = useRef<HTMLElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const recentRef = useRef<HTMLDivElement>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const veilRef = useRef<HTMLDivElement>(null);
  const handsRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const kindsRef = useRef<HTMLDivElement>(null);

  const [view, setView] = useState<View>('search');
  const [welcome, setWelcome] = useState(true);
  const [query, setQuery] = useState('');
  const [term, setTerm] = useState('');
  const [filter, setFilter] = useState<SearchFilter>('all');
  const [home, setHome] = useState<HomeData | null>(null);
  const [results, setResults] = useState<SearchResponse | null>(null);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [queue, setQueue] = useState<QueueSummary | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [power, setPower] = useState<PowerInfo | null>(null);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [licence, setLicence] = useState<LicenceState | null>(null);
  const [player, setPlayer] = useState<{ id: string; atMs: number; from: HTMLElement | null } | null>(null);
  const [unlock, setUnlock] = useState(false);
  const [quick, setQuick] = useState(false);
  const [toast, setToast] = useState('');
  const [licencesOpen, setLicencesOpen] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const searchId = useRef(0);
  const searchTimer = useRef<number>(0);
  const closePlayer = useCallback(() => setPlayer(null), []);
  const closeUnlock = useCallback(() => setUnlock(false), []);
  const closeQuick = useCallback(() => setQuick(false), []);
  const beginWelcome = useCallback(async () => {
    await api.completeOnboarding();
    setWelcome(false);
    setView('library');
  }, []);

  const refresh = useCallback(async () => {
    const [h, f, q, s, p, st, l] = await Promise.all([
      api.getHomeData(),
      api.listFolders(),
      api.getQueueSummary(),
      api.getSettings(),
      api.getPowerInfo(),
      api.getStorageInfo(),
      api.getLicenceState(),
    ]);
    setHome(h);
    setFolders(f);
    setQueue(q);
    setSettings(s);
    setPower(p);
    setStorage(st);
    setLicence(l);
  }, []);

  useEffect(() => {
    startIdleBlinks();
    document.body.classList.toggle('mac', mac);
    document.body.classList.toggle('windows', !mac);
    (async () => {
      const done = await api.hasCompletedOnboarding();
      setWelcome(!done);
      await refresh();
    })();
    const t = window.setInterval(() => {
      api.getQueueSummary().then(setQueue).catch(() => {});
      api.getHomeData().then(setHome).catch(() => {});
    }, 800);
    let unlisten: (() => void) | undefined;
    if (isTauriRuntime()) {
      listen<{ mediaId: string; startMs: number }>('quick-open', (ev) => {
        setView('search');
        setPlayer({ id: ev.payload.mediaId, atMs: ev.payload.startMs, from: null });
      }).then((fn) => {
        unlisten = fn;
      });
    }
    return () => {
      clearInterval(t);
      unlisten?.();
    };
  }, [mac, refresh]);

  useEffect(() => {
    const paint = () => {
      const app = appRef.current;
      const search = searchRef.current;
      const form = barRef.current;
      const q = document.getElementById('q') as HTMLInputElement | null;
      const hero = heroRef.current;
      const filters = filtersRef.current;
      const veil = veilRef.current;
      const wall = wallRef.current;
      const blip = blipHost.current;
      const hands = handsRef.current;
      if (!app || !search || !form || !q || !hero || !filters || !veil || !wall || !blip || !hands) return;
      if (!geom.current) geom.current = measureGeom(app);
      placeSearch(
        { app, search, form, q, hero, recent: recentRef.current, filters, veil, wall, blip, hands },
        geom.current,
        mode.current?.x ?? 0,
        dip.current?.x ?? 0,
        pk.current?.x ?? 0,
        vs.current?.x ?? 1,
        view,
        !!query.trim(),
      );
    };
    if (!pk.current) pk.current = new Spring(0, paint, 0.55, 0.42);
    if (!mode.current) mode.current = new Spring(0, paint, 1, 0.42);
    if (!dip.current) dip.current = new Spring(0, paint, 0.45, 0.34);
    if (!vs.current) vs.current = new Spring(1, paint, 1, 0.36);
    const app = appRef.current;
    const resize = () => {
      if (appRef.current) geom.current = measureGeom(appRef.current);
      paint();
    };
    const ro = app ? new ResizeObserver(resize) : null;
    if (app && ro) ro.observe(app);
    searchRef.current?.addEventListener('scroll', paint, { passive: true });
    document.getElementById('library')?.addEventListener('scroll', paint, { passive: true });
    document.getElementById('settings')?.addEventListener('scroll', paint, { passive: true });
    resize();
    if (!welcome && view === 'search' && !query && B.current && barRef.current && pk.current) {
      peekaboo(pk.current, B.current, barRef.current);
    }
    return () => {
      ro?.disconnect();
      searchRef.current?.removeEventListener('scroll', paint);
      document.getElementById('library')?.removeEventListener('scroll', paint);
      document.getElementById('settings')?.removeEventListener('scroll', paint);
    };
  }, [welcome, view, query]);

  useEffect(() => {
    mode.current?.to(query.trim() ? 1 : 0);
    vs.current?.to(view === 'search' ? 1 : 0, { resp: view === 'search' ? 0.4 : 0.22 });
  }, [query, view]);

  useEffect(() => {
    const nav = navRef.current;
    const kinds = kindsRef.current;
    const a = nav ? bindSeg(nav) : null;
    const b = kinds ? bindSeg(kinds) : null;
    a?.go();
    b?.go();
    return () => {
      a?.stop();
      b?.stop();
    };
  }, [view, filter, term]);

  useEffect(() => {
    if (blipHost.current && !B.current) B.current = mountBlip(blipHost.current);
    if (nblipHost.current && !NB.current) NB.current = mountBlip(nblipHost.current);
  });

  useEffect(() => {
    window.clearTimeout(searchTimer.current);
    if (!query.trim()) {
      setTerm('');
      setResults(null);
      B.current?.mood('idle').ahead();
      return;
    }
    B.current?.mood('look');
    searchTimer.current = window.setTimeout(async () => {
      const id = ++searchId.current;
      const res = await api.search(query, filter, id);
      if (id !== searchId.current) return;
      setTerm(query.trim());
      setResults(res);
      if (res.totalHits) B.current?.mood('happy').hop(0.32);
      else {
        B.current?.mood('lost');
        NB.current?.mood('lost').hop(0.25);
      }
    }, 100);
  }, [query, filter]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuick((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setView('search');
        document.getElementById('q')?.focus();
        return;
      }
      if (e.key === 'Escape') {
        if (quick) setQuick(false);
        else if (unlock) setUnlock(false);
        else if (player) window.dispatchEvent(new Event('peekit-close'));
        else if (query) setQuery('');
        return;
      }
      if (e.key === '/' && view === 'search' && !(e.target as HTMLElement).closest('input,textarea')) {
        e.preventDefault();
        document.getElementById('q')?.focus();
      }
      if (player && e.key === 'F3') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('peekit-jump', { detail: e.shiftKey ? -1 : 1 }));
      }
      if (player && e.key === ' ' && !(e.target as HTMLElement).closest('input,textarea,button')) {
        e.preventDefault();
        window.dispatchEvent(new Event('peekit-play'));
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [quick, unlock, player, query, view]);

  const showToast = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(''), 2200);
  };

  const openPlayer = (id: string, atMs: number, from: HTMLElement | null) => {
    setPlayer({ id, atMs, from });
  };

  const cards: JumpCard[] = term
    ? (results?.groups ?? []).map((g) => ({
        mediaId: g.mediaId,
        name: g.name,
        type: g.type,
        durationMs: g.durationMs,
        thumbnailPath: g.thumbnailPath,
        atMs: g.bestHit.startMs,
        snippet: g.bestHit.text,
        kind: String(g.bestHit.kind),
        width: g.width,
        height: g.height,
      }))
    : (home?.jumpBack ?? []).filter((c, i, all) => all.findIndex((x) => x.mediaId === c.mediaId) === i);

  useEffect(() => {
    const wall = wallRef.current;
    if (!wall) return;
    const items = cards.map((c) => ({
      id: c.mediaId,
      width: c.width || 16,
      height: c.height || 9,
      hits: results?.groups.find((g) => g.mediaId === c.mediaId)?.hits.length ?? 1,
    }));
    const run = () => layoutWall(wall, items, !!term);
    run();
    const frame = requestAnimationFrame(run);
    const ro = new ResizeObserver(run);
    if (appRef.current) ro.observe(appRef.current);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [cards, term, results, view]);

  return (
    <div id="stage">
      <main id="app" ref={appRef} tabIndex={-1} className={mac ? 'mac' : 'windows'}>
        <Icons />
        <div className="win-drag" data-tauri-drag-region />

        <section className="view" id="search" aria-label="Search" inert={view !== 'search'} ref={searchRef}>
          <div id="hero" ref={heroRef}>
            <h1>What did you see or hear?</h1>
          </div>
          {!term && home?.recentSearches?.length ? (
            <div id="recent" ref={recentRef}>
              <span>Recent</span>
              {home.recentSearches.map((r) => (
                <button
                  key={r.text}
                  onClick={() => {
                    setQuery(r.text);
                  }}
                >
                  {r.text}
                </button>
              ))}
            </div>
          ) : null}
          <div id="wall" ref={wallRef}>
            {!term && cards.length ? <h2>Jump back in</h2> : null}
            {cards.map((c) => (
              <ResultCard
                key={c.mediaId}
                card={c}
                term={term}
                hits={results?.groups.find((g) => g.mediaId === c.mediaId)?.hits}
                onOpen={openPlayer}
              />
            ))}
            <div id="none" hidden={!(term && results && results.totalFiles === 0)}>
              <div id="nblip" ref={nblipHost} />
              <h2>Nothing for “{query.trim()}” yet</h2>
              <p>
                {(results?.waitingVideoCount ?? 0) > 0
                  ? `${results?.waitingVideoCount} videos are still waiting. The moment you want may be in one of them.`
                  : 'Try another word, or check the spelling.'}
              </p>
              {(results?.waitingVideoCount ?? 0) > 0 ? (
                <button className="btn" onClick={() => setView('library')}>
                  Process them now
                </button>
              ) : null}
            </div>
            {(results?.lockedMatchCount ?? 0) > 0 ? (
              <button id="locked" className="tap" onClick={() => setUnlock(true)}>
                <Ico id="lock" />
                <span>
                  {results!.lockedMatchCount} more {results!.lockedMatchCount === 1 ? 'match' : 'matches'} in older
                  videos
                </span>
                <b>Unlock</b>
              </button>
            ) : null}
            {!term && !cards.length ? (
              <p className="empty-note" style={{ paddingTop: 80, textAlign: 'center' }}>
                {home?.folderCount
                  ? 'Your videos will appear here as they become ready to search.'
                  : 'Choose folders in Library to start.'}
              </p>
            ) : null}
          </div>
        </section>

        <section className="view" id="library" aria-label="Library" inert={view !== 'library'}>
          <LibraryView
            queue={queue}
            folders={folders}
            home={home}
            onRefresh={refresh}
            onUnlock={() => setUnlock(true)}
            onSearch={() => setView('search')}
          />
        </section>

        <section className="view" id="settings" aria-label="Settings" inert={view !== 'settings'}>
          <SettingsView
            settings={settings}
            power={power}
            storage={storage}
            licence={licence}
            onChange={async (patch) => setSettings(await api.updateSettings(patch))}
            onUnlock={() => setUnlock(true)}
            onWelcome={() => setWelcome(true)}
            onLicences={() => setLicencesOpen(true)}
            onSpeed={() => setSpeedOpen(true)}
            onRefresh={refresh}
            showToast={showToast}
          />
        </section>

        <div id="veil" ref={veilRef} />
        <header id="top">
          <div className="word">
            <svg width="24" height="27" viewBox="0 0 100 112" aria-hidden="true">
              <path
                d="M18 6h64a14 14 0 0 1 14 14v42a14 14 0 0 1-5 10.500L59 103a14 14 0 0 1-18 0L9 72.500A14 14 0 0 1 4 62V20A14 14 0 0 1 18 6z"
                fill="#FFD23F"
              />
              <circle cx="34" cy="44" r="9" fill="#0C1B4D" />
              <circle cx="66" cy="44" r="9" fill="#0C1B4D" />
            </svg>
            Peekit
          </div>
          <div className="row">
            <nav className="seg" id="nav" aria-label="Main" ref={navRef}>
              {(['search', 'library', 'settings'] as View[]).map((v) => (
                <button
                  key={v}
                  data-go={v}
                  aria-current={view === v ? 'page' : undefined}
                  onClick={() => setView(v)}
                >
                  {v[0].toUpperCase() + v.slice(1)}
                </button>
              ))}
            </nav>
            <button className="key tap" id="openquick" onClick={() => setQuick(true)}>
              {modKey()} K
            </button>
            {!mac ? (
              <div className="win-btns">
                <button aria-label="Minimize" onClick={() => api.windowMinimize()}>
                  –
                </button>
                <button aria-label="Maximize" onClick={() => api.windowToggleMaximize()}>
                  □
                </button>
                <button className="close" aria-label="Close" onClick={() => api.windowClose()}>
                  ×
                </button>
              </div>
            ) : null}
          </div>
        </header>

        <div id="filters" ref={filtersRef} inert={view !== 'search' || !term}>
          <div className="seg" id="kinds" aria-label="Filter matches" ref={kindsRef}>
            {FILTERS.map((f) => {
              const count =
                f.k === 'all'
                  ? results?.filterCounts?.all ?? results?.totalHits ?? 0
                  : results?.filterCounts?.[f.k] ?? 0;
              return (
                <button
                  key={f.k}
                  aria-pressed={filter === f.k}
                  disabled={f.k !== 'all' && !!term && count === 0}
                  onClick={() => setFilter(f.k)}
                >
                  {f.l}
                </button>
              );
            })}
          </div>
          {results && term ? (
            <div id="count" aria-live="polite">
              <MatchCount hits={results.totalHits} files={results.totalFiles} />
            </div>
          ) : null}
        </div>

        <form
          id="bar"
          ref={barRef}
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            const first = results?.groups[0];
            if (first) openPlayer(first.mediaId, first.bestHit.startMs, null);
          }}
        >
          <label className="sr" htmlFor="q">
            Search your videos and images
          </label>
          <input
            id="q"
            autoComplete="off"
            placeholder="A word you heard, or text you saw"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => B.current?.mood('look')}
          />
          <button type="button" id="clear" aria-label="Clear search" hidden={!query} onClick={() => setQuery('')}>
            <Ico id="x" />
          </button>
        </form>
        <div id="blip" ref={blipHost} aria-hidden="true" />
        <div id="hands" aria-hidden="true" ref={handsRef}>
          <i />
          <i />
        </div>

        {player ? (
          <PlayerView
            mediaId={player.id}
            startMs={player.atMs}
            term={term}
            onClose={closePlayer}
            showToast={showToast}
          />
        ) : null}

        {unlock ? (
          <UnlockSheet
            licence={licence}
            onClose={closeUnlock}
            onActivated={async () => {
              setLicence(await api.getLicenceState());
              setUnlock(false);
            }}
            showToast={showToast}
          />
        ) : null}

        {quick ? (
          <QuickPanel
            onClose={closeQuick}
            onOpen={(id, at) => {
              setQuick(false);
              setView('search');
              openPlayer(id, at, null);
            }}
          />
        ) : null}

        {welcome ? (
          <Welcome
            onBegin={beginWelcome}
          />
        ) : null}

        {toast ? (
          <div id="toast" role="status" style={{ opacity: 1, transform: 'translate(-50%,0)' }}>
            {toast}
          </div>
        ) : null}

        {licencesOpen ? <LicencesDialog onClose={() => setLicencesOpen(false)} /> : null}
        {speedOpen && import.meta.env.DEV ? <SpeedCheck onClose={() => setSpeedOpen(false)} /> : null}
      </main>
    </div>
  );
}

function ResultCard({
  card,
  term,
  hits,
  onOpen,
}: {
  card: JumpCard;
  term: string;
  hits?: { startMs: number; text: string; kind: string }[];
  onOpen: (id: string, at: number, from: HTMLElement | null) => void;
}) {
  const pic = useRef<HTMLButtonElement>(null);
  const art = useRef<HTMLElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const scrub = useRef<HTMLCanvasElement>(null);
  const frames = useRef<{ atMs: number; path: string }[] | null>(null);
  const levels = useRef<number[] | null>(null);
  const [skim, setSkim] = useState<{ at: number; src: string | null } | null>(null);
  const src = resolveLocalFileSrc(card.thumbnailPath);
  const times = (hits?.length ? hits : [{ startMs: card.atMs, text: card.snippet, kind: card.kind }]).filter((m) => m.kind !== 'file');
  useEffect(() => {
    if (art.current && pic.current) bindCard(card.mediaId, art.current, pic.current);
  });
  const openAt = skim?.at ?? card.atMs;
  return (
    <article className="card" ref={art} data-id={card.mediaId}>
      <button
        className={`pic${skim ? ' on' : ''}`}
        ref={pic}
        aria-label={`Open ${card.name}`}
        onClick={() => onOpen(card.mediaId, openAt, pic.current)}
        onPointerMove={async (e) => {
          if (!card.durationMs || e.pointerType === 'touch') return;
          const r = e.currentTarget.getBoundingClientRect();
          let at = clamp((e.clientX - r.left) / r.width, 0, 1) * card.durationMs;
          if (hits?.length) {
            at = hits.reduce((best, h) => (Math.abs(h.startMs - at) < Math.abs(best - at) ? h.startMs : best), hits[0].startMs);
          }
          if (!frames.current) {
            const detail = await api.getMediaDetail(card.mediaId).catch(() => null);
            frames.current = detail?.previewFrames ?? [];
            levels.current = detail?.audioLevels ?? [];
          }
          const nearest = (frames.current ?? []).reduce<{ atMs: number; path: string } | null>((best, f) => {
            if (!best) return f;
            return Math.abs(f.atMs - at) < Math.abs(best.atMs - at) ? f : best;
          }, null);
          setSkim({ at, src: resolveLocalFileSrc(nearest?.path ?? card.thumbnailPath) });
          drawSkimWave(scrub.current, at, card.durationMs, levels.current ?? [], hits ?? []);
        }}
        onPointerLeave={() => setSkim(null)}
      >
        {src ? <img ref={img} src={skim?.src || src} alt="" draggable={false} /> : <span className="empty-note">Preparing picture</span>}
        {card.durationMs ? (
          <span className="scrub">
            <canvas ref={scrub} />
          </span>
        ) : null}
        {card.durationMs ? <span className="dur">{fmtMs(card.durationMs)}</span> : null}
        {skim ? (
          <span className="head" style={{ transform: `translateX(${(skim.at / Math.max(1, card.durationMs)) * (pic.current?.clientWidth || 0)}px)`, opacity: 1 }}>
            <b>{fmtMs(skim.at)}</b>
          </span>
        ) : null}
      </button>
      <div className="cap">
        <p dangerouslySetInnerHTML={{ __html: highlightHtml(card.snippet || card.name, term) }} />
        <small>{card.name}</small>
        <div className="times">
          {card.durationMs
            ? times.map((m, i) => (
                <button
                  key={i}
                  className={kindClass(m.kind)}
                  aria-label={`Play from ${fmtMs(m.startMs)}, ${kindLabel(m.kind).toLowerCase()}`}
                  onClick={() => onOpen(card.mediaId, m.startMs, pic.current)}
                >
                  <Ico id={kindIcon(m.kind)} />
                  {fmtMs(m.startMs)}
                </button>
              ))
            : (
              <button className="k-i" onClick={() => onOpen(card.mediaId, 0, pic.current)}>
                <Ico id="im" />
                Image
              </button>
            )}
        </div>
      </div>
    </article>
  );
}

function LibraryView({
  queue,
  folders,
  home,
  onRefresh,
  onSearch,
}: {
  queue: QueueSummary | null;
  folders: FolderItem[];
  home: HomeData | null;
  onRefresh: () => Promise<void>;
  onUnlock: () => void;
  onSearch: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const blip = useRef<BlipHandle | null>(null);
  useEffect(() => {
    if (host.current && !blip.current) blip.current = mountBlip(host.current);
    const running = queue?.isRunning;
    const ready = queue?.readyLatest ?? 0;
    const total = queue?.latestTotal ?? 0;
    if (!blip.current) return;
    if (total && ready >= total) blip.current.mood('happy');
    else if (running) blip.current.mood('listen');
    else blip.current.mood(queue?.pauseReason ? 'sleep' : 'idle');
  }, [queue]);

  const ready = queue?.readyLatest ?? home?.readyLatest ?? 0;
  const total = queue?.latestTotal ?? home?.latestTotal ?? 0;
  const shownTotal = Math.min(total || 0, licenceConfig.freeVideoLimit);
  const jobs = queue?.jobs ?? [];
  const waiting = jobs.filter((j) => j.status !== 'DONE' && j.status !== 'SKIPPED').length;
  const drain = useRef({ waiting: 0, ready: 0, armed: false });
  useEffect(() => {
    if (waiting > 0) {
      if (!drain.current.armed) drain.current = { waiting, ready, armed: true };
      else drain.current.waiting = waiting;
      return;
    }
    if (drain.current.armed && drain.current.waiting > 0 && ready - drain.current.ready > 1) {
      const box = host.current?.getBoundingClientRect();
      if (box) burstReady(box.left + box.width / 2, box.top + box.height / 2);
    }
    drain.current = { waiting: 0, ready, armed: false };
  }, [waiting, ready]);

  return (
    <div className="page">
      <div id="status">
        <div id="lblip" ref={host} />
        <div>
          <h1>
            {shownTotal && ready >= shownTotal ? (
              'Everything is ready to search'
            ) : shownTotal ? (
              <>
                <ReadyCount n={ready} /> of your {shownTotal} latest {shownTotal === 1 ? 'video is' : 'videos are'} ready
              </>
            ) : (
              'No videos yet'
            )}
          </h1>
          <p>
            {shownTotal && ready >= shownTotal
              ? 'New videos will join on their own.'
              : queue?.pauseReason === 'BATTERY'
                ? 'Paused on battery. Plug in, or start now.'
                : queue?.pauseReason === 'LOW_BATTERY'
                  ? 'Paused because the battery is under 20%.'
                  : queue?.isRunning
                    ? 'You can keep using your computer.'
                    : total
                      ? 'Paused.'
                      : 'Choose a folder to begin.'}
          </p>
          {shownTotal ? (
            <LibraryPips total={shownTotal} ready={ready} />
          ) : null}
        </div>
        <button
          className="btn y"
          id="run"
          onClick={async () => {
            if (shownTotal && ready >= shownTotal) {
              onSearch();
              return;
            }
            if (queue?.isRunning) await api.pauseProcessing();
            else await api.startProcessing(true);
            await onRefresh();
          }}
        >
          {shownTotal && ready >= shownTotal ? 'Search them' : queue?.isRunning ? 'Pause' : 'Process now'}
        </button>
      </div>

      {queue?.workerStatus && queue.workerStatus !== 'OK' ? (
        <div className="banner">The helper process stopped. Peekit is still open. Failed files can be retried.</div>
      ) : null}

      <h2>Up next</h2>
      <div id="queue">
        {jobs.filter((j) => j.status !== 'SKIPPED').slice(0, 60).map((j) => (
          <LibraryJob key={j.id} job={j} onRefresh={onRefresh} />
        ))}
      </div>
      {!jobs.length ? (
        <p className="empty-note">Nothing is waiting. Add a folder to begin.</p>
      ) : null}

      <h2>Folders</h2>
      <div className="list" id="folders">
        {folders.map((f) => (
          <label key={f.id}>
            {f.thumbnailPath && resolveLocalFileSrc(f.thumbnailPath) ? (
              <span className="folder-thumb folder-pic" style={{ width: 72, minWidth: 72, height: 48, flex: 'none' }}>
                <img
                  src={resolveLocalFileSrc(f.thumbnailPath)!}
                  alt=""
                  width={72}
                  height={48}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  onError={(e) => {
                    const tile = e.currentTarget.parentElement;
                    if (!tile) return;
                    e.currentTarget.remove();
                    tile.classList.remove('folder-pic');
                    tile.innerHTML = '';
                  }}
                />
              </span>
            ) : (
              <span className="folder-thumb" aria-hidden="true">
                <Ico id="fold" />
              </span>
            )}
            <span>
              <b>{f.name}</b>
              <small>
                {f.status === 'MISSING'
                  ? 'This folder is missing. Plug the drive back in, or remove it.'
                  : f.status === 'ACCESS_REFUSED'
                    ? 'Peekit cannot read this folder. Allow access, then try again.'
                    : `${f.videoCount} videos, ${f.imageCount} images${
                        f.cloudSkippedCount ? `, ${f.cloudSkippedCount} skipped because they are not on this computer` : ''
                      }`}
              </small>
            </span>
            <input
              className="sw"
              type="checkbox"
              checked={f.enabled}
              onChange={(e) => api.toggleFolder(f.id, e.target.checked).then(onRefresh)}
            />
          </label>
        ))}
      </div>
      <button
        id="drop"
        onClick={async () => {
          const path = await api.pickFolderDialog();
          if (path) {
            await api.addFolder(path);
            await onRefresh();
          }
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={async (e) => {
          e.preventDefault();
          const file = e.dataTransfer.files[0] as File & { path?: string };
          const path = file?.path;
          if (path) {
            await api.addFolder(path);
            await onRefresh();
          }
        }}
      >
        <Ico id="plus" />
        Add a folder
      </button>
    </div>
  );
}

function SettingsView({
  settings,
  power,
  storage,
  licence,
  onChange,
  onUnlock,
  onWelcome,
  onLicences,
  onSpeed,
  onRefresh,
  showToast,
}: {
  settings: AppSettings | null;
  power: PowerInfo | null;
  storage: StorageInfo | null;
  licence: LicenceState | null;
  onChange: (p: Partial<AppSettings>) => Promise<void>;
  onUnlock: () => void;
  onWelcome: () => void;
  onLicences: () => void;
  onSpeed: () => void;
  onRefresh: () => Promise<void>;
  showToast: (m: string) => void;
}) {
  const s = settings;
  return (
    <div className="page">
      <h1>Settings</h1>
      <div id="plan">
        <div>
          <b>{licence?.isUnlocked ? 'All videos are unlocked' : 'You’re on the free plan'}</b>
          All your images and your {licenceConfig.freeVideoLimit} latest videos
        </div>
        {!licence?.isUnlocked ? (
          <button className="btn" onClick={onUnlock}>
            Unlock all videos
          </button>
        ) : null}
      </div>
      <h2>Processing</h2>
      <div className="list">
        {power?.hasBattery ? (
          <label>
            <span>
              <b>Only when plugged in</b>
              <small>Images are always processed</small>
            </span>
            <input
              className="sw"
              type="checkbox"
              checked={!!s?.processOnlyWhenPluggedIn}
              onChange={(e) => onChange({ processOnlyWhenPluggedIn: e.target.checked })}
            />
          </label>
        ) : null}
        <label>
          <span>
            <b>Add new files automatically</b>
            <small>Watches the folders you picked</small>
          </span>
          <input
            className="sw"
            type="checkbox"
            checked={!!s?.watchFoldersAutomatically}
            onChange={(e) => onChange({ watchFoldersAutomatically: e.target.checked })}
          />
        </label>
        <div>
          <span>
            <b>Speech accuracy</b>
            <small>More accurate takes longer</small>
          </span>
          <div className="seg" id="s-model">
            <button aria-pressed={s?.speechModel === 'base'} onClick={() => onChange({ speechModel: 'base' })}>
              Faster
            </button>
            <button aria-pressed={s?.speechModel === 'small'} onClick={() => onChange({ speechModel: 'small' })}>
              More accurate
            </button>
          </div>
        </div>
        <div>
          <span>
            <b>Spoken language</b>
          </span>
          <select value={s?.languageMode ?? 'auto'} onChange={(e) => onChange({ languageMode: e.target.value })}>
            <option value="auto">Detect it for me</option>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
            <option value="en-hi">English and Hindi</option>
          </select>
        </div>
        <label>
          <span>
            <b>Tamil on-screen text</b>
            <small>Experimental. Turn on if your recordings use Tamil.</small>
          </span>
          <input
            className="sw"
            type="checkbox"
            checked={!!s?.tamilOcrEnabled}
            onChange={(e) => onChange({ tamilOcrEnabled: e.target.checked })}
          />
        </label>
      </div>
      <h2>On this computer</h2>
      <div className="list">
        <label>
          <span>
            <b>{startupLabel()}</b>
            <small>Waits quietly in the background</small>
          </span>
          <input
            className="sw"
            type="checkbox"
            checked={!!s?.startAtLogin}
            onChange={(e) => onChange({ startAtLogin: e.target.checked })}
          />
        </label>
        <div>
          <span>
            <b>Quick search from any app</b>
            <small>{s?.shortcutConflict || defaultQuickShortcut()}</small>
          </span>
          <input
            defaultValue={s?.quickSearchShortcut || defaultQuickShortcut()}
            aria-label="Quick search shortcut"
            onBlur={(e) => onChange({ quickSearchShortcut: e.target.value })}
          />
        </div>
      </div>
      <h2>Privacy</h2>
      <div className="list">
        <div>
          <span>
            <b>Everything stays here</b>
            <small>Your files are never uploaded. Search works with the internet off.</small>
          </span>
        </div>
        <div>
          <span>
            <b>Storage used</b>
            <small>
              Index {formatBytes(storage?.indexDbBytes ?? 0)}, preview frames {formatBytes(storage?.previewBytes ?? 0)},
              temporary copies {formatBytes(storage?.proxyCacheBytes ?? 0)}
            </small>
          </span>
        </div>
        <button
          onClick={async () => {
            await api.clearSearchIndex();
            await onRefresh();
            showToast('Search index cleared. Your videos were not touched.');
          }}
        >
          <span>
            <b>Clear search index</b>
            <small>Your videos won’t be touched</small>
          </span>
        </button>
        <button
          onClick={async () => {
            await api.removeAllData();
            await onRefresh();
            showToast('Peekit data removed. Your videos were not touched.');
          }}
        >
          <span>
            <b>Remove all Peekit data</b>
            <small>The index, preview frames and settings on this computer</small>
          </span>
        </button>
        <button
          onClick={async () => {
            const path = await api.saveProblemReport();
            if (path) showToast('Problem report saved. You can read it before sending.');
          }}
        >
          <span>
            <b>Save a problem report</b>
            <small>Does not include transcripts, file names or search terms</small>
          </span>
        </button>
        <button onClick={onWelcome}>
          <span>
            <b>Replay the welcome</b>
          </span>
        </button>
        <button onClick={onLicences}>
          <span>
            <b>Open-source licences</b>
          </span>
        </button>
        <button onClick={() => api.openExternalUrl(licenceConfig.updatesUrl)}>
          <span>
            <b>Check for updates</b>
            <small>Opens the Peekit website</small>
          </span>
        </button>
        {import.meta.env.DEV ? (
          <button onClick={onSpeed}>
            <span>
              <b>Speed check</b>
              <small>Development builds only</small>
            </span>
          </button>
        ) : null}
      </div>
      <h2>Licence</h2>
      <LicenceForm licence={licence} onDone={onRefresh} showToast={showToast} />
    </div>
  );
}

function LicenceForm({
  licence,
  onDone,
  showToast,
}: {
  licence: LicenceState | null;
  onDone: () => Promise<void>;
  showToast: (m: string) => void;
}) {
  const [key, setKey] = useState('');
  return (
    <div>
      {licence?.maskedKey ? <p>Activated key {licence.maskedKey}</p> : <p>Paste the key from your receipt.</p>}
      <div className="licence-row">
        <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="Licence key" aria-label="Licence key" />
        <button
          className="btn"
          onClick={async () => {
            try {
              await api.activateLicence(key);
              await onDone();
              showToast('All videos unlocked.');
            } catch (e) {
              showToast(String(e));
            }
          }}
        >
          {licence?.isUnlocked ? 'Restore purchase' : 'Activate'}
        </button>
      </div>
      {licence?.isUnlocked ? (
        <button
          className="plain"
          onClick={async () => {
            await api.deactivateLicence();
            await onDone();
          }}
        >
          Release this computer
        </button>
      ) : null}
    </div>
  );
}

function PlayerView({
  mediaId,
  startMs,
  term,
  onClose,
  showToast,
}: {
  mediaId: string;
  startMs: number;
  term: string;
  onClose: () => void;
  showToast: (m: string) => void;
}) {
  const [detail, setDetail] = useState<MediaDetail | null>(null);
  const [tab, setTab] = useState<'spoken' | 'screen'>('spoken');
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const playerEl = useRef<HTMLElement>(null);
  const openK = useRef(0);
  const [t, setT] = useState(startMs);
  const [playing, setPlaying] = useState(false);
  const [follow, setFollow] = useState(true);
  const [readyFrame, setReadyFrame] = useState(false);
  const fromRect = useRef({ x: 80, y: 200, w: 240, h: 135 });
  const leap = useRef<Leap | null>(null);
  const lean = useRef(0);
  const grow = useRef(0);
  const ripples = useRef<Ripple[]>([]);
  const hold = useRef(false);
  const head = useRef<Spring | null>(null);
  const linesRef = useRef<HTMLDivElement>(null);
  const scroll = useRef<Spring | null>(null);

  useEffect(() => {
    api.getMediaDetail(mediaId).then((d) => {
      setDetail(d);
      setTab(d.speechSegments.length ? 'spoken' : 'screen');
      api.recordRecentMoment(mediaId, startMs, d.name, d.speechSegments.length ? 'spoken' : 'screen').catch(() => {});
    });
  }, [mediaId, startMs]);

  useEffect(() => {
    const app = document.getElementById('app');
    const slot = document.getElementById('slot');
    const search = document.getElementById('search');
    if (!app || !slot || !frame.current || !shade.current || !playerEl.current) return;
    const fromEl = document.querySelector(`[data-id="${mediaId}"] .pic`) as HTMLElement | null;
    if (fromEl) fromRect.current = relRect(app, fromEl.getBoundingClientRect());
    const paint = (k: number) => {
      openK.current = k;
      if (!frame.current || !shade.current || !playerEl.current || !slot) return;
      const ar = detail?.width && detail?.height ? detail.width / detail.height : 16 / 9;
      paintOpen({
        frame: frame.current,
        shade: shade.current,
        player: playerEl.current,
        search,
        from: fromRect.current,
        slot: slotRect(app, slot, ar),
        k,
        drag: 0,
        viewSearch: true,
      });
    };
    const spring = openSpring(paint);
    spring.to(1, { damp: 0.8, resp: 0.46 });
    const Grow = new Spring(0, (v) => {
      grow.current = v;
    }, 1, 0.8);
    Grow.to(1, { wait: 0.12 });
    const onResize = () => paint(openK.current);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [mediaId, detail]);

  useEffect(() => {
    const v = video.current;
    if (!v || !detail) return;
    const on = () => {
      if (hold.current || leap.current) return;
      const ms = v.currentTime * 1000;
      head.current?.set(ms);
      setT(ms);
    };
    v.addEventListener('timeupdate', on);
    const startPlayback = () => {
      const begin = () => {
        v.currentTime = startMs / 1000;
        const playNow = () => {
          v.play().then(() => setPlaying(true)).catch(async () => {
            try {
              const proxy = await api.preparePlaybackProxy(mediaId);
              const url = resolveLocalFileSrc(proxy);
              if (url) {
                v.src = url;
                v.currentTime = startMs / 1000;
                await v.play();
                setPlaying(true);
              }
            } catch {
              setPlaying(false);
            }
          });
        };
        if (Math.abs(v.currentTime - startMs / 1000) < 0.05) playNow();
        else v.addEventListener('seeked', playNow, { once: true });
      };
      if (v.readyState >= 1) begin();
      else v.addEventListener('loadedmetadata', begin, { once: true });
    };
    startPlayback();
    let clock = 0;
    const followClock = () => {
      if (!video.current || video.current.paused || hold.current || leap.current) {
        clock = 0;
        return;
      }
      const ms = video.current.currentTime * 1000;
      head.current?.set(ms);
      setT(ms);
      clock = requestAnimationFrame(followClock);
    };
    const onPlayClock = () => {
      if (!clock) clock = requestAnimationFrame(followClock);
    };
    v.addEventListener('play', onPlayClock);
    const onReady = () => {
      if (Math.abs(v.currentTime - startMs / 1000) > 0.05) v.currentTime = startMs / 1000;
      setReadyFrame(true);
    };
    if (v.readyState >= 2) onReady();
    v.addEventListener('loadeddata', onReady);
    v.addEventListener('error', () => {
      api.preparePlaybackProxy(mediaId).then((proxy) => {
        const url = resolveLocalFileSrc(proxy);
        if (!url || !video.current) return;
        video.current.src = url;
        video.current.currentTime = startMs / 1000;
        video.current.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
      }).catch(() => setPlaying(false));
    });
    const play = () => {
      const el = video.current;
      if (!el) return;
      if (el.paused) el.play();
      else el.pause();
    };
    const jumpEv = (e: Event) => jump((e as CustomEvent<number>).detail);
    const closeEv = () => closePlayer();
    window.addEventListener('peekit-play', play);
    window.addEventListener('peekit-jump', jumpEv);
    window.addEventListener('peekit-close', closeEv);
    return () => {
      v.removeEventListener('timeupdate', on);
      v.removeEventListener('loadeddata', onReady);
      v.removeEventListener('play', onPlayClock);
      if (clock) cancelAnimationFrame(clock);
      window.removeEventListener('peekit-play', play);
      window.removeEventListener('peekit-jump', jumpEv);
      window.removeEventListener('peekit-close', closeEv);
    };
  }, [detail, startMs]);

  const src = detail ? resolveLocalFileSrc(detail.playbackUrl || detail.path) : null;
  const still = detail?.previewFrames?.reduce<{ atMs: number; path: string } | null>((best, frame) => {
    if (!best) return frame;
    return Math.abs(frame.atMs - t) < Math.abs(best.atMs - t) ? frame : best;
  }, null);
  const stillSrc = resolveLocalFileSrc(still?.path ?? detail?.thumbnailPath ?? null);
  const lines = tab === 'spoken' ? detail?.speechSegments ?? [] : detail?.screenTexts ?? [];
  const current = [...lines].reverse().find((l) => l.startMs <= t + 50);

  const closePlayer = () => {
    const app = document.getElementById('app');
    const slot = document.getElementById('slot');
    const search = document.getElementById('search');
    if (!app || !slot || !frame.current || !shade.current || !playerEl.current) {
      onClose();
      return;
    }
    const ar = detail?.width && detail?.height ? detail.width / detail.height : 16 / 9;
    const spring = openSpring((k) => {
      if (!frame.current || !shade.current || !playerEl.current) return;
      paintOpen({
        frame: frame.current,
        shade: shade.current,
        player: playerEl.current,
        search,
        from: fromRect.current,
        slot: slotRect(app, slot, ar),
        k,
        drag: 0,
        viewSearch: true,
      });
    });
    spring.set(openK.current);
    spring.to(0, {
      damp: 0.86,
      resp: 0.36,
      done: () => {
        const card = document.querySelector(`[data-id="${mediaId}"]`) as HTMLElement | null;
        if (card) anim(card, [{ transform: `${card.style.transform} scale(1.025,.97)` }, { transform: card.style.transform }], { duration: 380 });
        onClose();
      },
    });
  };

  return (
    <>
      <div id="shade" ref={shade} style={{ opacity: 0 }} />
      <div id="frame" ref={frame}>
        {stillSrc && !readyFrame ? (
          <img src={stillSrc} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : null}
        {detail?.type === 'image' ? (
          src ? <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : null
        ) : src ? (
          <video
            ref={video}
            src={src}
            style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#081335', opacity: readyFrame || !stillSrc ? 1 : 0 }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
          />
        ) : null}
        {detail?.type === 'image' && detail.screenTexts[0]?.bbox ? (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: `${detail.screenTexts[0].bbox.x}%`,
              top: `${detail.screenTexts[0].bbox.y}%`,
              width: `${detail.screenTexts[0].bbox.w}%`,
              height: `${detail.screenTexts[0].bbox.h}%`,
              boxShadow: '0 0 0 3px #FFD23F',
              borderRadius: 8,
            }}
          />
        ) : null}
      </div>
      <section id="player" role="dialog" aria-label="Player" ref={playerEl}>
        <div id="phead">
          <button className="round tap" id="close" aria-label="Back to search" onClick={closePlayer}>
            <Ico id="down" />
          </button>
          <h2>{detail?.name ?? ''}</h2>
        </div>
        <div id="slot" />
        <div id="ctl">
          <WaveTrack
            levels={detail?.audioLevels ?? []}
            t={t}
            duration={detail?.durationMs ?? 0}
            matches={[
              ...(detail?.speechSegments ?? []).map((l) => ({ atMs: l.startMs, kind: 'spoken' })),
              ...(detail?.screenTexts ?? []).map((l) => ({ atMs: l.startMs, kind: 'screen' })),
            ]}
            leapRef={leap}
            leanRef={lean}
            growRef={grow}
            ripples={ripples.current}
            onSeek={(ms, leapJump) => seek(ms, leapJump)}
            onHold={(held) => {
              hold.current = held;
            }}
          />
          <div id="keys">
            <div id="clock">
              {fmtMs(t)} <span>/ {fmtMs(detail?.durationMs ?? 0)}</span>
            </div>
            <div id="mid">
              <button className="round tap" id="prev" aria-label="Previous match" onClick={() => jump(-1)}>
                <Ico id="prv" />
              </button>
              <button
                className="btn y"
                id="play"
                aria-label={playing ? 'Pause' : 'Play'}
                onClick={() => {
                  const v = video.current;
                  if (!v) return;
                  if (v.paused) v.play();
                  else v.pause();
                }}
              >
                <Ico id={playing ? 'pa' : 'pl'} />
              </button>
              <button className="round tap" id="next" aria-label="Next match" onClick={() => jump(1)}>
                <Ico id="nxt" />
              </button>
            </div>
            <div id="acts">
              <button
                className="tap"
                id="copy"
                onClick={() => {
                  if (current) api.copyText(current.text).then(() => showToast('Line copied'));
                }}
              >
                <Ico id="cp" />
                <span>Copy</span>
              </button>
              <button
                className="tap"
                id="clip"
                onClick={async () => {
                  const path = await api.shareClip(mediaId, t);
                  showToast(`Clip saved`);
                  await api.revealInFileManager(path);
                }}
              >
                <Ico id="cut" />
                <span>Share clip</span>
              </button>
              <button className="tap" id="reveal" onClick={() => detail && api.revealInFileManager(detail.path)}>
                <Ico id="fold" />
                <span>{revealLabel()}</span>
              </button>
              <button
                className="tap"
                aria-label="Full screen"
                onClick={() => video.current?.requestFullscreen?.()}
              >
                <Ico id="full" />
              </button>
            </div>
          </div>
        </div>
        <div id="side">
          {detail?.type !== 'image' ? (
            <div className="seg" role="tablist" id="ptabs">
              <button role="tab" aria-selected={tab === 'spoken'} onClick={() => setTab('spoken')}>
                Spoken
              </button>
              <button role="tab" aria-selected={tab === 'screen'} onClick={() => setTab('screen')}>
                On screen
              </button>
            </div>
          ) : null}
          <div
            id="lines"
            onWheel={() => setFollow(false)}
            ref={(el) => {
              linesRef.current = el;
              if (!el || !follow) return;
              const now = el.querySelector('.now') as HTMLElement | null;
              if (!now) return;
              const y = Math.max(0, now.offsetTop - el.clientHeight * 0.42);
              if (!scroll.current) scroll.current = new Spring(el.scrollTop, (v) => {
                if (linesRef.current) linesRef.current.scrollTop = v;
              }, 1, 0.5);
              scroll.current.to(y);
            }}
          >
            {detail?.type === 'image' ? <p>Text found in this image</p> : null}
            {lines.length ? (
              lines.map((l) => (
                <button
                  key={l.id}
                  className={current?.id === l.id ? 'now' : ''}
                  onClick={() => {
                    seek(l.startMs, true);
                    setFollow(true);
                  }}
                >
                  {detail?.durationMs ? <small>{fmtMs(l.startMs)}</small> : null}
                  <span>
                    {(l.words?.length ? l.words : l.text.split(/\s+/).map((w) => ({ text: w, startMs: l.startMs, endMs: l.endMs }))).map((w, i) => (
                      <span
                        key={i}
                        className={`w${t >= w.startMs ? ' on' : ''}`}
                        dangerouslySetInnerHTML={{ __html: highlightHtml(w.text, term) }}
                      />
                    )).flatMap((node, i, all) => {
                      const next = (l.words?.length ? l.words : l.text.split(/\s+/).map((w) => ({ text: w })))[i + 1];
                      const glue = next && /^[.,!?;:]/.test(next.text);
                      return glue || i === all.length - 1 ? [node] : [node, <span key={`sp-${i}`}> </span>];
                    })}
                  </span>
                </button>
              ))
            ) : (
              <p>{tab === 'spoken' ? 'Nobody speaks in this video.' : 'No text appears in this video.'}</p>
            )}
          </div>
        </div>
        {!follow ? (
          <button className="btn y" id="follow" onClick={() => setFollow(true)}>
            Back to now
          </button>
        ) : null}
      </section>
    </>
  );

  function seek(ms: number, leapJump = false) {
    const duration = detail?.durationMs ?? 0;
    const next = clamp(ms, 0, duration || ms);
    const a = t;
    const track = document.getElementById('track');
    const far = duration ? (Math.abs(next - a) / duration) * (track?.clientWidth || 0) : 0;
    if (video.current) video.current.currentTime = next / 1000;
    if (!head.current) {
      head.current = new Spring(a, (v) => setT(v), 1, 0.28);
    }
    if (leapJump && far > 14 && !calmMotion()) {
      leap.current = { a, b: next, h: leapHeight(far), flip: far > 110 ? Math.sign(next - a) : 0 };
      head.current.v = 0;
      head.current.to(next, {
        damp: 1,
        resp: leapResponse(far),
        done: () => {
          leap.current = null;
          lean.current = 0;
          ripples.current.push({ t: next, p: 1.2, at: performance.now() });
          setT(next);
        },
      });
    } else {
      leap.current = null;
      head.current.to(next, { damp: 1, resp: 0.28 });
    }
  }

  function jump(dir: number) {
    const times = lines.map((l) => l.startMs).sort((a, b) => a - b);
    if (!times.length) return;
    const n = dir > 0 ? times.find((x) => x > t + 600) ?? times[0] : [...times].reverse().find((x) => x < t - 600) ?? times[times.length - 1];
    seek(n, true);
  }
}

function WaveTrack({
  levels,
  t,
  duration,
  matches,
  leapRef,
  leanRef,
  growRef,
  ripples,
  onSeek,
  onHold,
}: {
  levels: number[];
  t: number;
  duration: number;
  matches: WaveMatch[];
  leapRef: { current: Leap | null };
  leanRef: { current: number };
  growRef: { current: number };
  ripples: Ripple[];
  onSeek: (ms: number, leapJump?: boolean) => void;
  onHold: (held: boolean) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const phd = useRef<HTMLDivElement>(null);
  const pipHost = useRef<HTMLElement | null>(null);
  const blip = useRef<BlipHandle | null>(null);
  const drag = useRef<number | null>(null);
  const lastX = useRef(0);

  useEffect(() => {
    if (pipHost.current && !blip.current) blip.current = mountBlip(pipHost.current);
  }, []);

  useEffect(() => {
    let frame = 0;
    const draw = () => {
      const c = canvas.current;
      if (!c) return;
      const w = c.clientWidth;
      const h = c.clientHeight;
      const d = Math.min(2, devicePixelRatio || 1);
      c.width = Math.round(w * d);
      c.height = Math.round(h * d);
      const g = c.getContext('2d');
      if (!g) return;
      g.setTransform(d, 0, 0, d, 0, 0);
      g.clearRect(0, 0, w, h);
      const n = Math.max(1, Math.floor(w / 7));
      const px = duration ? (t / duration) * w : 0;
      const now = performance.now();
      const liveRipples = ripples.filter((r) => now - r.at < 1500);
      ripples.splice(0, ripples.length, ...liveRipples);
      if (!levels.length) {
        g.strokeStyle = '#4A5C9F';
        g.beginPath();
        g.moveTo(0, h / 2);
        g.lineTo(w, h / 2);
        g.stroke();
      } else {
        const peak = Math.max(0.0001, ...levels);
        for (let j = 0; j < n; j++) {
          const x = ((j + 0.5) * w) / n;
          if (matches.some((m) => Math.abs((duration ? (m.atMs / duration) * w : 0) - x) < 6)) continue;
          const lv = (levels[Math.floor((j / n) * levels.length)] ?? 0) / peak;
          const near = Math.exp(-(((x - px) / 34) ** 2));
          const up = growAt(growRef.current, x, px, w);
          const wave = rippleBoost(ripples, x, duration, w, now);
          const bh = Math.max(5, Math.min(1, lv * 0.62 + near * 0.3 + wave * 0.5) * h * up);
          g.fillStyle = x <= px ? '#fff' : '#4A5C9F';
          g.fillRect(x - 1.75, h / 2 - bh / 2, 3.5, bh);
        }
      }
      for (const m of matches) {
        const x = clamp(duration ? (m.atMs / duration) * w : 0, 4, w - 4);
        const up = growAt(growRef.current, x, px, w);
        const wave = rippleBoost(ripples, x, duration, w, now);
        const bh = Math.max(7, h * 0.94 * up);
        g.fillStyle = matchColor(m.kind);
        g.fillRect(x - (3.5 + wave * 1.5), h / 2 - bh / 2, 7 + wave * 3, bh);
      }
      if (phd.current) phd.current.style.transform = `translateX(${clamp(px, 2, w - 2)}px)`;
      if (pipHost.current) {
        const pose = leapPose(leapRef.current, t, leanRef.current);
        pipHost.current.style.transformOrigin = leapRef.current ? '50% 48%' : '50% 100%';
        pipHost.current.style.transform = `translateY(${pose.y}px) rotate(${pose.r}deg)`;
      }
      if (liveRipples.length || leapRef.current || growRef.current < 0.999) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [levels, t, duration, matches, leapRef, leanRef, growRef, ripples]);

  const at = (e: { clientX: number }, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const k = clamp((e.clientX - r.left) / r.width, 0, 1);
    let ms = k * duration;
    const hit = matches.find((m) => Math.abs((duration ? m.atMs / duration : 0) - k) * r.width < 8);
    if (hit) ms = hit.atMs;
    return ms;
  };

  return (
    <div
      id="track"
      role="slider"
      tabIndex={0}
      aria-label="Position in the video"
      aria-valuemin={0}
      aria-valuemax={duration}
      aria-valuenow={Math.round(t)}
      aria-valuetext={fmtMs(t)}
      onPointerDown={(e) => {
        drag.current = e.pointerId;
        lastX.current = e.clientX;
        onHold(true);
        e.currentTarget.setPointerCapture(e.pointerId);
        blip.current?.mood('look');
        onSeek(at(e, e.currentTarget));
      }}
      onPointerMove={(e) => {
        if (drag.current !== e.pointerId) return;
        const ms = at(e, e.currentTarget);
        if (matches.some((m) => m.atMs === ms) && ms !== t) {
          ripples.push({ t: ms, p: 0.8, at: performance.now() });
          blip.current?.nod();
        }
        leanRef.current = clamp((lastX.current - e.clientX) * 2, -22, 22);
        lastX.current = e.clientX;
        onSeek(ms);
      }}
      onPointerUp={(e) => {
        if (drag.current !== e.pointerId) return;
        drag.current = null;
        onHold(false);
        leanRef.current = 0;
        blip.current?.mood('idle').ahead();
      }}
      onPointerCancel={() => {
        drag.current = null;
        onHold(false);
        leanRef.current = 0;
      }}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowRight' ? 5000 : e.key === 'ArrowLeft' ? -5000 : 0;
        if (!step) return;
        e.preventDefault();
        onSeek(t + step);
      }}
    >
      <canvas ref={canvas} />
      <div id="phd" ref={phd}>
        <i id="pip" ref={pipHost} />
      </div>
    </div>
  );
}

function MatchCount({ hits, files }: { hits: number; files: number }) {
  const hitRef = useRef<HTMLSpanElement>(null);
  const fileRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (hitRef.current) numRoll(hitRef.current, hits);
    if (fileRef.current) numRoll(fileRef.current, files);
  }, [hits, files]);
  return (
    <>
      <span className="n" ref={hitRef}>
        {hits}
      </span>{' '}
      {hits === 1 ? 'match' : 'matches'} in{' '}
      <span className="n" ref={fileRef}>
        {files}
      </span>{' '}
      {files === 1 ? 'file' : 'files'}
    </>
  );
}

function drawSkimWave(
  canvas: HTMLCanvasElement | null,
  at: number,
  durationMs: number,
  levels: number[],
  hits: { startMs: number; kind: string }[],
) {
  if (!canvas) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  const d = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * d);
  canvas.height = Math.round(h * d);
  const g = canvas.getContext('2d');
  if (!g) return;
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, w, h);
  const x = durationMs ? (at / durationMs) * w : 0;
  if (!levels.length) {
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.fillRect(0, h / 2 - 1, w, 2);
  } else {
    const peak = Math.max(...levels, 0.001);
    const n = Math.max(1, Math.floor(w / 6));
    for (let j = 0; j < n; j++) {
      const bx = (j + 0.5) * (w / n);
      const lv = levels[Math.min(levels.length - 1, Math.floor((j / n) * levels.length))] / peak;
      const near = Math.exp(-(((bx - x) / 30) ** 2));
      const bh = Math.min(1, lv * 0.55 + near * 0.45) * h;
      g.fillStyle = bx < x ? '#fff' : 'rgba(255,255,255,.55)';
      g.fillRect(bx - 1.75, h / 2 - bh / 2, 3.5, bh);
    }
  }
  for (const m of hits) {
    const mx = clamp((m.startMs / Math.max(1, durationMs)) * w, 4, w - 4);
    g.fillStyle = matchColor(m.kind);
    g.fillRect(mx - 2.5, h * 0.04, 5, h * 0.92);
  }
}

function burstReady(x: number, y: number) {
  if (calmMotion()) return;
  const app = document.getElementById('app');
  if (!app) return;
  const colors = ['#1F4BFF', '#FFD23F', '#FF7A59', '#8FE0C0'];
  for (let i = 0; i < 34; i++) {
    const b = document.createElement('i');
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
    const v = 180 + Math.random() * 300;
    const h = 12 + Math.random() * 30;
    const r = Math.random() * 720 - 360;
    const frames: Keyframe[] = [];
    b.className = 'bit';
    b.style.cssText = `left:${x}px;top:${y}px;height:${h}px;background:${colors[i % 4]}`;
    app.append(b);
    for (let s = 0; s <= 12; s++) {
      const t = (s / 12) * 1.5;
      frames.push({
        transform: `translate(${Math.cos(a) * v * t}px,${Math.sin(a) * v * t + 420 * t * t}px) rotate(${r * t}deg)`,
        opacity: s > 9 ? (12 - s) / 3 : 1,
      });
    }
    const played = b.animate(frames, { duration: 1500, fill: 'forwards' });
    played.onfinish = () => b.remove();
  }
}

function ReadyCount({ n }: { n: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (ref.current) numRoll(ref.current, n);
  }, [n]);
  return (
    <span className="n" ref={ref}>
      {n}
    </span>
  );
}

function LibraryJob({
  job,
  onRefresh,
}: {
  job: QueueSummary['jobs'][number];
  onRefresh: () => Promise<void>;
}) {
  const tick = useRef<HTMLSpanElement>(null);
  const seen = useRef(job.status);
  const src = resolveLocalFileSrc(job.thumbnailPath);
  const p = Math.max(0, Math.min(1, (job.progressPercent || 0) / 100));
  useEffect(() => {
    const el = tick.current;
    if (!el) return;
    if (job.status !== 'DONE') {
      el.style.transform = 'scale(0)';
      seen.current = job.status;
      return;
    }
    if (seen.current === 'DONE' || calmMotion()) {
      el.style.transform = 'scale(1)';
      seen.current = 'DONE';
      return;
    }
    seen.current = 'DONE';
    const pop = new Spring(0, (v) => {
      el.style.transform = `scale(${v})`;
    }, 0.55, 0.38);
    pop.to(1);
  }, [job.status]);
  return (
    <div className={`job${job.status === 'RUNNING' ? ' run' : ''}`}>
      <div className="shot">
        {src ? <img className="g" src={src} alt="" /> : null}
        {src ? <img className="c" src={src} alt="" style={{ clipPath: `inset(0 ${100 - p * 100}% 0 0)` }} /> : null}
        <span className="ln" style={{ left: `${p * 100}%` }} />
        {job.status === 'DONE' ? (
          <span className="ok" ref={tick}>
            <Ico id="ok" />
          </span>
        ) : null}
      </div>
      <b>{job.name}</b>
      <small>
        {job.status === 'DONE'
          ? 'Ready to search'
          : job.status === 'FAILED'
            ? `${humanizeErrorCode(job.errorCode)}. ${job.errorMessage || 'Retry when you are ready.'}`
            : job.status === 'RUNNING'
              ? `Listening, ${fmtMs(job.positionMs)} of ${fmtMs(job.durationMs)}`
              : job.status === 'PAUSED'
                ? `Paused at ${fmtMs(job.positionMs)} of ${fmtMs(job.durationMs)}`
                : `${fmtMs(job.durationMs)} long`}
      </small>
      {job.status === 'FAILED' ? (
        <button className="tap" onClick={() => api.retryJob(job.id).then(onRefresh)}>
          Retry
        </button>
      ) : null}
      {job.status === 'WAITING' ? (
        <button className="tap" onClick={() => api.skipJob(job.id).then(onRefresh)}>
          Skip
        </button>
      ) : null}
    </div>
  );
}

function LibraryPips({ total, ready }: { total: number; ready: number }) {
  const prev = useRef(ready);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bars = host.current?.querySelectorAll('b');
    if (!bars) return;
    bars.forEach((b, i) => {
      const el = b as HTMLElement;
      el.style.transform = `scaleY(${i < ready ? 1 : 0})`;
      if (i === ready - 1 && ready > prev.current) {
        anim(el, [{ transform: 'scaleY(0.2)' }, { transform: 'scaleY(1.18)' }, { transform: 'scaleY(1)' }], { duration: 420 });
      }
    });
    prev.current = ready;
  }, [ready, total]);
  return (
    <div id="pips" aria-hidden="true" ref={host}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} style={{ height: `${34 + ((i * 17) % 40)}%` }}>
          <b style={{ transform: `scaleY(${i < ready ? 1 : 0})` }} />
        </i>
      ))}
    </div>
  );
}

function UnlockSheet({
  licence,
  onClose,
  onActivated,
  showToast,
}: {
  licence: LicenceState | null;
  onClose: () => void;
  onActivated: () => Promise<void>;
  showToast: (m: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const dim = useRef<HTMLDivElement>(null);
  const fan = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const blip = host.current ? mountBlip(host.current).mood('idle') : null;
    const Sheet = new Spring(1, (v) => {
      if (sheet.current) sheet.current.style.transform = `translateY(${v * 100}%)`;
      if (dim.current) dim.current.style.opacity = String(clamp(1 - v, 0, 1));
    }, 0.86, 0.36);
    const Fan = new Spring(0, (v) => {
      fan.current?.querySelectorAll('img').forEach((img, i) => {
        const s = i - 1;
        (img as HTMLElement).style.transform = `translate(${s * v * 104}px,${Math.abs(s) * v * 16 - (1 - v) * -30}px) rotate(${s * v * 11}deg) scale(${0.7 + 0.3 * v})`;
        (img as HTMLElement).style.filter = `grayscale(${clamp(1 - v, 0, 1)})`;
      });
    }, 0.58, 0.5);
    Sheet.set(1);
    Fan.set(0);
    Sheet.to(0);
    Fan.to(1, { wait: 0.2 });
    const hop = window.setTimeout(() => blip?.mood('happy').hop(0.6), 330);
    const el = sheet.current;
    if (!el) return () => clearTimeout(hop);
    let id: number | null = null;
    let y0 = 0;
    let velocity = 0;
    let lastY = 0;
    let lastT = 0;
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('button,input')) return;
      id = e.pointerId;
      y0 = e.clientY - Sheet.x * el.offsetHeight;
      lastY = e.clientY;
      lastT = e.timeStamp;
      velocity = 0;
      el.setPointerCapture(id);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const h = el.offsetHeight || 1;
      const d = (e.clientY - y0) / h;
      const dt = Math.max(1, e.timeStamp - lastT);
      velocity = velocity * 0.6 + ((e.clientY - lastY) / dt) * 1000 / h * 0.4;
      lastY = e.clientY;
      lastT = e.timeStamp;
      Sheet.set(d < 0 ? d * 0.18 : d);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      if (sheetShouldClose(Sheet.x, velocity)) Sheet.to(1, { v: velocity, damp: 1, done: () => closeRef.current() });
      else Sheet.to(0, { v: velocity, damp: 0.82 });
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      clearTimeout(hop);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, []);
  const price = licence?.priceLabel || licenceConfig.priceLabel;
  const canBuy = !!licence?.checkoutConfigured;
  return (
    <>
      <div id="dim" ref={dim} style={{ opacity: 0 }} onClick={onClose} />
      <section id="sheet" role="dialog" aria-labelledby="sh" ref={sheet}>
        <div className="grab" />
        <div id="fan" aria-hidden="true" ref={fan}>
          <img src={paintArt} alt="" />
          <img src={pastaArt} alt="" />
          <img src={routerArt} alt="" />
        </div>
        <div id="sblip" ref={host} />
        <h2 id="sh">Search all your videos</h2>
        <p>Your images and 20 latest videos stay free. Unlock every older video with one payment. No subscription.</p>
        <button
          className="btn y"
          id="buy"
          disabled={!canBuy}
          onClick={() => {
            if (canBuy) api.openExternalUrl(licenceConfig.checkoutUrl);
          }}
        >
          Unlock for {price}
        </button>
        <LicenceForm licence={licence} onDone={onActivated} showToast={showToast} />
        <button className="plain" id="later" onClick={onClose}>
          Not now
        </button>
      </section>
    </>
  );
}

function QuickPanel({ onClose, onOpen }: { onClose: () => void; onOpen: (id: string, at: number) => void }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<SearchResponse | null>(null);
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (!q.trim()) {
        setRows(null);
        return;
      }
      api.search(q, 'all', Date.now()).then(setRows);
    }, 100);
    return () => clearTimeout(t);
  }, [q]);
  const hits = rows?.groups.flatMap((g) => g.hits.map((h) => ({ g, h }))).slice(0, 8) ?? [];
  return (
    <>
      <div id="dim" style={{ opacity: 1 }} onClick={onClose} />
      <section id="quick" role="dialog" aria-label="Quick search">
        <label htmlFor="qq">
          <input
            id="qq"
            autoFocus
            autoComplete="off"
            placeholder="What did you see or hear?"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setI(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setI((v) => clamp(v + 1, 0, Math.max(0, hits.length - 1)));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setI((v) => clamp(v - 1, 0, Math.max(0, hits.length - 1)));
              }
              if (e.key === 'Enter' && hits[i]) onOpen(hits[i].g.mediaId, hits[i].h.startMs);
              if (e.key === 'Escape') onClose();
            }}
          />
        </label>
        <div id="ql" role="listbox" aria-label="Matches">
          {hits.length
            ? hits.map((r, idx) => (
                <button
                  key={r.h.id}
                  role="option"
                  aria-selected={idx === i}
                  onClick={() => onOpen(r.g.mediaId, r.h.startMs)}
                >
                  {resolveLocalFileSrc(r.g.thumbnailPath) ? (
                    <img src={resolveLocalFileSrc(r.g.thumbnailPath)!} alt="" />
                  ) : (
                    <span />
                  )}
                  <span>
                    <span dangerouslySetInnerHTML={{ __html: highlightHtml(r.h.text, q) }} />
                    <small>{r.g.name}</small>
                  </span>
                  <em>{r.g.durationMs ? fmtMs(r.h.startMs) : 'Image'}</em>
                </button>
              ))
            : (
              <p>{q ? 'No matches yet. Try another word.' : 'Type a word. Press Enter to open that second.'}</p>
            )}
        </div>
      </section>
    </>
  );
}

function welcomeLevel(j: number) {
  // Same drawing formula as the prototype welcome wave. This is not a user's recording.
  const len = 756;
  return 0.16 + 0.7 * Math.abs(Math.sin(j * 1.7 + len) * Math.cos(j * 0.43)) * (0.55 + 0.45 * Math.sin(j * 0.11 + len) ** 2);
}

function drawWelcomeWave(canvas: HTMLCanvasElement | null, progress: number) {
  if (!canvas) return;
  const d = Math.min(2, devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
  }
  const g = canvas.getContext('2d');
  if (!g) return;
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, w, h);
  const n = Math.max(1, Math.floor(w / 9));
  for (let j = 0; j < n; j++) {
    const p = (j + 0.5) / n;
    const mark = j === Math.round(0.68 * n - 0.5);
    const bh = mark ? h : Math.max(6, welcomeLevel(j) * h * 0.8);
    const bw = mark ? 8 : 4.5;
    g.fillStyle = mark ? '#FFD23F' : p <= progress ? '#fff' : '#7F9CFF';
    g.fillRect(p * w - bw / 2, h / 2 - bh / 2, bw, bh);
  }
}

function Welcome({ onBegin }: { onBegin: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const wel = useRef<HTMLElement>(null);
  const pic = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLDivElement>(null);
  const wave = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const beginRef = useRef(onBegin);
  beginRef.current = onBegin;
  useEffect(() => {
    const blip = host.current ? mountBlip(host.current) : null;
    blip?.mood('look').ahead();
    const layout = () => {
      const s = stage.current;
      const p = pic.current;
      if (!s || !p) return { x: 0, w: 640, wy: 400, wh: 52 };
      const w = s.clientWidth;
      const h = s.clientHeight;
      const pw = Math.min(w - 80, (h - 236) * (16 / 9), 760);
      const ph = pw * (9 / 16);
      const x = (w - pw) / 2;
      const y = Math.max(20, (h - ph - 226) / 2);
      Object.assign(p.style, { left: `${x}px`, top: `${y}px`, width: `${pw}px`, height: `${ph}px`, marginLeft: '0' });
      const wy = y + ph + 112;
      if (wave.current) Object.assign(wave.current.style, { left: `${x}px`, top: `${wy}px`, width: `${pw}px`, height: '52px' });
      return { x, w: pw, wy, wh: 52 };
    };
    let g = layout();
    let progress = 0;
    let wordScale = 0;
    const paint = () => {
      const color = pic.current?.querySelector('.c') as HTMLElement | null;
      if (color) color.style.clipPath = `inset(0 ${100 - (progress / 0.68) * 100}% 0 0)`;
      const hop = Math.abs(Math.sin((progress / 0.68) * Math.PI * 4)) * 34;
      if (host.current) {
        host.current.style.transform = `translate(${g.x + progress * g.w - 44}px,${g.wy - 104 - hop}px) rotate(${clamp(Wk.v * 7, -9, 9)}deg)`;
      }
      if (word.current) {
        word.current.style.transform = `translate(${g.x + 0.68 * g.w}px,${g.wy + g.wh + 4}px) translateX(-50%) scale(${wordScale})`;
      }
      drawWelcomeWave(wave.current, progress);
    };
    const Wk = new Spring(0, (k) => {
      progress = k;
      paint();
    }, 1, 1.5);
    const Wy = new Spring(0, (v) => {
      wordScale = Math.max(0, v);
      paint();
    }, 0.6, 0.4);
    const Wo = new Spring(0, (v) => {
      const el = wel.current;
      if (!el) return;
      const k = clamp(1 - v, 0, 1);
      if (k < 0.002) {
        el.style.maskImage = '';
        el.style.webkitMaskImage = '';
        return;
      }
      const width = el.clientWidth;
      const height = el.clientHeight;
      const R = k * k * Math.hypot(width, height) * 1.05;
      const mask = `radial-gradient(circle at ${width / 2}px ${height * 0.42}px, transparent ${R}px, #000 ${R + 1.5}px)`;
      el.style.maskImage = mask;
      el.style.webkitMaskImage = mask;
    }, 1, 0.75);
    Wo.set(0);
    Wk.set(0);
    Wy.set(0);
    paint();
    if (calmMotion()) {
      Wo.set(1);
      Wk.set(0.68);
      Wy.set(1);
      blip?.mood('happy');
    } else {
      Wo.to(1, { resp: 0.55 });
    }
    const t = window.setTimeout(() => {
      if (calmMotion()) return;
      Wk.to(0.68, {
        done: () => {
          blip?.mood('happy').hop(0.6);
          Wy.to(1);
        },
      });
    }, 350);
    const ro = new ResizeObserver(() => {
      g = layout();
      paint();
    });
    if (stage.current) ro.observe(stage.current);
    (wel.current as HTMLElement & { leave?: () => void }).leave = () => {
      clearTimeout(t);
      blip?.mood('happy');
      if (calmMotion()) {
        beginRef.current();
        return;
      }
      Wo.to(0, { resp: 1, done: () => beginRef.current() });
    };
    return () => {
      clearTimeout(t);
      ro.disconnect();
    };
  }, []);
  return (
    <section id="welcome" role="dialog" aria-label="Welcome" ref={wel}>
      <div id="wstage" ref={stage}>
        <div id="wpic" ref={pic}>
          <img className="g" src={callArt} alt="" />
          <img className="c" src={callArt} alt="" />
        </div>
        <canvas id="wwave" ref={wave} />
        <div id="wblip" ref={host} />
        <div id="wword" ref={word}>
          deposit
        </div>
      </div>
      <div id="wtext">
        <h1>Find the moment</h1>
        <p>Type a word. Go straight to the second it was said or shown.</p>
        <button
          className="btn y"
          id="begin"
          onClick={() => {
            const el = wel.current as (HTMLElement & { leave?: () => void }) | null;
            if (el?.leave) el.leave();
            else onBegin();
          }}
        >
          Choose folders
        </button>
        <small>
          <Ico id="lock" />
          Your files never leave this device
        </small>
      </div>
    </section>
  );
}

function LicencesDialog({ onClose }: { onClose: () => void }) {
  return (
    <dialog className="licences" open>
      <h2>Open-source licences</h2>
      <p>Peekit uses React, Tauri, whisper.cpp, PP-OCR, ONNX Runtime, SQLite, FFmpeg (LGPL) and Figtree. Full list is in LICENSES.md, shipped with the app.</p>
      <button className="btn" onClick={onClose}>
        Close
      </button>
    </dialog>
  );
}

function SpeedCheck({ onClose }: { onClose: () => void }) {
  const [out, setOut] = useState('');
  return (
    <div className="speed">
      <h1>Speed check</h1>
      <p>Pick a video. Peekit runs both speech models and reports measured time.</p>
      <button
        className="btn"
        onClick={async () => {
          const path = await api.pickVideoDialog();
          if (!path) return;
          const rows = await api.runSpeedCheck(path);
          setOut(JSON.stringify(rows, null, 2));
        }}
      >
        Choose a video
      </button>
      <pre>{out}</pre>
      <button onClick={onClose}>Close</button>
    </div>
  );
}

void lerp;
void SOFT;
void isTauriRuntime;
