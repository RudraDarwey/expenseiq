/* ─── budget.js ───────────────────────────────────────────────────────────── */

// ── Year selectors ─────────────────────────────────────────────────────────
const now = new Date();
const yearSel = document.getElementById('budgetYear');
for (let y = now.getFullYear() + 1; y >= now.getFullYear() - 3; y--) {
  const o = document.createElement('option');
  o.value = y; o.textContent = y;
  if (y === now.getFullYear()) o.selected = true;
  yearSel.appendChild(o);
}
document.getElementById('budgetMonth').value = now.getMonth() + 1;

// ── Load current budget status ─────────────────────────────────────────────
async function loadBudgetStatus() {
  try {
    const data = await api(`/api/budget?month=${now.getMonth()+1}&year=${now.getFullYear()}`);
    const el = document.getElementById('budgetStatusCard');

    if (!data.budget) {
      el.innerHTML = `<div class="empty-state">
        <i class="fas fa-piggy-bank"></i>
        <p>No budget set for this month. Use the form to set one.</p>
      </div>`;
      return;
    }

    const pct = Math.min(data.percentage, 100);
    const barClass = pct >= 100 ? 'red' : pct >= 80 ? 'yellow' : 'green';

    el.innerHTML = `
      <div style="margin-bottom:20px">
        <div class="flex-between" style="margin-bottom:6px">
          <span class="text-muted" style="font-size:.875rem">Spent</span>
          <span class="fw-bold">${fmt(data.spent)} / ${fmt(data.budget.amount)}</span>
        </div>
        <div class="progress-bar-wrap" style="height:14px;border-radius:7px">
          <div class="progress-bar ${barClass}" style="width:${pct}%;border-radius:7px"></div>
        </div>
        <div class="flex-between mt-8">
          <span class="text-muted" style="font-size:.8rem">${data.percentage.toFixed(1)}% used</span>
          <span class="text-muted" style="font-size:.8rem">${fmt(data.remaining)} remaining</span>
        </div>
      </div>
      <div class="stat-grid" style="grid-template-columns:1fr 1fr;gap:12px">
        <div class="stat-card green" style="padding:14px">
          <div class="stat-value" style="font-size:1.4rem">${fmt(data.budget.amount)}</div>
          <div class="stat-label">Budget</div>
        </div>
        <div class="stat-card ${pct>=100?'red':pct>=80?'orange':'blue'}" style="padding:14px">
          <div class="stat-value" style="font-size:1.4rem">${fmt(data.spent)}</div>
          <div class="stat-label">Spent</div>
        </div>
      </div>`;

    // Alert banner
    const alertEl = document.getElementById('budgetAlert');
    if (data.exceeded) {
      alertEl.style.display = 'flex';
      alertEl.className = 'alert-banner danger';
      alertEl.innerHTML = `<i class="fas fa-triangle-exclamation"></i>
        <strong>Budget Exceeded!</strong>&nbsp;You have overspent by ${fmt(data.spent - data.budget.amount)} this month.`;
    } else if (data.warning) {
      alertEl.style.display = 'flex';
      alertEl.className = 'alert-banner warning';
      alertEl.innerHTML = `<i class="fas fa-triangle-exclamation"></i>
        <strong>Warning:</strong>&nbsp;You've used ${data.percentage.toFixed(1)}% of your monthly budget.`;
    }
  } catch (e) {
    showToast('Failed to load budget status', 'error');
  }
}

// ── Load budget history ────────────────────────────────────────────────────
async function loadBudgetHistory() {
  try {
    const data = await api('/api/budget/history');
    const el = document.getElementById('budgetHistoryTable');

    if (!data.budgets.length) {
      el.innerHTML = `<div class="empty-state card-body">
        <i class="fas fa-history"></i><p>No budget history yet</p></div>`;
      return;
    }

    el.innerHTML = `
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Period</th><th>Budget</th><th>Spent</th>
              <th>Remaining</th><th>Usage</th>
            </tr>
          </thead>
          <tbody>
            ${data.budgets.map(b => {
              const pct = b.amount > 0 ? Math.min((b.spent / b.amount * 100), 100) : 0;
              const barClass = pct >= 100 ? 'red' : pct >= 80 ? 'yellow' : 'green';
              const monthName = new Date(b.year, b.month - 1, 1)
                .toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
              return `<tr>
                <td class="fw-bold">${monthName}</td>
                <td>${fmt(b.amount)}</td>
                <td class="${b.spent > b.amount ? 'text-danger' : ''} fw-bold">${fmt(b.spent)}</td>
                <td class="${b.remaining === 0 ? 'text-danger' : 'text-success'}">${fmt(b.remaining)}</td>
                <td style="min-width:140px">
                  <div style="display:flex;align-items:center;gap:8px">
                    <div class="progress-bar-wrap" style="flex:1;margin:0;height:6px">
                      <div class="progress-bar ${barClass}" style="width:${pct}%"></div>
                    </div>
                    <span style="font-size:.78rem;min-width:38px;text-align:right;color:var(--text-muted)">
                      ${(b.amount > 0 ? (b.spent/b.amount*100) : 0).toFixed(0)}%
                    </span>
                  </div>
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
  } catch (e) { showToast('Failed to load history', 'error'); }
}

// ── Set Budget Form ────────────────────────────────────────────────────────
document.getElementById('budgetForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    month: parseInt(document.getElementById('budgetMonth').value),
    year: parseInt(document.getElementById('budgetYear').value),
    amount: parseFloat(document.getElementById('budgetAmount').value)
  };
  if (!payload.amount || payload.amount <= 0) {
    showToast('Please enter a valid budget amount', 'warning');
    return;
  }
  try {
    const data = await api('/api/budget', { method: 'POST', body: JSON.stringify(payload) });
    if (data.success) {
      showToast('Budget saved successfully!', 'success');
      loadBudgetStatus();
      loadBudgetHistory();
    }
  } catch (err) {
    showToast('Failed to save budget', 'error');
  }
});

loadBudgetStatus();
loadBudgetHistory();
