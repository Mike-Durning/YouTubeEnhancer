
type Prefer = (best:number, candidate:number) => number;
type Player = {
  getVideoData(): {video_id:string};
  getAvailableQualityLevels(): string[];
  getPlaybackQuality(): string;
  setPlaybackQualityRange(min:string,max:string):void;
  setPlaybackQuality?(level:string):void;
};

const watchPolicy = WebAssembly.instantiateStreaming(
  fetch(browser.runtime.getURL("watch_policy.wasm"))
).then(result => result.instance.exports as {prefer:Prefer; sample_due:(age:number,fps:number)=>number}).catch(error => {
  console.warn("YouTubeEnhancer policy unavailable",error);
  return null;
});

const qualityPolicy = watchPolicy.then(policy=>policy?.prefer ?? null);

function chooseQuality(player:Player, prefer:Prefer):string | undefined {
  const heights = new Map([["hd1080",1080],["hd720",720],["large",480],
    ["medium",360],["small",240],["tiny",144]]);
  let best = 0;
  let level:string | undefined;
  for (const name of Array.from(player.getAvailableQualityLevels()).slice(0,32)) {
    const next = prefer(best, heights.get(name) ?? 0);
    if (next > best) level = name;
    best = next;
  }
  return level;
}

// Each video gets a bounded startup window. Never hold a reference to page objects.
function qualitySession() {
  let attempts = 0;
  let last = "";
  let done = false;
  return (player:Player, prefer:Prefer, elapsed:number) => {
    if (done) return true;
    const level = chooseQuality(player,prefer);
    if (!level || (level !== "hd1080" && elapsed < 4000)) return false;
    if (last === level && player.getPlaybackQuality() === level) return true;
    if (attempts >= 3) return true;
    attempts++;
    last = level;
    player.setPlaybackQualityRange(level,level);
    player.setPlaybackQuality?.(level);
    done = attempts >= 3;
    return done;
  };
}
