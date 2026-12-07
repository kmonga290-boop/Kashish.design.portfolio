import { BRANDS_AZ, SKILLS_SOFTWARES, WORKFLOW_TOOLS } from './data.js?v=20261207c';
import { SpiderIntroController } from './maskSequence.js?v=20261207c';
import { ScrollTransformController } from './scrollTransform.js?v=20261207c';
import { initSpiderAssetsAndHangers } from './spiderElements.js?v=20261207c';

function renderBrandsAZ() {
  const list = document.getElementById('brandsList');
  if (!list) return;

  list.innerHTML = BRANDS_AZ.map((brand, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    return `
      <li class="brand-item">
        <a
          href="${brand.url}"
          target="_blank"
          rel="noopener noreferrer"
          class="brand-row"
          data-brand-index="${idx}"
          aria-label="Open ${brand.name} work folder on Google Drive"
        >
          <div class="brand-row__left">
            <span class="brand-row__num">${num}</span>
            <span class="brand-row__name">${brand.name}</span>
          </div>
          <span class="brand-row__cta">VIEW WORK ↗</span>
        </a>
      </li>
    `;
  }).join('');
}

function setupBrandsScrollHover() {
  const section = document.getElementById('brands');
  const rows = Array.from(document.querySelectorAll('.brand-row'));
  if (!section || !rows.length) return;

  const update = () => {
    const secRect = section.getBoundingClientRect();
    const inViewport = secRect.bottom > window.innerHeight * 0.2 && secRect.top < window.innerHeight * 0.8;

    if (!inViewport) {
      rows.forEach((r) => r.classList.remove('is-scroll-hover'));
      return;
    }

    const focusY = window.innerHeight * 0.52;
    let closestRow = null;
    let closestDist = Infinity;

    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      const center = rect.top + rect.height * 0.5;
      const dist = Math.abs(center - focusY);
      if (dist < closestDist && rect.bottom > 0 && rect.top < window.innerHeight) {
        closestDist = dist;
        closestRow = row;
      }
    }

    rows.forEach((row) => {
      row.classList.toggle('is-scroll-hover', row === closestRow && closestDist < window.innerHeight * 0.35);
    });
  };

  window.addEventListener('scroll', update, { passive: true });
  update();
}

function setupClickableSkills() {
  const pillsWrap = document.getElementById('skillsPills');
  const codeBadge = document.getElementById('skillCodeBadge');
  const tagEl = document.getElementById('skillTag');
  const titleEl = document.getElementById('skillTitle');
  const chipsEl = document.getElementById('skillChips');

  if (!pillsWrap) return;

  const selectSkill = (skill) => {
    Array.from(pillsWrap.children).forEach((btn) => {
      const active = btn.dataset.skillId === skill.id;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    if (codeBadge) codeBadge.textContent = skill.code;
    if (tagEl) tagEl.textContent = `// ${skill.tag}`;
    if (titleEl) titleEl.textContent = skill.name;
    if (chipsEl) {
      chipsEl.innerHTML = skill.highlights.map((h) => `<span class="skill-chip">${h}</span>`).join('');
    }
  };

  pillsWrap.innerHTML = SKILLS_SOFTWARES.map((skill, i) => `
    <button type="button" class="hub-pill${i === 0 ? ' is-active' : ''}" data-skill-id="${skill.id}" role="tab" aria-selected="${i === 0}">
      <span>${skill.name}</span>
      <span class="hub-pill__code">${skill.code}</span>
    </button>
  `).join('');

  pillsWrap.addEventListener('click', (e) => {
    const btn = e.target.closest('.hub-pill');
    if (!btn) return;
    const found = SKILLS_SOFTWARES.find((s) => s.id === btn.dataset.skillId);
    if (found) selectSkill(found);
  });

  selectSkill(SKILLS_SOFTWARES[0]);
}

function setupClickableTools() {
  const deck = document.getElementById('toolsDeck');
  const catEl = document.getElementById('toolCategory');
  const nameEl = document.getElementById('toolName');
  const descEl = document.getElementById('toolDesc');

  if (!deck) return;

  const selectTool = (tool) => {
    Array.from(deck.children).forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.toolId === tool.id);
    });
    if (catEl) catEl.textContent = `// ${tool.category}`;
    if (nameEl) nameEl.textContent = tool.name;
    if (descEl) descEl.textContent = tool.summary;
  };

  deck.innerHTML = WORKFLOW_TOOLS.map((tool, i) => `
    <button type="button" class="tool-card-btn${i === 0 ? ' is-active' : ''}" data-tool-id="${tool.id}">
      <span class="tool-card-btn__code">0${i + 1} // ${tool.code}</span>
      <span class="tool-card-btn__name">${tool.name}</span>
    </button>
  `).join('');

  deck.addEventListener('click', (e) => {
    const btn = e.target.closest('.tool-card-btn');
    if (!btn) return;
    const found = WORKFLOW_TOOLS.find((t) => t.id === btn.dataset.toolId);
    if (found) selectTool(found);
  });

  selectTool(WORKFLOW_TOOLS[0]);
}

function setupCopyEmail() {
  const btn = document.getElementById('copyMailBtn');
  if (!btn) return;
  const original = btn.innerHTML;

  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText('kmonga290@gmail.com');
      btn.innerHTML = '<span>✓ COPIED</span>';
      setTimeout(() => {
        btn.innerHTML = original;
      }, 2000);
    } catch {
      window.location.href = 'mailto:kmonga290@gmail.com';
    }
  });
}

function setupScrollHudAndReveals() {
  const revealEls = document.querySelectorAll('.reveal-section');
  if ('IntersectionObserver' in window) {
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in-view');
        }
      });
    }, { threshold: 0.12 });
    revealEls.forEach((el) => obs.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-in-view'));
  }

  const railName = document.getElementById('railSectionName');
  const railPct = document.getElementById('railPercent');
  const navLinks = Array.from(document.querySelectorAll('.top-hud__nav a'));
  const sections = [
    { id: 'main-frame', label: 'MAIN FRAME' },
    { id: 'about', label: 'ABOUT' },
    { id: 'brands', label: 'BRANDS' },
    { id: 'skills', label: 'SKILLS' },
    { id: 'tools', label: 'TOOLS' },
    { id: 'collaborate', label: 'CONTACT' }
  ];

  const updateHud = () => {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const pct = Math.round(Math.min(1, Math.max(0, window.scrollY / maxScroll)) * 100);
    if (railPct) railPct.textContent = `${String(pct).padStart(3, '0')}%`;

    let activeId = sections[0].id;
    let activeLabel = sections[0].label;
    for (const sec of sections) {
      const el = document.getElementById(sec.id);
      if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.45) {
        activeId = sec.id;
        activeLabel = sec.label;
      }
    }
    if (pct >= 98) {
      activeId = 'collaborate';
      activeLabel = 'CONTACT';
    }
    if (railName) railName.textContent = activeLabel;

    // Highlight SKILLS when inside tools, otherwise exact section match
    const navTarget = activeId === 'tools' ? 'skills' : activeId;
    navLinks.forEach((a) => a.classList.toggle('is-active', a.dataset.nav === navTarget));
  };

  navLinks.forEach((link) => {
    link.addEventListener('click', (e) => {
      const targetId = link.getAttribute('href');
      const targetEl = targetId ? document.querySelector(targetId) : null;
      if (targetEl) {
        e.preventDefault();
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  document.getElementById('openProjectsBtn')?.addEventListener('click', (e) => {
    const cta = document.getElementById('collaborate');
    if (cta) {
      e.preventDefault();
      cta.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  document.getElementById('heroHireBtn')?.addEventListener('click', (e) => {
    const cta = document.getElementById('collaborate');
    if (cta) {
      e.preventDefault();
      cta.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  window.addEventListener('scroll', updateHud, { passive: true });
  updateHud();
}

document.addEventListener('DOMContentLoaded', () => {
  renderBrandsAZ();
  setupBrandsScrollHover();
  setupClickableSkills();
  setupClickableTools();
  setupCopyEmail();
  setupScrollHudAndReveals();
  initSpiderAssetsAndHangers();

  const scrollTransform = new ScrollTransformController({
    section: document.getElementById('main-frame'),
    canvas: document.getElementById('transformCanvas')
  });
  scrollTransform.init();

  const intro = new SpiderIntroController({
    introStage: document.getElementById('introStage'),
    canvas: document.getElementById('introCanvas'),
    portfolioWrapper: document.getElementById('portfolioWrapper'),
    onMainReveal: () => {
      scrollTransform.startRestSequence();
      scrollTransform.handleResize();
      scrollTransform.handleScroll();
      scrollTransform.renderAtProgress(0, true);
    }
  });

  intro.init();

  document.getElementById('skipIntroBtn')?.addEventListener('click', () => {
    intro.skipToMainFrame();
  });

  document.getElementById('replayIntroBtn')?.addEventListener('click', () => {
    intro.playFromStart();
  });
});
