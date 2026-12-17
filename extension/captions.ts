// The watch controller supplies only the matching, non-ad player.
function captionSession() {
  let stopped = false;
  let offSince = -1;
  let attempts = 0;
  return {
    stop() { stopped = true; },
    check(node:HTMLElement, elapsed:number) {
      if (stopped) return true;
      const button = node.querySelector<HTMLButtonElement>("button.ytp-subtitles-button");
      const pressed = button?.getAttribute("aria-pressed");
      if (!button || button.disabled || button.getAttribute("aria-disabled") === "true" ||
          (pressed !== "true" && pressed !== "false")) {
        offSince = -1;
        return false;
      }
      if (pressed === "true") {
        offSince = -1;
        button.click();
        stopped = ++attempts >= 3;
      } else {
        // YouTube can restore the previous track after rendering an unpressed button.
        if (offSince < 0) offSince = elapsed;
        stopped = elapsed - offSince >= 4000;
      }
      return stopped;
    }
  };
}
