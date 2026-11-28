# Desktop — real Linux in your browser

A browser desktop built on the unkernel base shell. A Linux kernel compiled to WebAssembly boots to a busybox prompt in a tab. No distro image to download, no install, no backend. The build is static and can be hosted free on Cloudflare Pages.

## What works

- Terminal with a live Linux guest: real syscalls, processes, and files.
- A short scripted demo types a few safe commands after boot (`uname -a`, `cat /etc/os-release`, `ls -la /`, `ps`, `free -m`, `date`) and leaves the shell open. Reboot starts a fresh guest.
- Wallpaper and terminal font size settings.
- Guest writes are in memory by default and reset on reload. unkernel can attach a persistent data disk backed by IndexedDB; this build does not enable one.

There is no prompt box and no agent UI. Commands come from the demo script.

## Setup

Node 24+ and npm are required.

```bash
npm install
npm run dev        # local dev server
npm run build      # static output in dist/
npm run lint       # type check
```

## Deployment

Cloudflare Pages: connect the repo, set build command to `npm run build` and output directory to `dist`, then deploy. No server, environment variables, or API routes are needed.

## Browser requirement

Boot needs JSPI (`WebAssembly.Suspending`): Chrome/Edge 137+, Firefox 153+, Safari 27+ (iOS/iPadOS 27). Local tooling needs Node 24+. `checkSupport()` reports what is missing before boot.

## Limitations

- Base shell only (busybox and unkernel tools). No distro image, package manager, or desktop apps in this build.
- One CPU, no SMP. No inbound networking or server-side state.
- No file persistence unless a data disk is enabled.
- CPU-heavy guest programs run slower than native. A wasm trap ends the session.

## Exact unkernel.dev clone

`unkernel-clone/` is a mirrored static copy of the deployed unkernel.dev site (MIT, `LICENSE-MIT` included). It boots the full desktop with Debian by default, including the menu bar, dock, window manager, wallpaper, settings, and terminal. The kernel WASM and distro images are fetched from `mirror.unkernel.dev`, so this copy needs internet access at runtime.

Serve it locally with:

```bash
npx serve unkernel-clone -l 3115
```

A temporary public URL can be added with `npx cloudflared tunnel --url http://127.0.0.1:3115`.

The clone is branded **ArenaOS**. A small **Task** button sits above the dock. Click it and give an instruction; the ten cursors appear, move to the relevant controls, act, then hide. Supported tasks include shell commands (`run uname -a`, `echo hello`), apps (`open terminal`, `open settings`, `open docs`, `open apps`), status (`show control center`), window control (`maximize window`, `close settings`), and settings (`wallpaper midnight`, `font size 18`). Chain steps with `then`, for example `open settings then wallpaper midnight`. Type `help` in the task box for the built-in list. Cursors stay hidden until a task is submitted.
