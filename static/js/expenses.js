/* ─── expenses.js ─────────────────────────────────────────────────────────── */
let currentPage = 1;
let totalPages  = 1;
let sortBy      = 'date';
let sortOrder   = 'desc';
let expenses    = [];

const searchInput      = document.getElementById('searchInput');
const filterCategory   = document.getElementById('filterCategory');
const filterStart      = document.getElementById('filterStart');
const filterEnd        = document.getElementById('filterEnd');
const clearFiltersBtn  = document.getElementById('clearFiltersBtn');
const tableContainer   = document.getElementById('tableContainer');
const paginationEl     = document.getElementById('pagination');
const exportCsvBtn     = document.getElementById('exportCsvBtn');
const exportExcelBtn   = document.getElementById('exportExcelBtn');

// Debounce search input
let searchTimer;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { currentPage = 1; loadExpenses(); }, 350);
});

[filterCategory, filterStart, filterEnd].forEach(el => {
  el.addEventListener('change', () => { currentPage = 1; loadExpenses(); });
});

clearFiltersBtn.addEventListener('click', () => {
  searchInput.value = '';
  filterCategory.value = '';
  filterStart.value = '';
  filterEnd.value = '';
  currentPage = 1;
  loadExpenses();
});

async function loadExpenses() {
  const params = new URLSearchParams({
    page: currentPage, per_page: 15,
    search: searchInput.value,
    category: filterCategory.value,
    start_date: filterStart.value,
    end_date: filterEnd.value,
    sort_by: sortBy, sort_order: sortOrder
  });

  try {
    const data = await api('/api/expenses?' + params);
    expenses   = data.expenses;
    totalPages = data.pages;
    renderTable(data);
    renderPagination(data);
    updateFilteredTotal(data.expenses);
  } catch (e) {
    tableContainer.innerHTML = `<div class="empty-state"><i class="fas fa-exclamation-circle text-danger"></i><p>Failed to load expenses</p></div>`;
  }
}

function renderTable(data) {
  if (!data.expenses.length) {
    tableContainer.innerHTML = `<div class="empty-state">
      <i class="fas fa-receipt"></i>
      <p>No expenses found. Try adjusting your filters.</p>
    </div>`;
    return;
  }

  const sortIcon = col => `<span class="sort-icon">${sortBy===col ? (sortOrder==='asc'?'↑':'↓') : ''}</span>`;

  tableContainer.innerHTML = `
    <div class="table-responsive">
      <table class="data-table" id="mainTable">
        <thead>
          <tr>
            <th data-col="date">Date ${sortIcon('date')}</th>
            <th data-col="amount">Amount ${sortIcon('amount')}</th>
            <th data-col="category">Category ${sortIcon('category')}</th>
            <th data-col="description">Description ${sortIcon('description')}</th>
            <th data-col="payment_method">Method ${sortIcon('payment_method')}</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${data.expenses.map(e => renderRow(e)).join('')}
        </tbody>
        <tfoot>
          <tr style="background:var(--bg);font-weight:700">
            <td colspan="1">Total (page)</td>
            <td>${fmt(data.expenses.reduce((s,e) => s + e.amount, 0))}</td>
            <td colspan="4"></td>
          </tr>
        </tfoot>
      </table>
    </div>`;

  // Sort headers
  tableContainer.querySelectorAll('th[data-col]').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.dataset.col;
      if (sortBy === col) {
        sortOrder = sortOrder === 'asc' ? 'desc' : 'asc';
      } else {
        sortBy = col;
        sortOrder = 'asc';
      }
      loadExpenses();
    });
  });

  // Action buttons
  tableContainer.querySelectorAll('.edit-btn').forEach(btn => {
    btn.addEventListener('click', () => openEditModal(btn.dataset.id));
  });
  tableContainer.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', () => confirmDelete(btn.dataset.id));
  });
}

function renderRow(e) {
  return `<tr id="row-${e.id}">
    <td>${fmtDate(e.date)}</td>
    <td class="fw-bold">${fmt(e.amount)}</td>
    <td>${categoryBadge(e.category)}</td>
    <td class="text-muted">${e.description || '—'}</td>
    <td>${e.payment_method}</td>
    <td>
      <div style="display:flex;gap:6px">
        <button class="btn btn-outline btn-sm btn-icon edit-btn" data-id="${e.id}" title="Edit">
          <i class="fas fa-pen"></i>
        </button>
        <button class="btn btn-danger btn-sm btn-icon delete-btn" data-id="${e.id}" title="Delete">
          <i class="fas fa-trash"></i>
        </button>
      </div>
    </td>
  </tr>`;
}

function renderPagination(data) {
  if (data.pages <= 1) { paginationEl.innerHTML = ''; return; }
  let html = `<button class="page-btn" onclick="goPage(${currentPage - 1})" ${currentPage === 1 ? 'disabled' : ''}>
    <i class="fas fa-chevron-left"></i></button>`;
  for (let i = 1; i <= data.pages; i++) {
    if (i === 1 || i === data.pages || (i >= currentPage - 2 && i <= currentPage + 2)) {
      html += `<button class="page-btn ${i === currentPage ? 'active' : ''}" onclick="goPage(${i})">${i}</button>`;
    } else if (i === currentPage - 3 || i === currentPage + 3) {
      html += `<span style="padding:0 6px;color:var(--text-muted)">…</span>`;
    }
  }
  html += `<button class="page-btn" onclick="goPage(${currentPage + 1})" ${currentPage === data.pages ? 'disabled' : ''}>
    <i class="fas fa-chevron-right"></i></button>`;
  paginationEl.innerHTML = html;
}

window.goPage = (p) => {
  if (p < 1 || p > totalPages) return;
  currentPage = p;
  loadExpenses();
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

function updateFilteredTotal(exps) {
  const total = exps.reduce((s, e) => s + e.amount, 0);
  document.getElementById('sumFiltered').textContent = fmt(total);
}

// ── Edit Modal ─────────────────────────────────────────────────────────────
function openEditModal(id) {
  const exp = expenses.find(e => e.id == id);
  if (!exp) return;

  const tpl = document.getElementById('editFormTpl').content.cloneNode(true);
  const form = tpl.querySelector('#editForm');
  form.querySelector('[name=date]').value           = exp.date;
  form.querySelector('[name=amount]').value         = exp.amount;
  form.querySelector('[name=category]').value       = exp.category;
  form.querySelector('[name=payment_method]').value = exp.payment_method;
  form.querySelector('[name=description]').value    = exp.description;

  openModal('Edit Expense', form.outerHTML,
    `<button class="btn btn-outline" onclick="closeModal()">Cancel</button>
     <button class="btn btn-primary" id="saveEditBtn">Save Changes</button>`);

  document.getElementById('saveEditBtn').addEventListener('click', async () => {
    const f = document.getElementById('editForm');
    const payload = {
      date: f.querySelector('[name=date]').value,
      amount: parseFloat(f.querySelector('[name=amount]').value),
      category: f.querySelector('[name=category]').value,
      payment_method: f.querySelector('[name=payment_method]').value,
      description: f.querySelector('[name=description]').value
    };
    try {
      const data = await api(`/api/expenses/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      if (data.success) {
        showToast('Expense updated', 'success');
        closeModal();
        loadExpenses();
      }
    } catch (e) {
      showToast('Failed to update', 'error');
    }
  });
}

function confirmDelete(id) {
  openModal('Delete Expense',
    '<p>Are you sure you want to delete this expense? This action cannot be undone.</p>',
    `<button class="btn btn-outline" onclick="closeModal()">Cancel</button>
     <button class="btn btn-danger" id="confirmDeleteBtn"><i class="fas fa-trash"></i> Delete</button>`);

  document.getElementById('confirmDeleteBtn').addEventListener('click', async () => {
    try {
      const data = await api(`/api/expenses/${id}`, { method: 'DELETE' });
      if (data.success) {
        showToast('Expense deleted', 'success');
        closeModal();
        loadExpenses();
      }
    } catch (e) {
      showToast('Failed to delete', 'error');
    }
  });
}

// ── Export ─────────────────────────────────────────────────────────────────
function buildExportParams() {
  const p = new URLSearchParams();
  if (filterStart.value)    p.append('start_date', filterStart.value);
  if (filterEnd.value)      p.append('end_date', filterEnd.value);
  if (filterCategory.value) p.append('category', filterCategory.value);
  return p.toString();
}

exportCsvBtn.addEventListener('click', () => {
  window.location.href = '/api/export/csv?' + buildExportParams();
});
exportExcelBtn.addEventListener('click', () => {
  window.location.href = '/api/export/excel?' + buildExportParams();
});

// ── Dashboard summary totals ───────────────────────────────────────────────
async function loadSummaryTotals() {
  try {
    const data = await api('/api/stats/dashboard');
    document.getElementById('sumDaily').textContent   = fmt(data.today_total);
    document.getElementById('sumWeekly').textContent  = fmt(data.week_total);
    document.getElementById('sumMonthly').textContent = fmt(data.month_total);
  } catch (e) {}
}

loadExpenses();
loadSummaryTotals();
