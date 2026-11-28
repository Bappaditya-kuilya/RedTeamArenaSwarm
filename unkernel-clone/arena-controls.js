(() => {
  'use strict';

  const NAME = 'ArenaOS';
  document.title = `${NAME} — real Linux in your browser`;

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT']);

  function rebrand(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const replacements = [];
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent || SKIP_TAGS.has(parent.tagName)) continue;
      if (parent.closest('.arena-cursors, .arena-task, .arena-toast, [data-app="terminal"], .term-tab, [role="log"], #tb-boot')) continue;
      const isMenuBrand = node.nodeValue.trim() === 'Desktop' && Boolean(parent.closest('header'));
      if (!/unkernel/i.test(node.nodeValue) && !isMenuBrand) continue;
      replacements.push([
        node,
        isMenuBrand ? node.nodeValue.replace('Desktop', NAME) : node.nodeValue.replace(/\bunkernel\b/gi, NAME),
      ]);
    }
    for (const [textNode, text] of replacements) textNode.nodeValue = text;
  }

  rebrand(document.body);
  let rebrandTimer = 0;
  const observer = new MutationObserver(() => {
    if (rebrandTimer) return;
    rebrandTimer = window.setTimeout(() => {
      rebrandTimer = 0;
      rebrand(document.body);
    }, 120);
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });

  const find = {
    terminalTile: () => [...document.querySelectorAll('button')].find((b) => /Terminal/i.test(b.getAttribute('aria-label') || '')),
    settingsTile: () => document.querySelector('[aria-label="Settings"]'),
    docsTile: () => [...document.querySelectorAll('button')].find((b) => /Docs/i.test(b.getAttribute('aria-label') || '')),
    appsTile: () => [...document.querySelectorAll('button')].find((b) => /Apps/i.test(b.getAttribute('aria-label') || '')),
    controlCenter: () => document.querySelector('[aria-label*="Control Center"]'),
    titleBar: () => document.querySelector('.wm-title'),
    closeButton: () => {
      const title = [...document.querySelectorAll('.wm-title')].find((n) => /Settings|Terminal/.test(n.textContent || ''));
      return title?.parentElement?.querySelector('button[title="Close"]') ?? null;
    },
    terminalInput: () =>
      document.querySelector('.term-tab.focused textarea[aria-label="Terminal"]') ||
      [...document.querySelectorAll('textarea[aria-label="Terminal"]')].find(
        (t) => !t.parentElement.classList.contains('term-hidden')
      ) ||
      document.querySelector('textarea[aria-label="Terminal"]'),
    fontSlider: () => document.querySelector('input[type="range"]'),
    swatch: (name) => [...document.querySelectorAll('.wallpaper-swatch, button[aria-label]')].find(
      (b) => name && (b.getAttribute('aria-label') || '').toLowerCase().includes(name.toLowerCase())
    ),
  };

  function click(element) {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, button: 0 }));
  }

  function doubleClick(element) {
    element?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window, button: 0 }));
  }

  function typeCommand(command) {
    const input = find.terminalInput();
    if (!input) return;
    input.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(input, command);
    input.dispatchEvent(new InputEvent('input', { data: command, inputType: 'insertText', bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }));
  }

  function setFontSize(value) {
    const slider = find.fontSlider();
    if (!slider) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(slider, String(value));
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    slider.dispatchEvent(new Event('change', { bubbles: true }));
  }

  const ACTIONS = {
    terminal: {
      label: 'Terminal',
      pick: find.terminalTile,
      run: (element) => {
        const active = find.terminalInput();
        if (active && !active.parentElement.classList.contains('term-hidden')) {
          active.focus();
          return;
        }
        click(element);
      },
    },
    settings: { label: 'Settings', pick: find.settingsTile, run: click },
    docs: { label: 'Docs', pick: find.docsTile, run: click },
    apps: { label: 'Apps', pick: find.appsTile, run: click },
    status: { label: 'Control Center', pick: find.controlCenter, run: click },
    maximize: { label: 'Title bar', pick: find.titleBar, run: doubleClick },
    close: { label: 'Close window', pick: find.closeButton, run: click },
    type: (command) => ({
      label: `Run: ${command}`,
      pick: find.terminalInput,
      run: () => typeCommand(command),
    }),
    wallpaper: (name) => ({
      label: `Wallpaper: ${name}`,
      pick: () => find.swatch(name),
      run: (element) => click(element),
    }),
    fontSize: (size) => ({
      label: `Font size: ${size}`,
      pick: find.fontSlider,
      run: () => setFontSize(size),
    }),
  };

  const SHELL_VERBS = /^(ls|cd|pwd|echo|cat|uname|whoami|date|ps|free|df|du|id|hostname|mkdir|touch|rm|cp|mv|grep|head|tail|wc|env|uptime|clear|help)\b/i;

  function planTask(text) {
    const parts = text
      .split(/\bthen\b|\bafter that\b|;|\band (?=(?:open|close|show|run|type|set|maximi[sz]e|go|give))/i)
      .map((part) => part.trim())
      .filter(Boolean);

    const steps = [];
    for (const part of parts) {
      const commandMatch = part.match(/(?:run|execute|type|enter|command)\s+(.+)$/i);
      if (commandMatch) {
        const command = commandMatch[1].replace(/[.!?]+$/, '').trim();
        steps.push(ACTIONS.terminal, ACTIONS.type(command));
        continue;
      }

      const wallpaperMatch = part.match(/wallpaper\s+(?:to\s+)?([a-z]+)/i);
      if (wallpaperMatch) {
        steps.push(ACTIONS.settings, ACTIONS.wallpaper(wallpaperMatch[1]));
        continue;
      }

      const fontMatch = part.match(/(?:font\s*size|text\s*size)\s*(?:to\s*)?(\d+)/i);
      if (fontMatch) {
        steps.push(ACTIONS.settings, ACTIONS.fontSize(Number(fontMatch[1])));
        continue;
      }

      if (/maximi[sz]e|full ?screen/i.test(part)) { steps.push(ACTIONS.maximize); continue; }
      if (/close|hide|minimi[sz]e/i.test(part)) { steps.push(ACTIONS.close); continue; }
      if (/terminal|shell|console/i.test(part)) { steps.push(ACTIONS.terminal); continue; }
      if (/setting|preference|machine/i.test(part)) { steps.push(ACTIONS.settings); continue; }
      if (/docs?|documentation/i.test(part)) { steps.push(ACTIONS.docs); continue; }
      if (/control center|status|resources|cpu|memory/i.test(part)) { steps.push(ACTIONS.status); continue; }
      if (/apps?|launcher/i.test(part)) { steps.push(ACTIONS.apps); continue; }

      const cleaned = part.replace(/^(?:please|can you|could you|would you|just|now)\s+/i, '');
      if (SHELL_VERBS.test(cleaned)) {
        steps.push(ACTIONS.terminal, ACTIONS.type(cleaned.replace(/[.!?]+$/, '')));
        continue;
      }

      return null;
    }
    return steps.length ? steps : null;
  }

  const COLORS = [
    '#4dabf7', '#69db7c', '#ffd43b', '#ff922b', '#e599f7',
    '#22b8cf', '#f06595', '#a9e34b', '#ffc078', '#91a7ff',
  ];
  const ROLES = [
    'Launcher', 'Terminal', 'Settings', 'Docs', 'Status',
    'Focus', 'Workspace', 'Storage', 'Network', 'Verify',
  ];

  const layer = document.createElement('div');
  layer.className = 'arena-cursors';
  layer.setAttribute('aria-hidden', 'true');

  const agents = ROLES.map((role, index) => {
    const node = document.createElement('div');
    node.className = 'arena-cursor';
    node.style.color = COLORS[index];
    node.dataset.visible = '0';
    node.dataset.acting = '0';
    node.innerHTML =
      '<svg width="15" height="17" viewBox="0 0 16 18" fill="none" aria-hidden="true">' +
      '<path d="M1 1L1 14.5L4.8 11.1L7.3 16.8L9.9 15.6L7.4 10.1L12.6 9.9L1 1Z" ' +
      'fill="currentColor" stroke="#0b0b0b" stroke-width="1"/></svg>' +
      '<span class="arena-cursor-label"></span>';
    layer.appendChild(node);
    return {
      node,
      label: node.querySelector('.arena-cursor-label'),
      role,
      point: {
        x: window.innerWidth * (0.2 + (index % 5) * 0.15),
        y: window.innerHeight * (0.3 + Math.floor(index / 5) * 0.3),
      },
      acted: false,
    };
  });
  document.body.appendChild(layer);

  const task = document.createElement('div');
  task.className = 'arena-task';
  task.innerHTML =
    '<button class="arena-task-launch" type="button" aria-label="Give ArenaOS a task" title="Give ArenaOS a task">' +
    '<svg width="18" height="18" viewBox="0 0 32 32" fill="none" aria-hidden="true">' +
    '<rect x="1" y="1" width="30" height="30" rx="7" fill="#080808" stroke="#3a3a3a"/>' +
    '<path d="M9 11l5.5 5L9 21M16.5 21.5H23" stroke="#ededed" stroke-width="2.6" stroke-linecap="round" fill="none"/>' +
    '</svg><span>Task</span></button>' +
    '<form class="arena-task-panel" hidden>' +
    '<input class="arena-task-input" type="text" maxlength="160" autocomplete="off" ' +
    'placeholder="Tell ArenaOS what to do…" aria-label="Task" />' +
    '<button class="arena-task-go" type="submit">Run</button>' +
    '</form>' +
    '<div class="arena-task-hint" hidden>run uname -a · open settings then wallpaper midnight · font size 18 · open docs · maximize window · help</div>';
  document.body.appendChild(task);

  const launch = task.querySelector('.arena-task-launch');
  const panel = task.querySelector('.arena-task-panel');
  const input = task.querySelector('.arena-task-input');
  const hint = task.querySelector('.arena-task-hint');

  const toast = document.createElement('div');
  toast.className = 'arena-toast';
  toast.hidden = true;
  document.body.appendChild(toast);

  let toastTimer = 0;
  function notify(message) {
    toast.textContent = message;
    toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { toast.hidden = true; }, 4200);
  }

  launch.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    hint.hidden = !open;
    if (open) input.focus();
  });

  let run = null;

  panel.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    panel.hidden = true;
    hint.hidden = true;
    input.value = '';

    if (/^help\b/i.test(text)) {
      notify('I can: run shell commands, open terminal/settings/docs/apps, show status, maximize or close windows, change wallpaper, set font size. Chain with "then".');
      return;
    }

    const steps = planTask(text);
    if (!steps) {
      notify('I could not plan that. Try "run uname -a", "open settings then wallpaper midnight", or "help".');
      return;
    }

    agents.forEach((agent, index) => { agent.stepIndex = index % steps.length; });
    run = { text, steps, index: 0, nextAt: performance.now() + 1500, doneAt: 0 };
    notify(`Working on: ${text}`);
  });

  function tick(now) {
    if (!run) {
      for (const agent of agents) agent.node.dataset.visible = '0';
      requestAnimationFrame(tick);
      return;
    }

    if (now >= run.nextAt && run.index < run.steps.length) {
      const step = run.steps[run.index];
      const element = step.pick();
      if (element) {
        try { step.run(element); } catch { /* target replaced mid-run */ }
      }
      run.index++;
      run.nextAt = now + 1300;
      if (run.index >= run.steps.length) run.doneAt = now + 2200;
    }

    if (run.doneAt && now >= run.doneAt) {
      notify(`Done: ${run.text}`);
      run = null;
      requestAnimationFrame(tick);
      return;
    }

    for (let i = 0; i < agents.length; i++) {
      const agent = agents[i];
      const step = run.steps[agent.stepIndex % run.steps.length];
      const element = step.pick();
      const point = element
        ? (() => {
            const rect = element.getBoundingClientRect();
            return rect.width && rect.height
              ? { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 }
              : null;
          })()
        : null;

      agent.node.dataset.visible = point ? '1' : '0';
      agent.node.dataset.acting = point && i === run.index % agents.length ? '1' : '0';
      if (!point) continue;

      agent.point.x += (point.x - agent.point.x) * 0.14;
      agent.point.y += (point.y - agent.point.y) * 0.14;
      agent.node.style.transform =
        `translate3d(${Math.round(agent.point.x)}px, ${Math.round(agent.point.y)}px, 0)`;
      agent.label.style.transform =
        agent.point.x > window.innerWidth - 180 ? 'translateX(calc(-100% - 10px))' : 'none';
      agent.label.style.marginTop = agent.point.y < 40 ? '14px' : '-2px';

      const near = Math.hypot(point.x - agent.point.x, point.y - agent.point.y) < 8;
      if (near && !agent.acted) {
        agent.acted = true;
        agent.label.textContent = `${agent.role} · ${step.label}`;
      }
      if (!near) agent.acted = false;
    }

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
})();
