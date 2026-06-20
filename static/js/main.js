/* ─── main.js — Global utilities & layout ────────────────────────────────── */

// ── Theme ──────────────────────────────────────────────────────────────────
const themeToggle = document.getElementById('themeToggle');
const themeIcon   = document.getElementById('themeIcon');
const html        = document.documentElement;

function applyTheme(theme) {
  html.dataset.theme = theme;
  localStorage.setItem('theme', theme);
  if (theme === 'dark') {
    themeIcon.className = 'fas fa-sun';
  } else {
    themeIcon.className = 'fas fa-moon';
  }
}

(function initTheme() {
  const saved = localStorage.getItem('theme') || 'light';
  applyTheme(saved);
})();

themeToggle && themeToggle.addEventListener('click', () => {
  applyTheme(html.dataset.theme === 'dark' ? 'light' : 'dark');
});

// ── Sidebar ────────────────────────────────────────────────────────────────
const sidebar        = document.getElementById('sidebar');
const sidebarOverlay = document.getElementById('sidebarOverlay');
const menuToggle     = document.getElementById('menuToggle');
const sidebarClose   = document.getElementById('sidebarClose');

function openSidebar() {
  sidebar.classList.add('open');
  sidebarOverlay.classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeSidebar() {
  sidebar.classList.remove('open');
  sidebarOverlay.classList.remove('active');
  document.body.style.overflow = '';
}

menuToggle     && menuToggle.addEventListener('click', openSidebar);
sidebarClose   && sidebarClose.addEventListener('click', closeSidebar);
sidebarOverlay && sidebarOverlay.addEventListener('click', closeSidebar);

// ── Date Display ───────────────────────────────────────────────────────────
const dateEl = document.getElementById('currentDate');
if (dateEl) {
  dateEl.textContent = new Date().toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
  });
}

// ── Modal ──────────────────────────────────────────────────────────────────
const modalOverlay = document.getElementById('modalOverlay');
const globalModal  = document.getElementById('globalModal');
const modalClose   = document.getElementById('modalClose');
const modalTitle   = document.getElementById('modalTitle');
const modalBody    = document.getElementById('modalBody');
const modalFooter  = document.getElementById('modalFooter');

function openModal(title, bodyHTML, footerHTML = '') {
  modalTitle.textContent = title;
  modalBody.innerHTML    = bodyHTML;
  modalFooter.innerHTML  = footerHTML;
  modalOverlay.classList.add('active');
}

function closeModal() {
  modalOverlay.classList.remove('active');
}

modalClose   && modalClose.addEventListener('click', closeModal);
modalOverlay && modalOverlay.addEventListener('click', (e) => {
  if (e.target === modalOverlay) closeModal();
});

// ── Toast ──────────────────────────────────────────────────────────────────
const toastContainer = document.getElementById('toastContainer');

function showToast(message, type = 'info', duration = 3500) {
  const icons = { success: 'fa-circle-check', error: 'fa-circle-xmark',
                  warning: 'fa-triangle-exclamation', info: 'fa-circle-info' };
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<i class="fas ${icons[type] || icons.info}"></i><span>${message}</span>`;
  toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.animation = 'toastOut .3s ease forwards';
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// ── API helper ─────────────────────────────────────────────────────────────
async function api(url, options = {}) {
  try {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options
    });
    if (res.status === 401) {
      window.location.href = '/login';
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    console.error('API error:', err);
    throw err;
  }
}

// ── Currency formatter (Indian Rupee) ─────────────────────────────────────
function fmt(amount) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(amount || 0);
}

// ── Category badge HTML ────────────────────────────────────────────────────
function categoryBadge(cat) {
  const icons = {
    Food: 'fa-utensils', Travel: 'fa-plane', Shopping: 'fa-bag-shopping',
    Bills: 'fa-file-invoice-dollar', Education: 'fa-graduation-cap',
    Entertainment: 'fa-film', Health: 'fa-heart-pulse', Other: 'fa-tag'
  };
  const icon = icons[cat] || 'fa-tag';
  return `<span class="badge badge-${cat.toLowerCase()}"><i class="fas ${icon}"></i>${cat}</span>`;
}

// ── Date formatting ────────────────────────────────────────────────────────
function fmtDate(iso) {
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-US',
    { month: 'short', day: 'numeric', year: 'numeric' });
}

// ── Category colors for charts ─────────────────────────────────────────────
const CAT_COLORS = {
  Food: '#EF4444', Travel: '#0EA5E9', Shopping: '#A855F7',
  Bills: '#F59E0B', Education: '#4F46E5', Entertainment: '#EC4899',
  Health: '#10B981', Other: '#64748B'
};

function getCatColor(cat, alpha = 1) {
  const hex = CAT_COLORS[cat] || '#64748B';
  const r = parseInt(hex.slice(1,3), 16);
  const g = parseInt(hex.slice(3,5), 16);
  const b = parseInt(hex.slice(5,7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

// ── Chart.js default config ────────────────────────────────────────────────
Chart.defaults.font.family = "'Inter', sans-serif";
Chart.defaults.color = getComputedStyle(document.documentElement)
  .getPropertyValue('--text-muted').trim() || '#64748B';

// Expose globals
window.showToast  = showToast;
window.openModal  = openModal;
window.closeModal = closeModal;
window.api        = api;
window.fmt        = fmt;
window.fmtDate    = fmtDate;
window.categoryBadge = categoryBadge;
window.getCatColor   = getCatColor;
window.CAT_COLORS    = CAT_COLORS;
