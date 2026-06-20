/* ─── reports.js ──────────────────────────────────────────────────────────── */
let charts = {};

// ── Tabs ───────────────────────────────────────────────────────────────────
const tabs = ['monthly','weekly','daily','category','trends'];
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => {
      b.className = 'btn btn-outline tab-btn';
    });
    btn.className = 'btn btn-primary tab-btn';
    tabs.forEach(t => document.getElementById('tab-' + t).style.display = 'none');
    const tab = btn.dataset.tab;
    document.getElementById('tab-' + tab).style.display = 'block';
    loaders[tab] && loaders[tab]();
  });
});

// ── Year selector ──────────────────────────────────────────────────────────
const yearSel = document.getElementById('yearSelect');
const currentYear = new Date().getFullYear();
for (let y = currentYear; y >= currentYear - 4; y--) {
  const opt = document.createElement('option');
  opt.value = y; opt.textContent = y;
  yearSel.appendChild(opt);
}
document.getElementById('monthSelect').value = new Date().getMonth() + 1;

// ── Chart helper ───────────────────────────────────────────────────────────
function mkChart(id, config) {
  if (charts[id]) charts[id].destroy();
  const ctx = document.getElementById(id);
  if (!ctx) return;
  charts[id] = new Chart(ctx.getContext('2d'), config);
  return charts[id];
}

const isDark = () => document.documentElement.dataset.theme === 'dark';
const gridColor = () => isDark() ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.06)';

// ── Monthly ────────────────────────────────────────────────────────────────
async function loadMonthly() {
  const month = document.getElementById('monthSelect').value;
  const year  = document.getElementById('yearSelect').value;
  try {
    const data = await api(`/api/reports/monthly?month=${month}&year=${year}`);
    document.getElementById('monthlyTotal').textContent = fmt(data.total);
    document.getElementById('monthlyCount').textContent = data.expenses.length;

    const cats = Object.entries(data.category_breakdown || {});
    mkChart('monthlyPieChart', {
      type: 'doughnut',
      data: {
        labels: cats.map(c => c[0]),
        datasets: [{
          data: cats.map(c => c[1]),
          backgroundColor: cats.map(c => getCatColor(c[0], .85)),
          borderWidth: 1.5
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '58%',
        plugins: { legend: { position: 'right', labels: { boxWidth: 12, font: { size: 11 } } } }
      }
    });

    const weeks = Object.entries(data.week_breakdown || {});
    mkChart('monthlyBarChart', {
      type: 'bar',
      data: {
        labels: weeks.map(w => w[0]),
        datasets: [{
          label: 'Amount (₹)',
          data: weeks.map(w => w[1]),
          backgroundColor: 'rgba(79,70,229,.75)',
          borderRadius: 6
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { color: gridColor() } },
          y: { grid: { color: gridColor() }, ticks: { callback: v => '₹' + v } }
        }
      }
    });
  } catch (e) { showToast('Failed to load monthly report', 'error'); }
}

document.getElementById('loadMonthlyBtn').addEventListener('click', loadMonthly);

// ── Weekly ─────────────────────────────────────────────────────────────────
async function loadWeekly() {
  try {
    const data = await api('/api/reports/weekly');
    const statsEl = document.getElementById('weeklyStats');
    statsEl.innerHTML = `
      <div class="stat-card blue">
        <div class="stat-icon blue"><i class="fas fa-calendar-week"></i></div>
        <div class="stat-value">${fmt(data.total)}</div>
        <div class="stat-label">Week Total (${data.week_start} to ${data.week_end})</div>
      </div>
      <div class="stat-card cyan">
        <div class="stat-icon cyan"><i class="fas fa-receipt"></i></div>
        <div class="stat-value">${data.expenses.length}</div>
        <div class="stat-label">Transactions</div>
      </div>`;

    const days = Object.entries(data.daily_breakdown || {}).sort();
    mkChart('weeklyBarChart', {
      type: 'bar',
      data: {
        labels: days.map(d => fmtDate(d[0])),
        datasets: [{
          label: 'Daily Spending',
          data: days.map(d => d[1]),
          backgroundColor: 'rgba(14,165,233,.75)',
          borderRadius: 6
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { color: gridColor() } },
          y: { grid: { color: gridColor() }, ticks: { callback: v => '₹' + v } }
        }
      }
    });

    const cats = Object.entries(data.category_breakdown || {});
    mkChart('weeklyPieChart', {
      type: 'doughnut',
      data: {
        labels: cats.map(c => c[0]),
        datasets: [{
          data: cats.map(c => c[1]),
          backgroundColor: cats.map(c => getCatColor(c[0], .85)),
          borderWidth: 1.5
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '58%',
        plugins: { legend: { position: 'right', labels: { boxWidth: 12, font: { size: 11 } } } }
      }
    });
  } catch (e) { showToast('Failed to load weekly report', 'error'); }
}

// ── Daily ──────────────────────────────────────────────────────────────────
const dailyPicker = document.getElementById('dailyDatePicker');
dailyPicker.valueAsDate = new Date();

async function loadDaily() {
  const d = dailyPicker.value;
  if (!d) return;
  try {
    const data = await api(`/api/reports/daily?date=${d}`);
    document.getElementById('dailyStats').innerHTML = `
      <div class="stat-card blue">
        <div class="stat-icon blue"><i class="fas fa-sun"></i></div>
        <div class="stat-value">${fmt(data.total)}</div>
        <div class="stat-label">Total for ${fmtDate(data.date)}</div>
      </div>
      <div class="stat-card cyan">
        <div class="stat-icon cyan"><i class="fas fa-receipt"></i></div>
        <div class="stat-value">${data.expenses.length}</div>
        <div class="stat-label">Transactions</div>
      </div>`;

    if (!data.expenses.length) {
      document.getElementById('dailyTable').innerHTML = `<div class="card-body"><div class="empty-state">
        <i class="fas fa-receipt"></i><p>No expenses on this date</p></div></div>`;
      return;
    }

    document.getElementById('dailyTable').innerHTML = `
      <div class="table-responsive">
        <table class="data-table">
          <thead><tr><th>Description</th><th>Category</th><th>Amount</th><th>Method</th></tr></thead>
          <tbody>
            ${data.expenses.map(e => `<tr>
              <td>${e.description || '—'}</td>
              <td>${categoryBadge(e.category)}</td>
              <td class="fw-bold">${fmt(e.amount)}</td>
              <td>${e.payment_method}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  } catch (e) { showToast('Failed to load daily report', 'error'); }
}

document.getElementById('loadDailyBtn').addEventListener('click', loadDaily);

// ── Category ───────────────────────────────────────────────────────────────
const today = new Date();
document.getElementById('catEndDate').valueAsDate = today;
document.getElementById('catStartDate').valueAsDate = new Date(today.getFullYear(), today.getMonth(), 1);

async function loadCategory() {
  const start = document.getElementById('catStartDate').value;
  const end   = document.getElementById('catEndDate').value;
  try {
    const data = await api(`/api/reports/category?start_date=${start}&end_date=${end}`);
    const cats = Object.entries(data.category_data).sort((a, b) => b[1].total - a[1].total);

    mkChart('catBarChart', {
      type: 'bar',
      data: {
        labels: cats.map(c => c[0]),
        datasets: [{
          label: 'Total (₹)',
          data: cats.map(c => c[1].total),
          backgroundColor: cats.map(c => getCatColor(c[0], .8)),
          borderRadius: 6
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { color: gridColor() }, ticks: { callback: v => '₹' + v } },
          y: { grid: { color: gridColor() } }
        }
      }
    });

    const grandTotal = cats.reduce((s, c) => s + c[1].total, 0);
    document.getElementById('catBreakdown').innerHTML = cats.map(([cat, d]) => `
      <div style="margin-bottom:14px">
        <div class="flex-between mb-0" style="margin-bottom:4px">
          ${categoryBadge(cat)}
          <span class="fw-bold">${fmt(d.total)}</span>
        </div>
        <div class="progress-bar-wrap" style="height:6px">
          <div class="progress-bar green" style="width:${grandTotal?(d.total/grandTotal*100):0}%;
               background:${getCatColor(cat)}"></div>
        </div>
        <span class="text-muted" style="font-size:.75rem">${d.count} transactions</span>
      </div>`).join('');
  } catch (e) { showToast('Failed to load category report', 'error'); }
}

document.getElementById('loadCatBtn').addEventListener('click', loadCategory);

// ── Trends ─────────────────────────────────────────────────────────────────
async function loadTrends() {
  try {
    const data = await api('/api/stats/trends');
    mkChart('trendLineChart', {
      type: 'line',
      data: {
        labels: data.trends.map(t => t.month),
        datasets: [{
          label: 'Monthly Spending',
          data: data.trends.map(t => t.total),
          borderColor: '#4F46E5',
          backgroundColor: 'rgba(79,70,229,.12)',
          borderWidth: 2.5,
          pointRadius: 5,
          pointBackgroundColor: '#4F46E5',
          fill: true,
          tension: 0.4
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { color: gridColor() } },
          y: { grid: { color: gridColor() }, ticks: { callback: v => '₹' + v } }
        }
      }
    });
  } catch (e) { showToast('Failed to load trends', 'error'); }
}

// ── PDF Export ─────────────────────────────────────────────────────────────
document.getElementById('exportPdfBtn').addEventListener('click', () => {
  const month = document.getElementById('monthSelect').value;
  const year  = document.getElementById('yearSelect').value;
  window.location.href = `/api/export/pdf?month=${month}&year=${year}`;
});

// ── Loaders map ────────────────────────────────────────────────────────────
const loaders = {
  monthly:  loadMonthly,
  weekly:   loadWeekly,
  daily:    loadDaily,
  category: loadCategory,
  trends:   loadTrends
};

// Initial load
loadMonthly();
