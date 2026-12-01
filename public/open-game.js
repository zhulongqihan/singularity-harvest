// This file ships next to the compiled index.html. Resolve from the script
// so the source checkout can be moved to any folder on disk.
location.replace(new URL('index.html', document.currentScript.src).href)
