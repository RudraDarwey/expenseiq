/* ─── dashboard.js ────────────────────────────────────────────────────────── */
let lineChartInst = null;
let pieChartInst  = null;

async function loadDashboard() {
  try {
    const data = await api('/api/stats/dashboard');
    renderStats(data);
    renderBudget(data);
    renderRecentTransactions(data.recent_transactions);
    renderLineChart(data.daily_totals);
    renderPieChart(data.category_totals);
    renderBudgetAlert(data);
  } catch (e) {
    showToast('Failed to load dashboard data', 'error');
  }
}

function renderStats(data) {
  document.getElementById('todayTotal').textContent  = fmt(data.today_total);
  document.getElementById('weekTotal').textContent   = fmt(data.week_total);
  document.getElementById('monthTotal').textContent  = fmt(data.month_total);
  document.getElementById('budgetRemaining').textContent = fmt(data.budget_remaining);
}

function renderBudget(data) {
  if (!data.budget_amount) return;
  const card = document.getElementById('budgetCard');
  card.style.display = 'block';
  document.getElementById('budgetSubtitle').textContent =
    `${fmt(data.month_total)} spent of ${fmt(data.budget_amount)}`;
  document.getElementById('budgetPct').textContent = `${data.budget_percentage}%`;

  const bar = document.getElementById('budgetProgressBar');
  const pct = Math.min(data.budget_percentage, 100);
  bar.style.width = pct + '%';
  bar.className = 'progress-bar ' +
    (pct >= 100 ? 'red' : pct >= 80 ? 'yellow' : 'green');
}

function renderBudgetAlert(data) {
  const el = document.getElementById('budgetAlert');
  if (!data.budget_amount) return;
  if (data.budget_percentage >= 100) {
    el.style.display = 'flex';
    el.className = 'alert-banner danger';
    el.innerHTML = `<i class="fas fa-triangle-exclamation"></i>
      <strong>Budget Exceeded!</strong>&nbsp;You've spent ${fmt(data.month_total)} out of ${fmt(data.budget_amount)}.`;
  } else if (data.budget_percentage >= 80) {
    el.style.display = 'flex';
    el.className = 'alert-banner warning';
    el.innerHTML = `<i class="fas fa-triangle-exclamation"></i>
      <strong>Budget Warning:</strong>&nbsp;You've used ${data.budget_percentage}% of your budget.`;
  }
}

function renderRecentTransactions(transactions) {
  const container = document.getElementById('recentTable');
  if (!transactions || transactions.length === 0) {
    container.innerHTML = `<div class="empty-state">
      <i class="fas fa-receipt"></i>
      <p>No transactions yet. <a href="/add-expense" class="text-primary">Add your first expense!</a></p>
    </div>`;
    return;
  }
  container.innerHTML = `
    <div class="table-responsive">
      <table class="data-table">
        <thead>
          <tr>
            <th>Date</th><th>Description</th>
            <th>Category</th><th>Amount</th><th>Method</th>
          </tr>
        </thead>
        <tbody>
          ${transactions.map(t => `
          <tr>
            <td>${fmtDate(t.date)}</td>
            <td>${t.description || '—'}</td>
            <td>${categoryBadge(t.category)}</td>
            <td class="fw-bold">${fmt(t.amount)}</td>
            <td class="text-muted">${t.payment_method}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

function renderLineChart(dailyTotals) {
  const ctx = document.getElementById('lineChart').getContext('2d');
  if (lineChartInst) lineChartInst.destroy();
  const isDark = document.documentElement.dataset.theme === 'dark';
  const gridColor = isDark ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.06)';

  lineChartInst = new Chart(ctx, {
    type: 'line',
    data: {
      labels: dailyTotals.map(d => {
        const dt = new Date(d.date + 'T00:00:00');
        return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      }),
      datasets: [{
        label: 'Daily Spending',
        data: dailyTotals.map(d => d.total),
        borderColor: '#4F46E5',
        backgroundColor: 'rgba(79,70,229,.12)',
        borderWidth: 2.5,
        pointRadius: 4,
        pointBackgroundColor: '#4F46E5',
        fill: true,
        tension: 0.4
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { color: gridColor }, ticks: { font: { size: 11 } } },
        y: {
          grid: { color: gridColor },
          ticks: { callback: v => '₹' + v.toFixed(0) }
        }
      }
    }
  });
}

function renderPieChart(catTotals) {
  const ctx = document.getElementById('pieChart').getContext('2d');
  if (pieChartInst) pieChartInst.destroy();
  if (!catTotals || catTotals.length === 0) {
    ctx.canvas.parentElement.innerHTML = `<div class="empty-state">
      <i class="fas fa-chart-pie"></i><p>No data this month</p></div>`;
    return;
  }

  pieChartInst = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: catTotals.map(c => c.category),
      datasets: [{
        data: catTotals.map(c => c.total),
        backgroundColor: catTotals.map(c => getCatColor(c.category, 0.85)),
        borderColor: catTotals.map(c => getCatColor(c.category)),
        borderWidth: 1.5
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      cutout: '60%',
      plugins: {
        legend: {
          position: 'right',
          labels: { boxWidth: 12, padding: 12, font: { size: 11 } }
        },
        tooltip: {
          callbacks: {
            label: ctx => ` ${ctx.label}: ₹${ctx.raw.toFixed(2)}`
          }
        }
      }
    }
  });
}

// Reload chart on theme change
document.getElementById('themeToggle').addEventListener('click', () => {
  setTimeout(loadDashboard, 300);
});

loadDashboard();
