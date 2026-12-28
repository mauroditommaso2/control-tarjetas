let appData = {
    cards: [
        { id: 'c1', name: 'MASTERCARD COMAFI' },
        { id: 'c2', name: 'VISA COMAFI' },
        { id: 'c3', name: 'MERCADO PAGO' },
        { id: 'c4', name: 'VISA PROVINCIA' }
    ],
    items: [],
    payables: []
};

let viewStartMonth = getCurrentYearMonth();
const MONTHS_TO_SHOW = 12;
let currentTab = 'cards';
let editingSharedItemId = null;

document.addEventListener('DOMContentLoaded', () => {
    loadFromLocalStorage();
    setupEventListeners();
    renderAll();
    if (getGitHubConfig().token && getGitHubConfig().gistId) {
        loadFromGitHub();
    }
});

window.switchTab = function(tab) {
    currentTab = tab;
    document.getElementById('tab-cards').classList.toggle('active', tab === 'cards');
    document.getElementById('tab-debtors').classList.toggle('active', tab === 'debtors');
    document.getElementById('view-cards').classList.toggle('hidden', tab !== 'cards');
    document.getElementById('view-debtors').classList.toggle('hidden', tab !== 'debtors');
    renderAll();
};

function getCurrentYearMonth() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function addMonths(ym, count) {
    let [y, m] = ym.split('-').map(Number);
    m += count;
    while (m > 12) { m -= 12; y++; }
    while (m < 1) { m += 12; y--; }
    return `${y}-${String(m).padStart(2, '0')}`;
}

function formatMonthLabel(ym) {
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const [y, m] = ym.split('-');
    return `${meses[parseInt(m, 10) - 1]}-${y.slice(2)}`;
}

function formatMoney(val, currency = 'ARS', showPlus = false) {
    if (!val || val === 0) return '';
    const absVal = Math.abs(val);
    const formatted = absVal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const sign = val < 0 ? '-' : (showPlus ? '+' : '');
    return currency === 'USD' ? `${sign}USD ${formatted}` : `${sign}${formatted}`;
}

function getVisibleMonths() {
    const arr = [];
    for (let i = 0; i < MONTHS_TO_SHOW; i++) {
        arr.push(addMonths(viewStartMonth, i));
    }
    return arr;
}

function getItemValueForMonth(item, ym) {
    if (item.overrides && item.overrides[ym] !== undefined) return item.overrides[ym];
    if (item.type === 'single') return item.startMonth === ym ? item.amount : 0;
    if (item.type === 'installments') {
        const endMonth = addMonths(item.startMonth, item.installments - 1);
        if (ym >= item.startMonth && ym <= endMonth) {
            return parseFloat((item.amount / item.installments).toFixed(2));
        }
        return 0;
    }
    if (item.type === 'recurring' || item.type === 'fee') {
        if (ym >= item.startMonth) {
            let currentVal = item.amount;
            if (item.overrides) {
                Object.keys(item.overrides).sort().forEach(k => {
                    if (k <= ym) currentVal = item.overrides[k];
                });
            }
            return currentVal;
        }
        return 0;
    }
    return 0;
}

function getDebtorValueForMonth(item, debtor, ym) {
    if (debtor.overrides && debtor.overrides[ym] !== undefined) return debtor.overrides[ym];
    const baseVal = getItemValueForMonth(item, ym);
    if (!baseVal || baseVal === 0) return 0;
    return parseFloat(((baseVal * debtor.pct) / 100).toFixed(2));
}

function renderAll() {
    const months = getVisibleMonths();
    document.getElementById('current-start-month').textContent = formatMonthLabel(viewStartMonth);
    if (currentTab === 'cards') renderCardsTab(months);
    else renderDebtorsTab(months);
}

function renderCardsTab(months) {
    const container = document.getElementById('cards-container');
    container.innerHTML = '';

    const grandTotalsARS = {}, grandTotalsUSD = {};
    months.forEach(m => { grandTotalsARS[m] = 0; grandTotalsUSD[m] = 0; });

    appData.cards.forEach(card => {
        const arsItems = appData.items.filter(i => i.cardId === card.id && i.type !== 'fee' && i.currency === 'ARS');
        const usdItems = appData.items.filter(i => i.cardId === card.id && i.type !== 'fee' && i.currency === 'USD');
        const feeItems = appData.items.filter(i => i.cardId === card.id && i.type === 'fee');

        const cardTotalsARS = {}, cardTotalsUSD = {};
        months.forEach(m => { cardTotalsARS[m] = 0; cardTotalsUSD[m] = 0; });

        const block = document.createElement('div');
        block.className = 'card-block';

        let html = `<table class="finance-table"><thead><tr>`;
        html += `<th class="col-concept"><span>${card.name}</span></th>`;
        months.forEach(m => { html += `<th>${formatMonthLabel(m)}</th>`; });
        html += `</tr></thead><tbody>`;

        arsItems.forEach(item => { html += renderItemRow(item, months, cardTotalsARS, cardTotalsUSD); });
        usdItems.forEach(item => { html += renderItemRow(item, months, cardTotalsARS, cardTotalsUSD); });
        feeItems.forEach(item => { html += renderItemRow(item, months, cardTotalsARS, cardTotalsUSD, true); });

        html += `<tr class="row-total-ars"><td class="col-concept">TOTAL ${card.name} ($)</td>`;
        months.forEach(m => {
            grandTotalsARS[m] += cardTotalsARS[m];
            html += `<td>${formatMoney(cardTotalsARS[m], 'ARS') || '0,00'}</td>`;
        });
        html += `</tr><tr class="row-total-usd"><td class="col-concept">TOTAL ${card.name} (USD)</td>`;
        months.forEach(m => {
            grandTotalsUSD[m] += cardTotalsUSD[m];
            html += `<td>${formatMoney(cardTotalsUSD[m], 'USD') || 'USD 0,00'}</td>`;
        });
        html += `</tr></tbody></table>`;
        block.innerHTML = html;
        container.appendChild(block);
    });

    const thead = document.getElementById('grand-total-head');
    const tbody = document.getElementById('grand-total-body');
    let headHtml = `<tr><th class="col-concept">RESUMEN GENERAL TARJETAS</th>`;
    months.forEach(m => { headHtml += `<th>${formatMonthLabel(m)}</th>`; });
    thead.innerHTML = headHtml + `</tr>`;

    let bodyHtml = `<tr><td class="col-concept">TOTAL GENERAL ($)</td>`;
    months.forEach(m => { bodyHtml += `<td>${formatMoney(grandTotalsARS[m], 'ARS') || '0,00'}</td>`; });
    bodyHtml += `</tr><tr><td class="col-concept">TOTAL GENERAL (USD)</td>`;
    months.forEach(m => { bodyHtml += `<td>${formatMoney(grandTotalsUSD[m], 'USD') || 'USD 0,00'}</td>`; });
    tbody.innerHTML = bodyHtml + `</tr>`;
}
function renderItemRow(item, months, cardTotalsARS, cardTotalsUSD, isFee = false) {
    let badge = '';
    if (item.currency === 'USD') badge += `<span class="badge-usd">USD</span>`;
    if (item.type === 'recurring') badge += `<span class="badge-rec">Fijo</span>`;
    if (item.type === 'installments') badge += `<span class="badge-rec">${item.installments}c</span>`;
    if (item.debtors && item.debtors.length > 0) {
        const names = item.debtors.map(d => `${d.name} ${d.pct}%`).join(', ');
        badge += `<span class="badge-shared" title="${names}">🤝</span>`;
    }

    let row = `<tr class="${isFee ? 'row-fee' : ''}">`;
    row += `<td class="col-concept" title="Clic en el nombre para editar">
        <button class="btn-del-item" onclick="deleteItem('${item.id}')" title="Eliminar fila">✕</button>
        <button class="btn-del-item" style="color:#2563eb;" onclick="moveItemCard('${item.id}')" title="Mover tarjeta">⇄</button>
        <button class="btn-del-item" style="color:#0d9488;" onclick="openSharedModal('${item.id}')" title="Compartir / A cobrar">🤝</button>
        <span style="cursor:pointer;" onclick="editItemName('${item.id}')">${item.name}</span> ${badge}
    </td>`;

    months.forEach(m => {
        const val = getItemValueForMonth(item, m);
        if (item.currency === 'ARS') cardTotalsARS[m] += val;
        else cardTotalsUSD[m] += val;

        row += `<td class="cell-editable" onclick="editCell('${item.id}', '${m}', ${val})">
            ${formatMoney(val, item.currency)}
        </td>`;
    });

    return row + `</tr>`;
}

function renderDebtorsTab(months) {
    const container = document.getElementById('debtors-container');
    container.innerHTML = '';

    const peopleMap = new Map();
    appData.items.forEach(item => {
        if (item.debtors) {
            item.debtors.forEach(d => {
                const key = d.name.trim().toLowerCase();
                if (!peopleMap.has(key)) peopleMap.set(key, d.name.trim());
            });
        }
    });
    (appData.payables || []).forEach(pay => {
        const key = pay.person.trim().toLowerCase();
        if (!peopleMap.has(key)) peopleMap.set(key, pay.person.trim());
    });

    if (peopleMap.size === 0) {
        container.innerHTML = `<div class="card-block" style="padding:24px; text-align:center; color:#64748b;">
            Todavía no hay gastos compartidos ni deudas con personas.<br>
            Tocá <b>🤝</b> en un gasto de tarjeta (a cobrar) o <b>+ Yo Debo (Sin Tarjeta)</b> arriba para netear.
        </div>`;
        document.getElementById('debtors-grand-head').innerHTML = '';
        document.getElementById('debtors-grand-body').innerHTML = '';
        return;
    }

    const globalNetARS = {}, globalNetUSD = {};
    months.forEach(m => { globalNetARS[m] = 0; globalNetUSD[m] = 0; });

    Array.from(peopleMap.entries()).sort((a, b) => a[1].localeCompare(b[1])).forEach(([key, displayName]) => {
        const receivables = [];
        appData.items.forEach(item => {
            if (!item.debtors) return;
            item.debtors.forEach((d, dIdx) => {
                if (d.name.trim().toLowerCase() === key) receivables.push({ item, debtor: d, dIdx });
            });
        });

        const payables = (appData.payables || []).filter(p => p.person.trim().toLowerCase() === key);

        const netARS = {}, netUSD = {}, pendARS = {}, pendUSD = {};
        months.forEach(m => { netARS[m] = 0; netUSD[m] = 0; pendARS[m] = 0; pendUSD[m] = 0; });

        const block = document.createElement('div');
        block.className = 'card-block';

        let html = `<table class="finance-table"><thead><tr>`;
        html += `<th class="col-concept"><span>👤 ${displayName.toUpperCase()} (Neto)</span></th>`;
        months.forEach(m => { html += `<th>${formatMonthLabel(m)}</th>`; });
        html += `</tr></thead><tbody>`;

        // 1. Lo que me deben (+)
        [...receivables.filter(e => e.item.currency === 'ARS'), ...receivables.filter(e => e.item.currency === 'USD')].forEach(({ item, debtor, dIdx }) => {
            const cardObj = appData.cards.find(c => c.id === item.cardId);
            const cardName = cardObj ? cardObj.name : '';
            html += `<tr><td class="col-concept" title="Me debe: ${item.name}">
                ${item.name} <span class="badge-shared">+${debtor.pct}%</span>
                <span class="card-tag">${cardName}</span>
            </td>`;

            months.forEach(m => {
                const val = getDebtorValueForMonth(item, debtor, m);
                const isPaid = debtor.paid && debtor.paid[m];
                if (item.currency === 'ARS') {
                    netARS[m] += val;
                    if (!isPaid) pendARS[m] += val;
                } else {
                    netUSD[m] += val;
                    if (!isPaid) pendUSD[m] += val;
                }
                const cellText = val > 0 ? `${isPaid ? '✅ ' : ''}${formatMoney(val, item.currency)}` : '';
                html += `<td class="cell-editable ${isPaid && val > 0 ? 'cell-paid' : ''}" 
                    onclick="toggleDebtorCell('${item.id}', ${dIdx}, '${m}', ${val})">${cellText}</td>`;
            });
            html += `</tr>`;
        });

        // 2. Lo que yo le debo (-)
        [...payables.filter(p => p.currency === 'ARS'), ...payables.filter(p => p.currency === 'USD')].forEach(pay => {
            html += `<tr><td class="col-concept" title="Yo le debo: ${pay.name}">
                <button class="btn-del-item" onclick="deletePayable('${pay.id}')" title="Eliminar deuda">✕</button>
                <span style="cursor:pointer;" onclick="editPayableName('${pay.id}')">${pay.name}</span>
                <span class="badge-debt">Yo debo</span>
            </td>`;

            months.forEach(m => {
                const val = getItemValueForMonth(pay, m);
                const isPaid = pay.paid && pay.paid[m];
                if (pay.currency === 'ARS') {
                    netARS[m] -= val;
                    if (!isPaid) pendARS[m] -= val;
                } else {
                    netUSD[m] -= val;
                    if (!isPaid) pendUSD[m] -= val;
                }
                const cellText = val > 0 ? `${isPaid ? '✅ ' : ''}${formatMoney(-val, pay.currency)}` : '';
                html += `<td class="cell-editable cell-neg ${isPaid && val > 0 ? 'cell-paid' : ''}" 
                    onclick="togglePayableCell('${pay.id}', '${m}', ${val})">${cellText}</td>`;
            });
            html += `</tr>`;
        });

        html += `<tr class="row-total-ars"><td class="col-concept">NETO MES ${displayName.toUpperCase()} ($)</td>`;
        months.forEach(m => { html += `<td>${formatMoney(netARS[m], 'ARS', true) || '0,00'}</td>`; });
        html += `</tr><tr class="row-pending"><td class="col-concept">SALDO PENDIENTE ($)</td>`;
        months.forEach(m => {
            globalNetARS[m] += pendARS[m];
            html += `<td>${formatMoney(pendARS[m], 'ARS', true) || '0,00'}</td>`;
        });
        html += `</tr>`;

        const hasUSD = receivables.some(e => e.item.currency === 'USD') || payables.some(p => p.currency === 'USD');
        if (hasUSD) {
            html += `<tr class="row-total-usd"><td class="col-concept">NETO MES ${displayName.toUpperCase()} (USD)</td>`;
            months.forEach(m => { html += `<td>${formatMoney(netUSD[m], 'USD', true) || 'USD 0,00'}</td>`; });
            html += `</tr><tr class="row-pending"><td class="col-concept">SALDO PENDIENTE (USD)</td>`;
            months.forEach(m => {
                globalNetUSD[m] += pendUSD[m];
                html += `<td>${formatMoney(pendUSD[m], 'USD', true) || 'USD 0,00'}</td>`;
            });
            html += `</tr>`;
        }

        html += `</tbody></table>`;
        block.innerHTML = html;
        container.appendChild(block);
    });

    const thead = document.getElementById('debtors-grand-head');
    const tbody = document.getElementById('debtors-grand-body');
    let headHtml = `<tr><th class="col-concept">SALDO NETO GLOBAL PENDIENTE (+ a cobrar / - a pagar)</th>`;
    months.forEach(m => { headHtml += `<th>${formatMonthLabel(m)}</th>`; });
    thead.innerHTML = headHtml + `</tr>`;

    let bodyHtml = `<tr><td class="col-concept">NETO PENDIENTE ($)</td>`;
    months.forEach(m => { bodyHtml += `<td>${formatMoney(globalNetARS[m], 'ARS', true) || '0,00'}</td>`; });
    bodyHtml += `</tr><tr><td class="col-concept">NETO PENDIENTE (USD)</td>`;
    months.forEach(m => { bodyHtml += `<td>${formatMoney(globalNetUSD[m], 'USD', true) || 'USD 0,00'}</td>`; });
    tbody.innerHTML = bodyHtml + `</tr>`;
}
window.toggleDebtorCell = function(itemId, dIdx, ym, currentVal) {
    if (!currentVal || currentVal === 0) return;
    const item = appData.items.find(i => i.id === itemId);
    const debtor = item.debtors[dIdx];
    if (!debtor.paid) debtor.paid = {};

    const isPaid = !!debtor.paid[ym];
    const action = prompt(
        `${debtor.name} te debe por "${item.name}" (${formatMonthLabel(ym)}): ${formatMoney(currentVal, item.currency)}\n\n` +
        `• Escribí 1 para ${isPaid ? 'marcar PENDIENTE ⏳' : 'marcar COBRADO / NETEADO ✅'}\n` +
        `• O escribí otro monto para ajustar centavos:`, '1'
    );
    if (action === null) return;

    if (action.trim() === '1') debtor.paid[ym] = !isPaid;
    else {
        const num = parseFloat(action.trim().replace(',', '.'));
        if (isNaN(num)) return alert('Valor inválido.');
        if (!debtor.overrides) debtor.overrides = {};
        debtor.overrides[ym] = num;
    }
    saveToLocalStorage(); renderAll();
};

window.togglePayableCell = function(payId, ym, currentVal) {
    if (!currentVal || currentVal === 0) return;
    const pay = appData.payables.find(p => p.id === payId);
    if (!pay) return;
    if (!pay.paid) pay.paid = {};

    const isPaid = !!pay.paid[ym];
    const action = prompt(
        `Le debés a ${pay.person} por "${pay.name}" (${formatMonthLabel(ym)}): ${formatMoney(currentVal, pay.currency)}\n\n` +
        `• Escribí 1 para ${isPaid ? 'marcar PENDIENTE ⏳' : 'marcar PAGADO / NETEADO ✅'}\n` +
        `• O escribí otro monto para ajustar centavos (0 si no va):`, '1'
    );
    if (action === null) return;

    if (action.trim() === '1') pay.paid[ym] = !isPaid;
    else {
        const num = parseFloat(action.trim().replace(',', '.'));
        if (isNaN(num)) return alert('Valor inválido.');
        if (!pay.overrides) pay.overrides = {};
        pay.overrides[ym] = num;
    }
    saveToLocalStorage(); renderAll();
};

window.editPayableName = function(payId) {
    const pay = appData.payables.find(p => p.id === payId);
    if (!pay) return;
    const newName = prompt('Editar concepto de deuda:', pay.name);
    if (newName && newName.trim() !== '') { pay.name = newName.trim(); saveToLocalStorage(); renderAll(); }
};

window.deletePayable = function(payId) {
    if (!confirm('¿Eliminar esta deuda?')) return;
    appData.payables = appData.payables.filter(p => p.id !== payId);
    saveToLocalStorage(); renderAll();
};

window.addDebtorRow = function(containerId, name = '', pct = '') {
    const container = document.getElementById(containerId);
    const div = document.createElement('div');
    div.className = 'debtor-input-row';
    div.innerHTML = `
        <input type="text" class="d-name" placeholder="Nombre (ej: Eli)" value="${name}" required>
        <input type="number" step="0.01" min="0.01" max="100" class="d-pct" placeholder="% (ej: 50)" value="${pct}" required>
        <button type="button" class="btn-del-item" onclick="this.parentElement.remove()">✕</button>
    `;
    container.appendChild(div);
};

function readDebtorsFromContainer(containerId, existing = []) {
    const rows = document.querySelectorAll(`#${containerId} .debtor-input-row`);
    const result = [];
    rows.forEach(r => {
        const name = r.querySelector('.d-name').value.trim();
        const pct = parseFloat(r.querySelector('.d-pct').value);
        if (name && !isNaN(pct) && pct > 0) {
            const prev = existing.find(ed => ed.name.toLowerCase() === name.toLowerCase());
            result.push({ name, pct, paid: prev ? (prev.paid || {}) : {}, overrides: prev ? (prev.overrides || {}) : {} });
        }
    });
    return result;
}

window.openSharedModal = function(itemId) {
    editingSharedItemId = itemId;
    const item = appData.items.find(i => i.id === itemId);
    document.getElementById('shared-modal-title').textContent = `Compartir: ${item.name}`;
    const list = document.getElementById('edit-debtors-list');
    list.innerHTML = '';
    if (item.debtors && item.debtors.length > 0) item.debtors.forEach(d => addDebtorRow('edit-debtors-list', d.name, d.pct));
    else addDebtorRow('edit-debtors-list', '', '50');
    document.getElementById('modal-shared').classList.remove('hidden');
};

window.saveSharedChanges = function() {
    const item = appData.items.find(i => i.id === editingSharedItemId);
    if (!item) return;
    item.debtors = readDebtorsFromContainer('edit-debtors-list', item.debtors || []);
    saveToLocalStorage(); renderAll(); closeModals();
};

window.editCell = function(itemId, ym, currentVal) {
    const item = appData.items.find(i => i.id === itemId);
    if (!item) return;
    const input = prompt(`Editar "${item.name}" en ${formatMonthLabel(ym)}:\n• +MONTO para SUMAR (ej: +25000)\n• O nuevo total directo:`, currentVal);
    if (input === null) return;
    const clean = input.trim().replace(',', '.');
    let num = clean.startsWith('+') ? parseFloat((currentVal + parseFloat(clean.slice(1))).toFixed(2)) : parseFloat(clean);
    if (isNaN(num)) return alert('Número inválido.');
    if (!item.overrides) item.overrides = {};
    item.overrides[ym] = num;
    saveToLocalStorage(); renderAll();
};

window.editItemName = function(itemId) {
    const item = appData.items.find(i => i.id === itemId);
    if (!item) return;
    const newName = prompt('Editar nombre:', item.name);
    if (newName && newName.trim() !== '') { item.name = newName.trim(); saveToLocalStorage(); renderAll(); }
};

window.moveItemCard = function(itemId) {
    const item = appData.items.find(i => i.id === itemId);
    if (!item) return;
    const options = appData.cards.map((c, idx) => `${idx + 1}. ${c.name}`).join('\n');
    const choice = prompt(`Mover "${item.name}" a:\n\n${options}`);
    if (choice === null) return;
    const idx = parseInt(choice.trim(), 10) - 1;
    if (isNaN(idx) || idx < 0 || idx >= appData.cards.length) return alert('Número inválido.');
    item.cardId = appData.cards[idx].id;
    saveToLocalStorage(); renderAll();
};

window.deleteItem = function(itemId) {
    if (!confirm('¿Eliminar toda esta fila?')) return;
    appData.items = appData.items.filter(i => i.id !== itemId);
    saveToLocalStorage(); renderAll();
};
function setupEventListeners() {
    document.getElementById('btn-prev-month').onclick = () => { viewStartMonth = addMonths(viewStartMonth, -1); renderAll(); };
    document.getElementById('btn-next-month').onclick = () => { viewStartMonth = addMonths(viewStartMonth, 1); renderAll(); };

    document.getElementById('btn-new-expense').onclick = () => {
        document.getElementById('exp-card').innerHTML = appData.cards.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
        document.getElementById('exp-start-month').value = viewStartMonth;
        document.getElementById('new-debtors-list').innerHTML = '';
        document.getElementById('modal-expense').classList.remove('hidden');
    };

    document.getElementById('exp-type').onchange = (e) => {
        const isInst = e.target.value === 'installments';
        document.getElementById('label-installments').style.display = isInst ? 'block' : 'none';
        document.getElementById('label-amount').childNodes[0].textContent = isInst ? 'Monto Total Compra:' : 'Monto Mensual:';
    };

    document.getElementById('form-expense').onsubmit = (e) => {
        e.preventDefault();
        const cardId = document.getElementById('exp-card').value;
        const name = document.getElementById('exp-name').value.trim();
        const currency = document.getElementById('exp-currency').value;
        const type = document.getElementById('exp-type').value;
        const amount = parseFloat(document.getElementById('exp-amount').value);
        const startMonth = document.getElementById('exp-start-month').value;
        const debtors = readDebtorsFromContainer('new-debtors-list');

        const existing = appData.items.find(i =>
            i.cardId === cardId && i.currency === currency && i.name.toLowerCase() === name.toLowerCase() &&
            (i.type === 'single' || i.type === 'recurring') && (type === 'single' || type === 'recurring') &&
            debtors.length === 0 && (!i.debtors || i.debtors.length === 0)
        );

        if (existing) {
            const cur = getItemValueForMonth(existing, startMonth);
            if (!existing.overrides) existing.overrides = {};
            existing.overrides[startMonth] = parseFloat((cur + amount).toFixed(2));
        } else {
            appData.items.push({
                id: 'item_' + Date.now(), cardId, name, currency, type, amount,
                installments: type === 'installments' ? parseInt(document.getElementById('exp-installments').value, 10) : 1,
                startMonth, overrides: {}, debtors
            });
        }
        saveToLocalStorage(); renderAll(); closeModals(); e.target.reset();
    };

    document.getElementById('btn-new-payable').onclick = () => {
        document.getElementById('pay-start-month').value = viewStartMonth;
        document.getElementById('modal-payable').classList.remove('hidden');
    };

    document.getElementById('pay-type').onchange = (e) => {
        const isInst = e.target.value === 'installments';
        document.getElementById('pay-label-installments').style.display = isInst ? 'block' : 'none';
        document.getElementById('pay-label-amount').childNodes[0].textContent = isInst ? 'Monto Total Deuda:' : 'Monto Mensual:';
    };

    document.getElementById('form-payable').onsubmit = (e) => {
        e.preventDefault();
        if (!appData.payables) appData.payables = [];
        const type = document.getElementById('pay-type').value;
        appData.payables.push({
            id: 'pay_' + Date.now(),
            person: document.getElementById('pay-person').value.trim(),
            name: document.getElementById('pay-name').value.trim(),
            currency: document.getElementById('pay-currency').value,
            type, amount: parseFloat(document.getElementById('pay-amount').value),
            installments: type === 'installments' ? parseInt(document.getElementById('pay-installments').value, 10) : 1,
            startMonth: document.getElementById('pay-start-month').value,
            overrides: {}, paid: {}
        });
        saveToLocalStorage(); switchTab('debtors'); closeModals(); e.target.reset();
    };

    document.getElementById('btn-new-card').onclick = () => document.getElementById('modal-card').classList.remove('hidden');
    document.getElementById('form-card').onsubmit = (e) => {
        e.preventDefault();
        appData.cards.push({ id: 'card_' + Date.now(), name: document.getElementById('card-name').value.trim().toUpperCase() });
        saveToLocalStorage(); renderAll(); closeModals(); e.target.reset();
    };

    document.getElementById('btn-config').onclick = () => {
        const cfg = getGitHubConfig();
        document.getElementById('cfg-token').value = cfg.token || '';
        document.getElementById('cfg-gist-id').value = cfg.gistId || '';
        document.getElementById('modal-config').classList.remove('hidden');
    };

    document.getElementById('form-config').onsubmit = async (e) => {
        e.preventDefault();
        localStorage.setItem('gh_sync_cfg', JSON.stringify({
            token: document.getElementById('cfg-token').value.trim(),
            gistId: document.getElementById('cfg-gist-id').value.trim()
        }));
        closeModals(); await loadFromGitHub();
    };

    document.getElementById('btn-save-cloud').onclick = saveToGitHub;
}

window.closeModals = () => document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden'));
function setStatus(msg) { document.getElementById('status-bar').textContent = msg; }
function saveToLocalStorage() { localStorage.setItem('tarjetas_data_v1', JSON.stringify(appData)); }
function loadFromLocalStorage() {
    const saved = localStorage.getItem('tarjetas_data_v1');
    if (saved) { appData = JSON.parse(saved); if (!appData.payables) appData.payables = []; }
}
function getGitHubConfig() { return JSON.parse(localStorage.getItem('gh_sync_cfg') || '{}'); }

async function saveToGitHub() {
    const { token, gistId } = getGitHubConfig();
    if (!token || !gistId) return alert('Configurá tu llave (🔑) primero.');
    setStatus('⏳ Guardando en la nube...');
    try {
        const apiUrl = 'https://' + 'api.github' + '.com/gists/' + gistId;
        const res = await fetch(apiUrl, {
            method: 'PATCH',
            headers: { 'Authorization': `token ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ files: { 'gastos.json': { content: JSON.stringify(appData, null, 2) } } })
        });
        if (!res.ok) throw new Error();
        setStatus(`✅ Guardado en la nube (${new Date().toLocaleTimeString()}).`);
    } catch (e) { setStatus('❌ Error al guardar.'); }
}

async function loadFromGitHub() {
    const { token, gistId } = getGitHubConfig();
    if (!token || !gistId) return;
    setStatus('⏳ Sincronizando...');
    try {
        const apiUrl = 'https://' + 'api.github' + '.com/gists/' + gistId;
        const res = await fetch(apiUrl, { headers: { 'Authorization': `token ${token}` } });
        if (!res.ok) throw new Error();
        const data = await res.json();
        const content = data.files['gastos.json']?.content;
        if (content && content !== '{}') {
            appData = JSON.parse(content);
            if (!appData.payables) appData.payables = [];
            saveToLocalStorage(); renderAll();
            setStatus('✅ Datos cargados desde tu nube privada.');
        }
    } catch (e) { setStatus('⚠️ Usando copia local.'); }
}

