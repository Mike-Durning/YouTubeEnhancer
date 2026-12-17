(() => {
  let current = "";
  let timer = 0;
  let manual = false;
  let captions = captionSession();
  const videoId = () => location.pathname === "/watch"
    ? new URL(location.href).searchParams.get("v") ?? "" : "";

  function sync() {
    const id = videoId();
    if (id === current) return;
    clearTimeout(timer);
    current = id;
    manual = false;
    captions = captionSession();
    document.documentElement.toggleAttribute("ye-watch", Boolean(id));
    if (!id) return;

    const quality = qualitySession();
    const start = performance.now();
    let complete = false;
    let captionsDone = false;
    let prefer:Prefer | null = null;
    qualityPolicy.then(policy => { prefer = policy; });

    function check() {
      if (id !== videoId() || current !== id) return;
      const elapsed = performance.now() - start;
      const watch = document.querySelector("ytd-watch-flexy:not([hidden])");
      const node = watch?.querySelector<HTMLElement & {wrappedJSObject:Player}>("#movie_player");
      if (watch && node && !node.classList.contains("ad-showing")) {
        try {
          const player = node.wrappedJSObject;
          if (player.getVideoData()?.video_id === id) {
            if (!captionsDone) captionsDone = captions.check(node,elapsed);
            if (!manual && !complete && prefer) complete = quality(player,prefer,elapsed);
          }
        } catch {
          // The page can replace its player or expose only a partial API during startup.
        }
        if ((manual || complete) && captionsDone) return;
      }
      if (elapsed < 90000) timer = window.setTimeout(check, elapsed < 3000 ? 300 : 1250);
    }
    check();
  }

  document.addEventListener("click", event => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    if (event.target.closest("#movie_player .ytp-subtitles-button, #movie_player .ytp-settings-menu"))
      captions.stop();
    if (event.target.closest("#movie_player .ytp-settings-button, #movie_player .ytp-settings-menu"))
      manual = true;
  },true);
  document.addEventListener("keydown", event => {
    if (!event.isTrusted || event.ctrlKey || event.altKey || event.metaKey ||
        !(event.target instanceof HTMLElement) || event.target.isContentEditable ||
        event.target.closest("input,textarea,select")) return;
    if (event.key.toLowerCase() === "c" || event.target.closest(
        "#movie_player .ytp-settings-menu, #movie_player .ytp-subtitles-button")) captions.stop();
  },true);
  for (const event of ["yt-navigate-finish","yt-page-data-updated","DOMContentLoaded"]) {
    document.addEventListener(event,sync);
  }
  window.addEventListener("popstate",sync);
  window.addEventListener("pageshow",sync);
  if (document.documentElement) sync();
})();
