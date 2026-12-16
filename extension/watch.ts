(() => {
  let current = "";
  let timer = 0;
  let manual = false;
  const videoId = () => location.pathname === "/watch"
    ? new URL(location.href).searchParams.get("v") ?? "" : "";

  function sync() {
    const id = videoId();
    if (id === current) return;
    clearTimeout(timer);
    current = id;
    manual = false;
    document.documentElement.toggleAttribute("ye-watch", Boolean(id));
    if (!id) return;

    const quality = qualitySession();
    const start = performance.now();
    let complete = false;
    let prefer:Prefer | null = null;
    qualityPolicy.then(policy => { prefer = policy; });

    function check() {
      if (id !== videoId() || current !== id) return;
      const elapsed = performance.now() - start;
      const watch = document.querySelector("ytd-watch-flexy:not([hidden])");
      const node = watch?.querySelector<HTMLElement & {wrappedJSObject:Player}>("#movie_player");
      if (watch && node && !node.classList.contains("ad-showing")) {
        if (!manual && !complete && prefer) {
          try {
            const player = node.wrappedJSObject;
            if (player.getVideoData()?.video_id === id) complete = quality(player,prefer,elapsed);
          } catch {
            // The page can replace its player or expose only a partial API during startup.
          }
        }
        if (manual || complete) return;
      }
      if (elapsed < 90000) timer = window.setTimeout(check, elapsed < 3000 ? 300 : 1250);
    }
    check();
  }

  document.addEventListener("click", event => {
    if (event.isTrusted && event.target instanceof Element &&
        event.target.closest("#movie_player .ytp-settings-button, #movie_player .ytp-settings-menu")) {
      manual = true;
    }
  },true);
  for (const event of ["yt-navigate-finish","yt-page-data-updated","DOMContentLoaded"]) {
    document.addEventListener(event,sync);
  }
  window.addEventListener("popstate",sync);
  window.addEventListener("pageshow",sync);
  if (document.documentElement) sync();
})();
