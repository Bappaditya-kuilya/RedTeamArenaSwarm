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
      if (parent.closest('.arena-cursors, .arena-task, .arena-toast')) continue;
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

  function click(element) {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, button: 0 }));
  }

  function doubleClick(element) {
    element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window, button: 0 }));
  }

  const TARGETS = [
    { label: 'Terminal', pick: () => document.querySelector('[aria-label*="Terminal"]'), run: click },
    { label: 'Settings', pick: () => document.querySelector('[aria-label="Settings"]'), run: click },
    { label: 'Docs', pick: () => document.querySelector('[aria-label*="Docs"]'), run: click },
    { label: 'Control Center', pick: () => document.querySelector('[aria-label*="Control Center"]'), run: click },
    { label: 'Apps', pick: () => document.querySelector('[aria-label*="Apps"]'), run: click },
    { label: 'Title bar', pick: () => document.querySelector('.wm-title'), run: doubleClick },
    {
      label: 'Close window',
      pick: () => {
        const titles = [...document.querySelectorAll('.wm-title')];
        const win = titles.find((node) => /Settings|Terminal/.test(node.textContent || ''));
        return win?.parentElement?.querySelector('button[title="Close"]') ?? null;
      },
      run: click,
    },
    { label: 'CPU', pick: () => document.querySelector('[aria-label*="CPU"]'), run: click },
    { label: 'Memory', pick: () => document.querySelector('[aria-label*="Memory"]'), run: click },
    { label: 'Desktop', pick: () => document.querySelector('main#desktop') || document.querySelector('main'), run: click },
  ];

  const KEYWORDS = [
    { test: /terminal|shell|console/i, steps: ['Terminal'] },
    { test: /setting|preference|wallpaper|machine/i, steps: ['Settings'] },
    { test: /docs?|documentation|help/i, steps: ['Docs'] },
    { test: /control center|status|cpu|memory|resources/i, steps: ['Control Center'] },
    { test: /apps?|launcher/i, steps: ['Apps'] },
    { test: /maximi[sz]e|full ?screen/i, steps: ['Title bar'] },
    { test: /close|hide|minimi[sz]e/i, steps: ['Close window'] },
    { test: /inspect|check resources/i, steps: ['CPU', 'Memory'] },
  ];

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
      targetIndex: index % TARGETS.length,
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
    '<input class="arena-task-input" type="text" maxlength="120" autocomplete="off" ' +
    'placeholder="Tell the cursors what to do…" aria-label="Task" />' +
    '<button class="arena-task-go" type="submit">Run</button>' +
    '</form>' +
    '<div class="arena-task-hint" hidden>open terminal · open settings · open docs · show control center · maximize window · close settings</div>';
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
    toastTimer = window.setTimeout(() => { toast.hidden = true; }, 3200);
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

    const match = KEYWORDS.find((item) => item.test.test(text));
    if (!match) {
      notify(`I can't do that yet. Try: ${hint.textContent}`);
      return;
    }

    const stepIndices = match.steps
      .map((label) => TARGETS.findIndex((target) => target.label === label))
      .filter((index) => index >= 0);
    if (stepIndices.length === 0) {
      notify('That part of the desktop is not open right now.');
      return;
    }

    agents.forEach((agent, index) => {
      agent.targetIndex = stepIndices[index % stepIndices.length];
      agent.acted = false;
    });
    run = { text, stepIndices, index: 0, nextAt: performance.now() + 1500, doneAt: 0 };
    notify(`Working on: ${text}`);
  });

  function tick(now) {
    if (!run) {
      for (const agent of agents) agent.node.dataset.visible = '0';
      requestAnimationFrame(tick);
      return;
    }

    if (now >= run.nextAt && run.index < run.stepIndices.length) {
      const agent = agents[run.index % agents.length];
      const target = TARGETS[agent.targetIndex];
      const element = target.pick();
      if (element) {
        try { target.run(element); } catch { /* target changed mid-run */ }
      }
      run.index++;
      run.nextAt = now + 1300;
      if (run.index >= run.stepIndices.length) run.doneAt = now + 2200;
    }

    if (run.doneAt && now >= run.doneAt) {
      notify(`Done: ${run.text}`);
      run = null;
      requestAnimationFrame(tick);
      return;
    }

    for (let i = 0; i < agents.length; i++) {
      const agent = agents[i];
      const target = TARGETS[agent.targetIndex];
      const element = target.pick();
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
        agent.label.textContent = `${agent.role} · ${target.label}`;
      }
      if (!near) agent.acted = false;
    }

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
})();
