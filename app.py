import os
import csv
import io
import hashlib
from datetime import datetime, date, timedelta
from functools import wraps
from dateutil.relativedelta import relativedelta
from flask import (Flask, render_template, request, jsonify,
                   send_file, redirect, url_for, session)
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import func, extract
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.platypus import (SimpleDocTemplate, Table, TableStyle,
                                Paragraph, Spacer)
from reportlab.lib.styles import getSampleStyleSheet

app = Flask(__name__)

# ── Production-aware config ────────────────────────────────────────────────
_base = os.path.abspath(os.path.dirname(__file__))

# Render mounts a persistent disk at /opt/render/project/src/instance
# Locally falls back to the standard ./instance/ folder
_instance = os.environ.get(
    'INSTANCE_PATH',
    os.path.join(_base, 'instance')
)
os.makedirs(_instance, exist_ok=True)

app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY', 'expenseiq-dev-secret-change-me')
app.config['SQLALCHEMY_DATABASE_URI'] = f"sqlite:///{os.path.join(_instance, 'expenses.db')}"
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['UPLOAD_FOLDER'] = os.path.join(_base, 'static', 'uploads')
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

db = SQLAlchemy(app)

CATEGORIES = ['Food', 'Travel', 'Shopping', 'Bills', 'Education',
               'Entertainment', 'Health', 'Other']
PAYMENT_METHODS = ['Cash', 'Credit Card', 'Debit Card', 'UPI',
                   'Net Banking', 'Other']

# ─── Helpers ───────────────────────────────────────────────────────────────

def hash_pw(pw):
    return hashlib.sha256(pw.encode()).hexdigest()

def verify_pw(pw, hashed):
    return hashlib.sha256(pw.encode()).hexdigest() == hashed

def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            if request.path.startswith('/api/'):
                return jsonify({'error': 'Unauthorized'}), 401
            return redirect(url_for('login'))
        return f(*args, **kwargs)
    return decorated

def current_uid():
    return session['user_id']

# ─── Models ────────────────────────────────────────────────────────────────

class User(db.Model):
    id           = db.Column(db.Integer, primary_key=True)
    name         = db.Column(db.String(100), nullable=False)
    email        = db.Column(db.String(150), unique=True, nullable=False)
    password     = db.Column(db.String(64), nullable=False)
    created_at   = db.Column(db.DateTime, default=datetime.utcnow)
    expenses     = db.relationship('Expense', backref='owner', lazy=True,
                                   cascade='all, delete-orphan')
    budgets      = db.relationship('Budget',  backref='owner', lazy=True,
                                   cascade='all, delete-orphan')

    def to_dict(self):
        return {'id': self.id, 'name': self.name, 'email': self.email}


class Expense(db.Model):
    id                 = db.Column(db.Integer, primary_key=True)
    user_id            = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    date               = db.Column(db.Date, nullable=False, default=date.today)
    amount             = db.Column(db.Float, nullable=False)
    category           = db.Column(db.String(50), nullable=False)
    description        = db.Column(db.String(255), default='')
    payment_method     = db.Column(db.String(50), default='Cash')
    receipt_image      = db.Column(db.String(255), default='')
    is_recurring       = db.Column(db.Boolean, default=False)
    recurring_interval = db.Column(db.String(20), default='')
    created_at         = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'date': self.date.isoformat(),
            'amount': self.amount,
            'category': self.category,
            'description': self.description,
            'payment_method': self.payment_method,
            'receipt_image': self.receipt_image,
            'is_recurring': self.is_recurring,
            'recurring_interval': self.recurring_interval,
            'created_at': self.created_at.isoformat()
        }


class Budget(db.Model):
    id         = db.Column(db.Integer, primary_key=True)
    user_id    = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    month      = db.Column(db.Integer, nullable=False)
    year       = db.Column(db.Integer, nullable=False)
    amount     = db.Column(db.Float, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {'id': self.id, 'month': self.month,
                'year': self.year, 'amount': self.amount}

# ─── Auth Routes ───────────────────────────────────────────────────────────

@app.route('/login', methods=['GET'])
def login():
    if 'user_id' in session:
        return redirect(url_for('dashboard'))
    return render_template('login.html')

@app.route('/register', methods=['GET'])
def register():
    if 'user_id' in session:
        return redirect(url_for('dashboard'))
    return render_template('register.html')

@app.route('/api/auth/register', methods=['POST'])
def api_register():
    data  = request.get_json()
    name  = (data.get('name') or '').strip()
    email = (data.get('email') or '').strip().lower()
    pw    = data.get('password') or ''

    if not name or not email or not pw:
        return jsonify({'error': 'All fields are required'}), 400
    if len(pw) < 6:
        return jsonify({'error': 'Password must be at least 6 characters'}), 400
    if User.query.filter_by(email=email).first():
        return jsonify({'error': 'Email already registered'}), 409

    user = User(name=name, email=email, password=hash_pw(pw))
    db.session.add(user)
    db.session.commit()
    session['user_id']   = user.id
    session['user_name'] = user.name
    return jsonify({'success': True, 'user': user.to_dict()}), 201

@app.route('/api/auth/login', methods=['POST'])
def api_login():
    data  = request.get_json()
    email = (data.get('email') or '').strip().lower()
    pw    = data.get('password') or ''

    user = User.query.filter_by(email=email).first()
    if not user or not verify_pw(pw, user.password):
        return jsonify({'error': 'Invalid email or password'}), 401

    session['user_id']   = user.id
    session['user_name'] = user.name
    return jsonify({'success': True, 'user': user.to_dict()})

@app.route('/api/auth/logout', methods=['POST'])
def api_logout():
    session.clear()
    return jsonify({'success': True})

@app.route('/api/auth/me', methods=['GET'])
@login_required
def api_me():
    user = User.query.get(current_uid())
    return jsonify({'user': user.to_dict()})

@app.route('/logout')
def logout():
    session.clear()
    return redirect(url_for('login'))

# ─── Page Routes (protected) ───────────────────────────────────────────────

@app.route('/')
@login_required
def dashboard():
    return render_template('dashboard.html',
                           user_name=session.get('user_name', ''))

@app.route('/add-expense')
@login_required
def add_expense():
    return render_template('add_expense.html',
                           categories=CATEGORIES,
                           payment_methods=PAYMENT_METHODS,
                           user_name=session.get('user_name', ''))

@app.route('/expenses')
@login_required
def expenses():
    return render_template('expenses.html',
                           categories=CATEGORIES,
                           payment_methods=PAYMENT_METHODS,
                           user_name=session.get('user_name', ''))

@app.route('/reports')
@login_required
def reports():
    return render_template('reports.html',
                           user_name=session.get('user_name', ''))

@app.route('/budget')
@login_required
def budget():
    return render_template('budget.html',
                           user_name=session.get('user_name', ''))

# ─── API: Expenses (user-scoped) ───────────────────────────────────────────

@app.route('/api/expenses', methods=['GET'])
@login_required
def get_expenses():
    uid      = current_uid()
    page     = request.args.get('page', 1, type=int)
    per_page = request.args.get('per_page', 15, type=int)
    search   = request.args.get('search', '')
    category = request.args.get('category', '')
    start_dt = request.args.get('start_date', '')
    end_dt   = request.args.get('end_date', '')
    sort_by  = request.args.get('sort_by', 'date')
    sort_ord = request.args.get('sort_order', 'desc')

    q = Expense.query.filter_by(user_id=uid)
    if search:   q = q.filter(Expense.description.ilike(f'%{search}%'))
    if category: q = q.filter(Expense.category == category)
    if start_dt: q = q.filter(Expense.date >= datetime.strptime(start_dt, '%Y-%m-%d').date())
    if end_dt:   q = q.filter(Expense.date <= datetime.strptime(end_dt, '%Y-%m-%d').date())

    col_map  = {'date': Expense.date, 'amount': Expense.amount,
                'category': Expense.category, 'description': Expense.description,
                'payment_method': Expense.payment_method}
    sort_col = col_map.get(sort_by, Expense.date)
    q = q.order_by(sort_col.asc() if sort_ord == 'asc' else sort_col.desc())

    total    = q.count()
    exps     = q.offset((page - 1) * per_page).limit(per_page).all()
    return jsonify({'expenses': [e.to_dict() for e in exps], 'total': total,
                    'pages': max(1, (total + per_page - 1) // per_page),
                    'current_page': page})


@app.route('/api/expenses', methods=['POST'])
@login_required
def create_expense():
    uid  = current_uid()
    data = request.form.to_dict()
    receipt_path = ''
    if 'receipt' in request.files:
        f = request.files['receipt']
        if f and f.filename:
            ext   = os.path.splitext(f.filename)[1].lower()
            fname = f"receipt_{uid}_{datetime.utcnow().strftime('%Y%m%d%H%M%S')}{ext}"
            fpath = os.path.join(app.config['UPLOAD_FOLDER'], fname)
            os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)
            f.save(fpath)
            receipt_path = fname

    expense = Expense(
        user_id=uid,
        date=datetime.strptime(data['date'], '%Y-%m-%d').date(),
        amount=float(data['amount']),
        category=data['category'],
        description=data.get('description', ''),
        payment_method=data.get('payment_method', 'Cash'),
        receipt_image=receipt_path,
        is_recurring=data.get('is_recurring') == 'true',
        recurring_interval=data.get('recurring_interval', '')
    )
    db.session.add(expense)
    db.session.commit()
    return jsonify({'success': True, 'expense': expense.to_dict()}), 201


@app.route('/api/expenses/<int:eid>', methods=['PUT'])
@login_required
def update_expense(eid):
    expense = Expense.query.filter_by(id=eid, user_id=current_uid()).first_or_404()
    data = request.get_json()
    if 'date'           in data: expense.date           = datetime.strptime(data['date'], '%Y-%m-%d').date()
    if 'amount'         in data: expense.amount         = float(data['amount'])
    if 'category'       in data: expense.category       = data['category']
    if 'description'    in data: expense.description    = data['description']
    if 'payment_method' in data: expense.payment_method = data['payment_method']
    db.session.commit()
    return jsonify({'success': True, 'expense': expense.to_dict()})


@app.route('/api/expenses/<int:eid>', methods=['DELETE'])
@login_required
def delete_expense(eid):
    expense = Expense.query.filter_by(id=eid, user_id=current_uid()).first_or_404()
    db.session.delete(expense)
    db.session.commit()
    return jsonify({'success': True})

# ─── API: Dashboard Stats (user-scoped) ───────────────────────────────────

@app.route('/api/stats/dashboard')
@login_required
def dashboard_stats():
    uid         = current_uid()
    today       = date.today()
    month_start = today.replace(day=1)
    week_start  = today - timedelta(days=today.weekday())

    def _sum(q): return db.session.query(func.sum(Expense.amount)).filter(
        Expense.user_id == uid, q).scalar() or 0

    today_total = _sum(Expense.date == today)
    week_total  = _sum(Expense.date >= week_start)
    month_total = _sum(Expense.date >= month_start)

    budget       = Budget.query.filter_by(user_id=uid, month=today.month, year=today.year).first()
    budget_amt   = budget.amount if budget else 0
    budget_rem   = max(0, budget_amt - month_total)
    budget_pct   = (month_total / budget_amt * 100) if budget_amt > 0 else 0

    recent = Expense.query.filter_by(user_id=uid).order_by(
        Expense.date.desc(), Expense.created_at.desc()).limit(5).all()

    cat_totals = db.session.query(Expense.category, func.sum(Expense.amount)).filter(
        Expense.user_id == uid, Expense.date >= month_start
    ).group_by(Expense.category).all()

    daily = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        t = db.session.query(func.sum(Expense.amount)).filter(
            Expense.user_id == uid, Expense.date == d).scalar() or 0
        daily.append({'date': d.isoformat(), 'total': round(t, 2)})

    return jsonify({
        'today_total': round(today_total, 2),
        'week_total':  round(week_total, 2),
        'month_total': round(month_total, 2),
        'budget_amount':    budget_amt,
        'budget_remaining': round(budget_rem, 2),
        'budget_percentage': round(budget_pct, 1),
        'recent_transactions': [e.to_dict() for e in recent],
        'category_totals': [{'category': c, 'total': round(t, 2)} for c, t in cat_totals],
        'daily_totals': daily
    })


# ─── API: Reports (user-scoped) ────────────────────────────────────────────

@app.route('/api/reports/<report_type>')
@login_required
def get_report(report_type):
    uid   = current_uid()
    today = date.today()

    if report_type == 'daily':
        target = request.args.get('date', today.isoformat())
        d      = datetime.strptime(target, '%Y-%m-%d').date()
        exps   = Expense.query.filter_by(user_id=uid).filter(Expense.date == d).all()
        total  = sum(e.amount for e in exps)
        cat_bd = {}
        for e in exps: cat_bd[e.category] = cat_bd.get(e.category, 0) + e.amount
        return jsonify({'type': 'daily', 'date': d.isoformat(), 'total': round(total, 2),
                        'expenses': [e.to_dict() for e in exps], 'category_breakdown': cat_bd})

    elif report_type == 'weekly':
        ws   = today - timedelta(days=today.weekday())
        we   = ws + timedelta(days=6)
        exps = Expense.query.filter_by(user_id=uid).filter(
            Expense.date >= ws, Expense.date <= we).all()
        total = sum(e.amount for e in exps)
        daily_bd = {}; cat_bd = {}
        for e in exps:
            daily_bd[e.date.isoformat()] = daily_bd.get(e.date.isoformat(), 0) + e.amount
            cat_bd[e.category]           = cat_bd.get(e.category, 0) + e.amount
        return jsonify({'type': 'weekly', 'week_start': ws.isoformat(), 'week_end': we.isoformat(),
                        'total': round(total, 2), 'daily_breakdown': daily_bd,
                        'category_breakdown': cat_bd, 'expenses': [e.to_dict() for e in exps]})

    elif report_type == 'monthly':
        month = request.args.get('month', today.month, type=int)
        year  = request.args.get('year',  today.year,  type=int)
        exps  = Expense.query.filter_by(user_id=uid).filter(
            extract('month', Expense.date) == month,
            extract('year',  Expense.date) == year).all()
        total = sum(e.amount for e in exps)
        cat_bd = {}; week_bd = {}
        for e in exps:
            cat_bd[e.category] = cat_bd.get(e.category, 0) + e.amount
            wk = f"Week {(e.date.day - 1) // 7 + 1}"
            week_bd[wk] = week_bd.get(wk, 0) + e.amount
        return jsonify({'type': 'monthly', 'month': month, 'year': year,
                        'total': round(total, 2), 'category_breakdown': cat_bd,
                        'week_breakdown': week_bd, 'expenses': [e.to_dict() for e in exps]})

    elif report_type == 'category':
        start = request.args.get('start_date', (today - timedelta(days=30)).isoformat())
        end   = request.args.get('end_date',   today.isoformat())
        exps  = Expense.query.filter_by(user_id=uid).filter(
            Expense.date >= start, Expense.date <= end).all()
        cat_data = {}
        for e in exps:
            if e.category not in cat_data:
                cat_data[e.category] = {'total': 0, 'count': 0, 'expenses': []}
            cat_data[e.category]['total']  += e.amount
            cat_data[e.category]['count']  += 1
            cat_data[e.category]['expenses'].append(e.to_dict())
        return jsonify({'type': 'category', 'start_date': start, 'end_date': end,
                        'category_data': cat_data})

    return jsonify({'error': 'Invalid report type'}), 400

# ─── API: Budget (user-scoped) ─────────────────────────────────────────────

@app.route('/api/budget', methods=['GET'])
@login_required
def get_budget():
    uid   = current_uid()
    today = date.today()
    month = request.args.get('month', today.month, type=int)
    year  = request.args.get('year',  today.year,  type=int)
    b     = Budget.query.filter_by(user_id=uid, month=month, year=year).first()
    if not b:
        return jsonify({'budget': None})
    spent = db.session.query(func.sum(Expense.amount)).filter(
        Expense.user_id == uid,
        extract('month', Expense.date) == month,
        extract('year',  Expense.date) == year).scalar() or 0
    remaining = max(0, b.amount - spent)
    pct       = (spent / b.amount * 100) if b.amount > 0 else 0
    return jsonify({'budget': b.to_dict(), 'spent': round(spent, 2),
                    'remaining': round(remaining, 2), 'percentage': round(pct, 1),
                    'warning': pct >= 80, 'exceeded': spent > b.amount})


@app.route('/api/budget', methods=['POST'])
@login_required
def set_budget():
    uid   = current_uid()
    data  = request.get_json()
    today = date.today()
    month  = data.get('month', today.month)
    year   = data.get('year',  today.year)
    amount = float(data['amount'])
    b = Budget.query.filter_by(user_id=uid, month=month, year=year).first()
    if b:
        b.amount = amount
    else:
        b = Budget(user_id=uid, month=month, year=year, amount=amount)
        db.session.add(b)
    db.session.commit()
    return jsonify({'success': True, 'budget': b.to_dict()})


@app.route('/api/budget/history')
@login_required
def budget_history():
    uid     = current_uid()
    budgets = Budget.query.filter_by(user_id=uid).order_by(
        Budget.year.desc(), Budget.month.desc()).all()
    result  = []
    for b in budgets:
        spent = db.session.query(func.sum(Expense.amount)).filter(
            Expense.user_id == uid,
            extract('month', Expense.date) == b.month,
            extract('year',  Expense.date) == b.year).scalar() or 0
        result.append({**b.to_dict(), 'spent': round(spent, 2),
                       'remaining': round(max(0, b.amount - spent), 2)})
    return jsonify({'budgets': result})


# ─── API: Stats Trends (user-scoped) ──────────────────────────────────────

@app.route('/api/stats/trends')
@login_required
def expense_trends():
    uid   = current_uid()
    today = date.today()
    data  = []
    for i in range(5, -1, -1):
        d = today - relativedelta(months=i)
        t = db.session.query(func.sum(Expense.amount)).filter(
            Expense.user_id == uid,
            extract('month', Expense.date) == d.month,
            extract('year',  Expense.date) == d.year).scalar() or 0
        data.append({'month': d.strftime('%b %Y'), 'total': round(t, 2)})
    return jsonify({'trends': data})


@app.route('/api/categories')
@login_required
def get_categories():
    return jsonify({'categories': CATEGORIES, 'payment_methods': PAYMENT_METHODS})

# ─── API: Export (user-scoped) ─────────────────────────────────────────────

@app.route('/api/export/csv')
@login_required
def export_csv():
    uid      = current_uid()
    start    = request.args.get('start_date', '')
    end      = request.args.get('end_date', '')
    category = request.args.get('category', '')
    q = Expense.query.filter_by(user_id=uid)
    if start:    q = q.filter(Expense.date >= start)
    if end:      q = q.filter(Expense.date <= end)
    if category: q = q.filter(Expense.category == category)
    exps = q.order_by(Expense.date.desc()).all()

    out = io.StringIO()
    w   = csv.writer(out)
    w.writerow(['Date', 'Amount (INR)', 'Category', 'Description', 'Payment Method'])
    for e in exps:
        w.writerow([e.date, e.amount, e.category, e.description, e.payment_method])
    out.seek(0)
    return send_file(io.BytesIO(out.getvalue().encode()), mimetype='text/csv',
                     as_attachment=True, download_name='expenses.csv')


@app.route('/api/export/excel')
@login_required
def export_excel():
    uid      = current_uid()
    start    = request.args.get('start_date', '')
    end      = request.args.get('end_date', '')
    category = request.args.get('category', '')
    q = Expense.query.filter_by(user_id=uid)
    if start:    q = q.filter(Expense.date >= start)
    if end:      q = q.filter(Expense.date <= end)
    if category: q = q.filter(Expense.category == category)
    exps = q.order_by(Expense.date.desc()).all()

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = 'Expenses'
    headers     = ['Date', 'Amount (₹)', 'Category', 'Description', 'Payment Method']
    hdr_fill    = PatternFill(start_color='4F46E5', end_color='4F46E5', fill_type='solid')
    hdr_font    = Font(color='FFFFFF', bold=True)
    for col, h in enumerate(headers, 1):
        cell            = ws.cell(row=1, column=col, value=h)
        cell.fill       = hdr_fill
        cell.font       = hdr_font
        cell.alignment  = Alignment(horizontal='center')
    for row, e in enumerate(exps, 2):
        ws.cell(row=row, column=1, value=str(e.date))
        ws.cell(row=row, column=2, value=e.amount)
        ws.cell(row=row, column=3, value=e.category)
        ws.cell(row=row, column=4, value=e.description)
        ws.cell(row=row, column=5, value=e.payment_method)
        if row % 2 == 0:
            for col in range(1, 6):
                ws.cell(row=row, column=col).fill = PatternFill(
                    start_color='F3F4F6', end_color='F3F4F6', fill_type='solid')
    ws.append([])
    ws.append(['', f'Total: ₹{sum(e.amount for e in exps):.2f}'])
    for col in ['A', 'B', 'C', 'D', 'E']:
        ws.column_dimensions[col].auto_size = True
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return send_file(buf,
                     mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                     as_attachment=True, download_name='expenses.xlsx')


@app.route('/api/export/pdf')
@login_required
def export_pdf():
    uid   = current_uid()
    today = date.today()
    month = request.args.get('month', today.month, type=int)
    year  = request.args.get('year',  today.year,  type=int)
    exps  = Expense.query.filter_by(user_id=uid).filter(
        extract('month', Expense.date) == month,
        extract('year',  Expense.date) == year).order_by(Expense.date).all()

    user  = User.query.get(uid)
    buf   = io.BytesIO()
    doc   = SimpleDocTemplate(buf, pagesize=A4)
    stl   = getSampleStyleSheet()
    elems = []
    elems.append(Paragraph(
        f'Expense Report — {datetime(year, month, 1).strftime("%B %Y")}', stl['Title']))
    elems.append(Paragraph(f'Account: {user.name}', stl['Normal']))
    elems.append(Spacer(1, 16))
    total = sum(e.amount for e in exps)
    elems.append(Paragraph(f'Total Expenses: ₹{total:,.2f}', stl['Heading2']))
    elems.append(Spacer(1, 12))

    rows = [['Date', 'Amount (₹)', 'Category', 'Description', 'Payment']]
    for e in exps:
        rows.append([str(e.date), f'₹{e.amount:,.2f}', e.category,
                     (e.description or '')[:35], e.payment_method])
    t = Table(rows, colWidths=[75, 80, 80, 175, 80])
    t.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#4F46E5')),
        ('TEXTCOLOR',  (0, 0), (-1, 0), colors.white),
        ('FONTNAME',   (0, 0), (-1, 0), 'Helvetica-Bold'),
        ('FONTSIZE',   (0, 0), (-1, 0), 10),
        ('ALIGN',      (0, 0), (-1, -1), 'CENTER'),
        ('GRID',       (0, 0), (-1, -1), 0.5, colors.grey),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1),
         [colors.white, colors.HexColor('#F3F4F6')]),
    ]))
    elems.append(t)
    doc.build(elems)
    buf.seek(0)
    return send_file(buf, mimetype='application/pdf', as_attachment=True,
                     download_name=f'report_{year}_{month:02d}.pdf')


# ─── Init & Run ────────────────────────────────────────────────────────────

with app.app_context():
    db.create_all()

if __name__ == '__main__':
    app.run(debug=True, port=5000)
