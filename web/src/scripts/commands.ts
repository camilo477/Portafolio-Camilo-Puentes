import {
  commands,
  localizedPath,
  routeFromHash,
  projectIds,
  type ProjectId,
  type Language,
  type RouteId,
} from '../lib/routes';
import { copy } from '../lib/i18n';

const arrivalKey = 'portfolio-command-destination';

export function rememberCommandNavigation(destination: string) {
  try {
    sessionStorage.setItem(arrivalKey, destination);
  } catch {
    /* Navigation still works when storage is unavailable. */
  }
}

export function initializeCommands() {
  const output = document.querySelector<HTMLElement>('[data-command]')!;
  const bar = document.querySelector<HTMLElement>('[data-command-bar]')!;
  const label = document.querySelector<HTMLElement>('[data-command-label]')!;
  const lang = document.documentElement.lang as Language;
  const route = document.body.dataset.route as RouteId;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let typingFrame = 0;
  let restoreTimer = 0;
  let targetCommand = '';
  const activeRoute = (): RouteId => {
    if (route !== 'home') return route;
    const active = routeFromHash(lang, location.hash);
    // A retired, unpublished experience anchor must not advertise an empty section.
    return active === 'experience' && !document.querySelector('.experience')
      ? 'home'
      : active;
  };

  function show(command: string, animate: boolean) {
    cancelAnimationFrame(typingFrame);
    targetCommand = command;
    const reportTyping = (text: string) =>
      window.dispatchEvent(
        new CustomEvent('portfolio:commandtyping', { detail: text }),
      );
    reportTyping('');
    if (
      !animate ||
      reducedMotion.matches ||
      document.documentElement.dataset.motion === 'off'
    ) {
      if (output.textContent !== command) output.textContent = command;
      return;
    }
    const start = performance.now();
    let written = 0;
    // Give short commands time for visible paw strokes and cap long URLs.
    const duration = Math.max(320, Math.min(800, command.length * 38));
    const type = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const end = Math.max(1, Math.ceil(progress * command.length));
      if (end > written) {
        output.textContent = command.slice(0, end);
        reportTyping(command.slice(written, end));
        written = end;
      }
      if (progress < 1) typingFrame = requestAnimationFrame(type);
    };
    typingFrame = requestAnimationFrame(type);
  }

  function syncRoute() {
    window.clearTimeout(restoreTimer);
    const command = commands[activeRoute()];
    if (targetCommand !== command) show(command, false);
    bar.dataset.state = 'idle';
    label.textContent = copy[lang].route;
    document
      .querySelectorAll<HTMLAnchorElement>('[data-language]')
      .forEach((link) => {
        const path = localizedPath(
          link.dataset.language as Language,
          activeRoute(),
          route === 'home' ? 'preview' : 'page',
        );
        // Case headings share stable IDs between their translations.
        const caseAnchor =
          route !== 'home' &&
          [
            ...document.querySelectorAll<HTMLAnchorElement>(
              '[data-index-target]',
            ),
          ].some((entry) => `#${entry.dataset.indexTarget}` === location.hash);
        link.href = caseAnchor ? `${path}${location.hash}` : path;
      });
    document
      .querySelectorAll<HTMLAnchorElement>('.main-nav a')
      .forEach((link) => {
        const active = activeRoute();
        const navigationRoute = projectIds.includes(active as ProjectId)
          ? 'projects'
          : active;
        const isActive =
          link.dataset.previewCommand === commands[navigationRoute];
        if (isActive)
          link.setAttribute(
            'aria-current',
            navigationRoute === 'home' ? 'page' : 'location',
          );
        else link.removeAttribute('aria-current');
      });
  }

  function previewCommand(command: string) {
    window.clearTimeout(restoreTimer);
    bar.dataset.state = 'preview';
    label.textContent = copy[lang].command;
    show(command, true);
    restoreTimer = window.setTimeout(syncRoute, 2200);
  }

  function syncArrival(navigation: NavigationTimingType) {
    syncRoute();
    try {
      const destination = sessionStorage.getItem(arrivalKey);
      sessionStorage.removeItem(arrivalKey);
      if (
        (navigation === 'navigate' && destination === location.href) ||
        (navigation === 'back_forward' && destination === 'back')
      ) {
        show(commands[activeRoute()], true);
      }
    } catch {
      /* The current route is already visible. */
    }
  }

  document.addEventListener('auxclick', (event) => {
    if (
      event.button !== 1 ||
      event.defaultPrevented ||
      !(event.target instanceof Element)
    )
      return;
    const link = event.target.closest<HTMLAnchorElement>(
      'a[href][data-preview-command]',
    );
    if (link?.dataset.previewCommand)
      previewCommand(link.dataset.previewCommand);
  });

  document.addEventListener('click', (event) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const target =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>(
            'a[href], button:enabled, details > summary',
          )
        : null;
    const command = target?.dataset.previewCommand;
    if (!command) return;

    // The destination document draws the command for a normal page navigation.
    if (
      target instanceof HTMLAnchorElement &&
      !event.defaultPrevented &&
      !target.target &&
      !target.hasAttribute('download') &&
      target.origin === location.origin &&
      target.pathname !== location.pathname
    ) {
      rememberCommandNavigation(target.href);
    }

    previewCommand(command);
  });
  window.addEventListener('hashchange', syncRoute);
  window.addEventListener('popstate', () => syncArrival('back_forward'));
  window.addEventListener('portfolio:locationchange', syncRoute);
  window.addEventListener('portfolio:indexnavigate', syncRoute);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      targetCommand = '';
      syncArrival('back_forward');
    }
  });
  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(typingFrame);
    window.clearTimeout(restoreTimer);
  });
  window.addEventListener('portfolio:motionchange', () =>
    show(targetCommand, false),
  );
  const [navigation] = performance.getEntriesByType(
    'navigation',
  ) as PerformanceNavigationTiming[];
  syncArrival(navigation?.type ?? 'navigate');
}
