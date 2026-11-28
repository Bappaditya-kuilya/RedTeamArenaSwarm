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
      if (parent.closest('.arena-cursors')) continue;
      const isMenuBrand =
        node.nodeValue.trim() === 'Desktop' && Boolean(parent.closest('header'));
      if (!/unkernel/i.test(node.nodeValue) && !isMenuBrand) continue;
      replacements.push([
        node,
        isMenuBrand ? node.nodeValue.replace('Desktop', NAME) : node.nodeValue.replace(/\bunkernel\b/gi, NAME),
      ]);
    }
    for (const [node, text] of replacements) node.nodeValue = text;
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

  const COLORS = [
    '#4dabf7', '#69db7c', '#ffd43b', '#ff922b', '#e599f7',
    '#22b8cf', '#f06595', '#a9e34b', '#ffc078', '#91a7ff',
  ];
  const ROLES = [
    'Launcher', 'Terminal', 'Settings', 'Docs', 'Status',
    'Focus', 'Workspace', 'Storage', 'Network', 'Verify',
  ];

  const TARGETS = [
    { label: 'Terminal', pick: () => document.querySelector('[aria-label*="Terminal"]') },
    { label: 'Settings', pick: () => document.querySelector('[aria-label="Settings"]') },
    { label: 'Docs', pick: () => document.querySelector('[aria-label*="Docs"]') },
    { label: 'Control Center', pick: () => document.querySelector('[aria-label*="Control Center"]') },
    { label: 'Title bar', pick: () => document.querySelector('.wm-title') },
    { label: 'CPU', pick: () => document.querySelector('[aria-label*="CPU"]') },
    { label: 'Desktop', pick: () => document.querySelector('main#desktop') || document.querySelector('main') },
    { label: 'Memory', pick: () => document.querySelector('[aria-label*="Memory"]') },
    { label: 'Network', pick: () => document.querySelector('[aria-label^="Network"]') },
    { label: 'Data disk', pick: () => document.querySelector('[aria-label*="data disk"]') },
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

  let activeIndex = 0;
  let cooldownUntil = 0;
  let nextActionAt = performance.now() + 2500;

  document.addEventListener('pointerdown', () => {
    cooldownUntil = Date.now() + 5000;
    nextActionAt = performance.now() + 5000;
  }, true);

  function pointFor(agent) {
    const target = TARGETS[agent.targetIndex];
    const element = target.pick();
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 };
  }

  function act(agent) {
    const target = TARGETS[agent.targetIndex];
    const element = target.pick();
    if (!element) return;
    try {
      element.dispatchEvent(new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        view: window,
        button: 0,
      }));
    } catch {
      // A target may be replaced between selection and dispatch; skip this beat.
    }
    agent.targetIndex = (agent.targetIndex + 3) % TARGETS.length;
    agent.acted = false;
  }

  function tick(now) {
    const paused = Date.now() < cooldownUntil || document.visibilityState === 'hidden';

    if (!paused && now >= nextActionAt) {
      nextActionAt = now + 2200;
      const agent = agents[activeIndex];
      if (agent.acted) act(agent);
      activeIndex = (activeIndex + 1) % agents.length;
    }

    for (let i = 0; i < agents.length; i++) {
      const agent = agents[i];
      const point = pointFor(agent);
      const isActive = !paused && i === activeIndex;
      agent.node.dataset.visible = point ? '1' : '0';
      agent.node.dataset.acting = isActive ? '1' : '0';
      if (!point) continue;

      if (!agent.point) agent.point = { ...point };
      agent.point.x += (point.x - agent.point.x) * 0.12;
      agent.point.y += (point.y - agent.point.y) * 0.12;
      agent.node.style.transform =
        `translate3d(${Math.round(agent.point.x)}px, ${Math.round(agent.point.y)}px, 0)`;
      agent.label.style.transform =
        agent.point.x > window.innerWidth - 180 ? 'translateX(calc(-100% - 10px))' : 'none';
      agent.label.style.marginTop = agent.point.y < 40 ? '14px' : '-2px';

      const near = Math.hypot(point.x - agent.point.x, point.y - agent.point.y) < 6;
      if (near && !agent.acted) {
        agent.acted = true;
        agent.label.textContent = `${agent.role} · ${TARGETS[agent.targetIndex].label}`;
      }
      if (!near && agent.acted) agent.acted = false;
    }

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
})();
