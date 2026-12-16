// Firefox owns installation. Use public CORS metadata without GitHub host access.
(() => {
  const repo="Mike-Durning/YouTubeEnhancer";
  const installed=browser.runtime.getManifest().version;
  const button=document.querySelector<HTMLButtonElement>("#check-update")!;
  const panel=document.querySelector<HTMLElement>("#updates")!;
  const text=panel.querySelector("span")!;
  const link=panel.querySelector("a")!;
  document.getElementById("version")!.textContent="v"+installed;

  function parts(version:string){
    if(!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version)) throw Error("Invalid version");
    return version.split(".").map(Number);
  }

  button.onclick=async()=>{
    button.disabled=true;
    panel.hidden=false;
    link.hidden=true;
    text.textContent="Checking GitHub…";
    try {
      const response=await fetch("https://api.github.com/repos/"+repo+"/releases/latest",{
        credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(10000)
      });
      if(!response.ok) throw Error("Release unavailable");
      const release=await response.json();
      const version=release.tag_name.slice(1);
      const a=parts(version), b=parts(installed);
      const base="https://github.com/"+repo+"/releases/download/v"+version+"/";
      for(const name of ["updates.json","YouTubeEnhancer-"+version+".xpi"]){
        if(!release.assets.some((asset:{browser_download_url:string})=>asset.browser_download_url===base+name))
          throw Error("Incomplete release");
      }
      const delta=a[0]-b[0] || a[1]-b[1] || a[2]-b[2];
      if(delta>0){
        text.textContent="v"+version+" available. Firefox handles automatic updates.";
        link.href="https://github.com/"+repo+"/releases/tag/v"+version;
        link.hidden=false;
      }else text.textContent=delta===0?"Up to date.":"Ahead of the latest release (v"+version+").";
    } catch {
      text.textContent="Couldn’t check GitHub. Try again later.";
    } finally {button.disabled=false}
  };
})();
