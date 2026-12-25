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
import { anim, clamp, fmtMs, lerp, numRoll, Spring, SOFT } from './motion/spring';
import { bindCard, layoutWall, peekaboo } from './motion/wall';
import { bindSeg, measureGeom, placeSearch, type SearchGeom } from './motion/place';
import { openSpring, paintOpen, relRect, slotRect } from './motion/playerMotion';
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
        else if (player) setPlayer(null);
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
    const ro = new ResizeObserver(run);
    if (appRef.current) ro.observe(appRef.current);
    return () => ro.disconnect();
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
              {results.totalHits} {results.totalHits === 1 ? 'match' : 'matches'} in {results.totalFiles}{' '}
              {results.totalFiles === 1 ? 'file' : 'files'}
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
            onClose={() => setPlayer(null)}
            showToast={showToast}
          />
        ) : null}

        {unlock ? (
          <UnlockSheet
            licence={licence}
            onClose={() => setUnlock(false)}
            onActivated={async () => {
              setLicence(await api.getLicenceState());
              setUnlock(false);
            }}
            showToast={showToast}
          />
        ) : null}

        {quick ? (
          <QuickPanel
            onClose={() => setQuick(false)}
            onOpen={(id, at) => {
              setQuick(false);
              setView('search');
              openPlayer(id, at, null);
            }}
          />
        ) : null}

        {welcome ? (
          <Welcome
            onBegin={async () => {
              await api.completeOnboarding();
              setWelcome(false);
              setView('library');
            }}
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
  const frames = useRef<{ atMs: number; path: string }[] | null>(null);
  const [skim, setSkim] = useState<{ at: number; src: string | null } | null>(null);
  const src = resolveLocalFileSrc(card.thumbnailPath);
  const times = hits?.length ? hits : [{ startMs: card.atMs, text: card.snippet, kind: card.kind }];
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
          }
          const nearest = (frames.current ?? []).reduce<{ atMs: number; path: string } | null>((best, f) => {
            if (!best) return f;
            return Math.abs(f.atMs - at) < Math.abs(best.atMs - at) ? f : best;
          }, null);
          setSkim({ at, src: resolveLocalFileSrc(nearest?.path ?? card.thumbnailPath) });
        }}
        onPointerLeave={() => setSkim(null)}
      >
        {src ? <img ref={img} src={skim?.src || src} alt="" draggable={false} /> : <span className="empty-note">Preparing picture</span>}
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
}: {
  queue: QueueSummary | null;
  folders: FolderItem[];
  home: HomeData | null;
  onRefresh: () => Promise<void>;
  onUnlock: () => void;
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

  return (
    <div className="page">
      <div id="status">
        <div id="lblip" ref={host} />
        <div>
          <h1>
            {shownTotal
              ? `${ready} of your ${shownTotal} latest videos are ready`
              : 'No videos yet'}
          </h1>
          <p>
            {queue?.pauseReason === 'BATTERY'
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
            <div id="pips" aria-hidden="true">
              {Array.from({ length: shownTotal }, (_, i) => (
                <i key={i} style={{ height: `${34 + ((i * 17) % 40)}%` }}>
                  <b style={{ transform: `scaleY(${i < ready ? 1 : 0})` }} />
                </i>
              ))}
            </div>
          ) : null}
        </div>
        <button
          className="btn y"
          id="run"
          onClick={async () => {
            if (queue?.isRunning) await api.pauseProcessing();
            else await api.startProcessing(true);
            await onRefresh();
          }}
        >
          {queue?.isRunning ? 'Pause' : 'Process now'}
        </button>
      </div>

      {queue?.workerStatus && queue.workerStatus !== 'OK' ? (
        <div className="banner">The helper process stopped. Peekit is still open. Failed files can be retried.</div>
      ) : null}

      <h2>Up next</h2>
      <div id="queue">
        {jobs.filter((j) => j.status !== 'DONE').slice(0, 60).map((j) => {
          const src = resolveLocalFileSrc(j.thumbnailPath);
          const p = Math.max(0, Math.min(1, (j.progressPercent || 0) / 100));
          return (
            <div className={`job${j.status === 'RUNNING' ? ' run' : ''}`} key={j.id}>
              <div className="shot">
                {src ? <img className="g" src={src} alt="" /> : null}
                {src ? <img className="c" src={src} alt="" style={{ clipPath: `inset(0 ${100 - p * 100}% 0 0)` }} /> : null}
                <span className="ln" style={{ left: `${p * 100}%` }} />
                {j.status === 'DONE' ? (
                  <span className="ok" style={{ transform: 'scale(1)' }}>
                    <Ico id="ok" />
                  </span>
                ) : null}
              </div>
              <b>{j.name}</b>
              <small>
                {j.status === 'DONE'
                  ? 'Ready to search'
                  : j.status === 'FAILED'
                    ? `${humanizeErrorCode(j.errorCode)}. ${j.errorMessage || 'Retry when you are ready.'}`
                    : j.status === 'RUNNING'
                      ? `Listening, ${fmtMs(j.positionMs)} of ${fmtMs(j.durationMs)}`
                      : j.status === 'PAUSED'
                        ? `Paused at ${fmtMs(j.positionMs)} of ${fmtMs(j.durationMs)}`
                        : `${fmtMs(j.durationMs)} long`}
              </small>
              {j.status === 'FAILED' ? (
                <button className="tap" onClick={() => api.retryJob(j.id).then(onRefresh)}>
                  Retry
                </button>
              ) : null}
              {j.status === 'WAITING' ? (
                <button className="tap" onClick={() => api.skipJob(j.id).then(onRefresh)}>
                  Skip
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      {!jobs.filter((j) => j.status !== 'DONE').length ? (
        <p className="empty-note">{jobs.length ? 'Nothing is waiting.' : 'Nothing is waiting. Add a folder to begin.'}</p>
      ) : null}

      <h2>Folders</h2>
      <div className="list" id="folders">
        {folders.map((f) => (
          <label key={f.id}>
            {f.thumbnailPath && resolveLocalFileSrc(f.thumbnailPath) ? (
              <img src={resolveLocalFileSrc(f.thumbnailPath)!} alt="" />
            ) : (
              <span style={{ width: 72 }} />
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
    const onResize = () => paint(openK.current);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [mediaId, detail]);

  useEffect(() => {
    const v = video.current;
    if (!v || !detail) return;
    const on = () => setT(v.currentTime * 1000);
    v.addEventListener('timeupdate', on);
    v.currentTime = startMs / 1000;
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
    const onReady = () => setReadyFrame(true);
    v.addEventListener('loadeddata', onReady);
    const play = () => {
      const el = video.current;
      if (!el) return;
      if (el.paused) el.play();
      else el.pause();
    };
    const jumpEv = (e: Event) => jump((e as CustomEvent<number>).detail);
    window.addEventListener('peekit-play', play);
    window.addEventListener('peekit-jump', jumpEv);
    return () => {
      v.removeEventListener('timeupdate', on);
      v.removeEventListener('loadeddata', onReady);
      window.removeEventListener('peekit-play', play);
      window.removeEventListener('peekit-jump', jumpEv);
    };
  }, [detail, startMs]);

  const src = detail ? resolveLocalFileSrc(detail.playbackUrl || detail.path) : null;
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
    spring.to(0, { damp: 0.86, resp: 0.36, done: onClose });
  };

  return (
    <>
      <div id="shade" ref={shade} style={{ opacity: 0 }} />
      <div id="frame" ref={frame}>
        {detail?.thumbnailPath && resolveLocalFileSrc(detail.thumbnailPath) && !readyFrame ? (
          <img src={resolveLocalFileSrc(detail.thumbnailPath)!} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : null}
        {detail?.type === 'image' ? (
          src ? <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : null
        ) : src ? (
          <video
            ref={video}
            src={src}
            style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#081335', opacity: readyFrame || !detail?.thumbnailPath ? 1 : 0 }}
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
          <WaveTrack levels={detail?.audioLevels ?? []} t={t} duration={detail?.durationMs ?? 0} onSeek={(ms) => {
            if (video.current) video.current.currentTime = ms / 1000;
            setT(ms);
          }} />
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
              if (!el || !follow) return;
              const now = el.querySelector('.now') as HTMLElement | null;
              if (now) el.scrollTop = Math.max(0, now.offsetTop - el.clientHeight * 0.42);
            }}
          >
            {detail?.type === 'image' ? <p>Text found in this image</p> : null}
            {lines.length ? (
              lines.map((l) => (
                <button
                  key={l.id}
                  className={current?.id === l.id ? 'now' : ''}
                  onClick={() => {
                    if (video.current) video.current.currentTime = l.startMs / 1000;
                    setT(l.startMs);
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
                    ))}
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

  function jump(dir: number) {
    const times = lines.map((l) => l.startMs).sort((a, b) => a - b);
    if (!times.length) return;
    const n = dir > 0 ? times.find((x) => x > t + 600) ?? times[0] : [...times].reverse().find((x) => x < t - 600) ?? times[times.length - 1];
    if (video.current) video.current.currentTime = n / 1000;
    setT(n);
  }
}

function WaveTrack({
  levels,
  t,
  duration,
  onSeek,
}: {
  levels: number[];
  t: number;
  duration: number;
  onSeek: (ms: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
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
    if (!levels.length) {
      g.strokeStyle = '#4A5C9F';
      g.beginPath();
      g.moveTo(0, h / 2);
      g.lineTo(w, h / 2);
      g.stroke();
    } else {
      for (let j = 0; j < n; j++) {
        const x = ((j + 0.5) * w) / n;
        const lv = levels[Math.floor((j / n) * levels.length)] ?? 0.2;
        g.fillStyle = x <= px ? '#fff' : '#4A5C9F';
        const bh = Math.max(5, lv * h);
        g.fillRect(x - 1.75, h / 2 - bh / 2, 3.5, bh);
      }
    }
    g.fillStyle = '#FFD23F';
    g.fillRect(clamp(px, 2, w - 2) - 2, 0, 4, h);
  }, [levels, t, duration]);
  return (
    <div
      id="track"
      role="slider"
      tabIndex={0}
      aria-label="Position in the video"
      onPointerDown={(e) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        onSeek(clamp((e.clientX - r.left) / r.width, 0, 1) * duration);
      }}
    >
      <canvas ref={canvas} />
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
  useEffect(() => {
    if (host.current) mountBlip(host.current).mood('happy').hop(0.6);
    const Sheet = new Spring(1, (v) => {
      if (sheet.current) sheet.current.style.transform = `translateY(${v * 100}%)`;
      if (dim.current) dim.current.style.opacity = String(clamp(1 - v, 0, 1));
    }, 0.86, 0.36);
    Sheet.set(1);
    Sheet.to(0);
    const el = sheet.current;
    if (!el) return;
    let id: number | null = null;
    let y0 = 0;
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('button,input')) return;
      id = e.pointerId;
      y0 = e.clientY - Sheet.x * el.offsetHeight;
      el.setPointerCapture(id);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const d = (e.clientY - y0) / el.offsetHeight;
      Sheet.set(d < 0 ? d * 0.18 : d);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      if (Sheet.x > 0.35) Sheet.to(1, { damp: 1, done: onClose });
      else Sheet.to(0, { damp: 0.82 });
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
    };
  }, [onClose]);
  const price = licence?.priceLabel || licenceConfig.priceLabel;
  const canBuy = !!licence?.checkoutConfigured;
  return (
    <>
      <div id="dim" ref={dim} style={{ opacity: 0 }} onClick={onClose} />
      <section id="sheet" role="dialog" aria-labelledby="sh" ref={sheet}>
        <div className="grab" />
        <div id="fan" aria-hidden="true">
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

function Welcome({ onBegin }: { onBegin: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const wel = useRef<HTMLElement>(null);
  const pic = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const blip = host.current ? mountBlip(host.current).mood('look') : null;
    const layout = () => {
      const s = stage.current;
      const p = pic.current;
      if (!s || !p) return { x: 0, w: 640, wy: 400 };
      const w = s.clientWidth;
      const h = s.clientHeight;
      const pw = Math.min(w - 80, (h - 236) * (16 / 9), 760);
      const ph = pw * (9 / 16);
      const x = (w - pw) / 2;
      const y = Math.max(20, (h - ph - 226) / 2);
      Object.assign(p.style, { left: `${x}px`, top: `${y}px`, width: `${pw}px`, height: `${ph}px`, marginLeft: '0' });
      return { x, w: pw, wy: y + ph + 112 };
    };
    let g = layout();
    const Wk = new Spring(0, (k) => {
      const color = pic.current?.querySelector('.c') as HTMLElement | null;
      if (color) color.style.clipPath = `inset(0 ${100 - (k / 0.68) * 100}% 0 0)`;
      const hop = Math.abs(Math.sin((k / 0.68) * Math.PI * 4)) * 34;
      if (host.current) host.current.style.transform = `translate(${g.x + k * g.w - 44}px,${g.wy - 104 - hop}px)`;
      if (word.current) word.current.style.transform = `translate(${g.x + 0.68 * g.w}px,${g.wy + 56}px) translateX(-50%)`;
    }, 1, 1.5);
    const Wo = new Spring(1, (v) => {
      const el = wel.current;
      if (!el) return;
      const k = clamp(1 - v, 0, 1);
      if (k < 0.002) {
        el.style.maskImage = '';
        el.style.webkitMaskImage = '';
        return;
      }
      const R = k * k * Math.hypot(el.clientWidth, el.clientHeight) * 1.05;
      const mask = `radial-gradient(circle at ${el.clientWidth / 2}px ${el.clientHeight * 0.42}px, transparent ${R}px, #000 ${R + 1.5}px)`;
      el.style.maskImage = mask;
      el.style.webkitMaskImage = mask;
    }, 1, 0.75);
    Wo.set(1);
    const t = window.setTimeout(() => {
      Wk.to(0.68, {
        done: () => {
          blip?.mood('happy').hop(0.6);
          if (word.current) word.current.style.opacity = '1';
        },
      });
    }, 350);
    const ro = new ResizeObserver(() => {
      g = layout();
    });
    if (stage.current) ro.observe(stage.current);
    (wel.current as HTMLElement & { leave?: () => void }).leave = () => {
      Wo.to(0, { resp: 1, done: onBegin });
    };
    return () => {
      clearTimeout(t);
      ro.disconnect();
    };
  }, [onBegin]);
  return (
    <section id="welcome" role="dialog" aria-label="Welcome" ref={wel}>
      <div id="wstage" ref={stage}>
        <div id="wpic" ref={pic}>
          <img className="g" src={callArt} alt="" />
          <img className="c" src={callArt} alt="" />
        </div>
        <div id="wblip" ref={host} />
        <div id="wword" ref={word} style={{ opacity: 0 }}>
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

// Keep motion helpers referenced so the foundation step type-checks them.
void anim;
void lerp;
void numRoll;
void Spring;
void SOFT;
void isTauriRuntime;
