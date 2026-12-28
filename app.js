let appData = {
    cards: [
        { id: 'c1', name: 'MASTERCARD COMAFI' },
        { id: 'c2', name: 'VISA COMAFI' },
        { id: 'c3', name: 'MERCADO PAGO' },
        { id: 'c4', name: 'VISA PROVINCIA' }
    ],
    items: []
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

function formatMoney(val, currency = 'ARS') {
    if (!val || val === 0) return '';
    const formatted = val.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return currency === 'USD' ? `USD ${formatted}` : formatted;
}

function getVisibleMonths() {
    const arr = [];
    for (let i = 0; i < MONTHS_TO_SHOW; i++) {
        arr.push(addMonths(viewStartMonth, i));
    }
    return arr;
}

function getItemValueForMonth(item, ym) {
    if (item.overrides && item.overrides[ym] !== undefined) {
        return item.overrides[ym];
    }
    if (item.type === 'single') {
        return item.startMonth === ym ? item.amount : 0;
    }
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
                const sortedKeys = Object.keys(item.overrides).sort();
                for (const k of sortedKeys) {
                    if (k <= ym) currentVal = item.overrides[k];
                }
            }
            return currentVal;
        }
        return 0;
    }
    return 0;
}

function getDebtorValueForMonth(item, debtor, ym) {
    if (debtor.overrides && debtor.overrides[ym] !== undefined) {
        return debtor.overrides[ym];
    }
    const baseVal = getItemValueForMonth(item, ym);
    if (!baseVal || baseVal === 0) return 0;
    return parseFloat(((baseVal * debtor.pct) / 100).toFixed(2));
}

function renderAll() {
    const months = getVisibleMonths();
    document.getElementById('current-start-month').textContent = formatMonthLabel(viewStartMonth);
    if (currentTab === 'cards') {
        renderCardsTab(months);
    } else {
        renderDebtorsTab(months);
    }
}

function renderCardsTab(months) {
    const container = document.getElementById('cards-container');
    container.innerHTML = '';

    const grandTotalsARS = {};
    const grandTotalsUSD = {};
    months.forEach(m => { grandTotalsARS[m] = 0; grandTotalsUSD[m] = 0; });

    appData.cards.forEach(card => {
        const arsItems = appData.items.filter(i => i.cardId === card.id && i.type !== 'fee' && i.currency === 'ARS');
        const usdItems = appData.items.filter(i => i.cardId === card.id && i.type !== 'fee' && i.currency === 'USD');
        const feeItems = appData.items.filter(i => i.cardId === card.id && i.type === 'fee');

        const cardTotalsARS = {};
        const cardTotalsUSD = {};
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
        html += `</tr>`;

        html += `<tr class="row-total-usd"><td class="col-concept">TOTAL ${card.name} (USD)</td>`;
        months.forEach(m => {
            grandTotalsUSD[m] += cardTotalsUSD[m];
            html += `<td>${formatMoney(cardTotalsUSD[m], 'USD') || 'USD 0,00'}</td>`;
        });
        html += `</tr></tbody></table>`;
        block.innerHTML = html;
        container.appendChild(block);
    });

    renderGrandTotal(months, grandTotalsARS, grandTotalsUSD);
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

    row += `</tr>`;
    return row;
}

function renderGrandTotal(months, grandTotalsARS, grandTotalsUSD) {
    const thead = document.getElementById('grand-total-head');
    const tbody = document.getElementById('grand-total-body');

    let headHtml = `<tr><th class="col-concept">RESUMEN GENERAL TARJETAS</th>`;
    months.forEach(m => { headHtml += `<th>${formatMonthLabel(m)}</th>`; });
    headHtml += `</tr>`;
    thead.innerHTML = headHtml;

    let bodyHtml = `<tr><td class="col-concept">TOTAL GENERAL ($)</td>`;
    months.forEach(m => { bodyHtml += `<td>${formatMoney(grandTotalsARS[m], 'ARS') || '0,00'}</td>`; });
    bodyHtml += `</tr><tr><td class="col-concept">TOTAL GENERAL (USD)</td>`;
    months.forEach(m => { bodyHtml += `<td>${formatMoney(grandTotalsUSD[m], 'USD') || 'USD 0,00'}</td>`; });
    bodyHtml += `</tr>`;
    tbody.innerHTML = bodyHtml;
}

function renderDebtorsTab(months) {
    const container = document.getElementById('debtors-container');
    container.innerHTML = '';

    const debtorNames = new Set();
    appData.items.forEach(item => {
        if (item.debtors) {
            item.debtors.forEach(d => debtorNames.add(d.name.trim()));
        }
    });

    if (debtorNames.size === 0) {
        container.innerHTML = `<div class="card-block" style="padding:24px; text-align:center; color:#64748b;">
            Todavía no hay gastos compartidos o de terceros.<br>
            Tocá el ícono <b>🤝</b> en cualquier gasto de la solapa <b>Mis Tarjetas</b> (o al cargar uno nuevo) para asignarlo.
        </div>`;
        document.getElementById('debtors-grand-head').innerHTML = '';
        document.getElementById('debtors-grand-body').innerHTML = '';
        return;
    }

    const allPendingARS = {};
    const allPendingUSD = {};
    months.forEach(m => { allPendingARS[m] = 0; allPendingUSD[m] = 0; });

    Array.from(debtorNames).sort().forEach(person => {
        const personEntries = [];
        appData.items.forEach(item => {
            if (!item.debtors) return;
            item.debtors.forEach((d, dIdx) => {
                if (d.name.trim().toLowerCase() === person.toLowerCase()) {
                    personEntries.push({ item, debtor: d, dIdx });
                }
            });
        });

        const totARS = {}, totUSD = {}, pendARS = {}, pendUSD = {};
        months.forEach(m => { totARS[m] = 0; totUSD[m] = 0; pendARS[m] = 0; pendUSD[m] = 0; });

        const block = document.createElement('div');
        block.className = 'card-block';

        let html = `<table class="finance-table"><thead><tr>`;
        html += `<th class="col-concept"><span>👤 ${person.toUpperCase()}</span></th>`;
        months.forEach(m => { html += `<th>${formatMonthLabel(m)}</th>`; });
        html += `</tr></thead><tbody>`;

        const sortedEntries = [
            ...personEntries.filter(e => e.item.currency === 'ARS'),
            ...personEntries.filter(e => e.item.currency === 'USD')
        ];

        sortedEntries.forEach(({ item, debtor, dIdx }) => {
            const cardObj = appData.cards.find(c => c.id === item.cardId);
            const cardName = cardObj ? cardObj.name : '';
            html += `<tr><td class="col-concept" title="${item.name} (${cardName})">
                ${item.name} <span class="badge-shared">${debtor.pct}%</span>
                <span class="card-tag">${cardName}</span>
            </td>`;

            months.forEach(m => {
                const val = getDebtorValueForMonth(item, debtor, m);
                const isPaid = debtor.paid && debtor.paid[m];

                if (item.currency === 'ARS') {
                    totARS[m] += val;
                    if (!isPaid) pendARS[m] += val;
                } else {
                    totUSD[m] += val;
                    if (!isPaid) pendUSD[m] += val;
                }

                const cellText = val > 0 ? `${isPaid ? '✅ ' : ''}${formatMoney(val, item.currency)}` : '';
                html += `<td class="cell-editable ${isPaid && val > 0 ? 'cell-paid' : ''}" 
                    onclick="toggleDebtorCell('${item.id}', ${dIdx}, '${m}', ${val})">
                    ${cellText}
                </td>`;
            });
            html += `</tr>`;
        });

        html += `<tr class="row-total-ars"><td class="col-concept">TOTAL ${person.toUpperCase()} ($)</td>`;
        months.forEach(m => { html += `<td>${formatMoney(totARS[m], 'ARS') || '0,00'}</td>`; });
        html += `</tr>`;

        html += `<tr class="row-pending"><td class="col-concept">PENDIENTE DE COBRO ($)</td>`;
        months.forEach(m => {
            allPendingARS[m] += pendARS[m];
            html += `<td>${formatMoney(pendARS[m], 'ARS') || '0,00'}</td>`;
        });
        html += `</tr>`;

        const hasUSD = sortedEntries.some(e => e.item.currency === 'USD');
        if (hasUSD) {
            html += `<tr class="row-total-usd"><td class="col-concept">TOTAL ${person.toUpperCase()} (USD)</td>`;
            months.forEach(m => { html += `<td>${formatMoney(totUSD[m], 'USD') || 'USD 0,00'}</td>`; });
            html += `</tr><tr class="row-pending"><td class="col-concept">PENDIENTE DE COBRO (USD)</td>`;
            months.forEach(m => {
                allPendingUSD[m] += pendUSD[m];
                html += `<td>${formatMoney(pendUSD[m], 'USD') || 'USD 0,00'}</td>`;
            });
            html += `</tr>`;
        }

        html += `</tbody></table>`;
        block.innerHTML = html;
        container.appendChild(block);
    });
    const thead = document.getElementById('debtors-grand-head');
    const tbody = document.getElementById('debtors-grand-body');
    let headHtml = `<tr><th class="col-concept">TOTAL PENDIENTE A COBRAR</th>`;
    months.forEach(m => { headHtml += `<th>${formatMonthLabel(m)}</th>`; });
    headHtml += `</tr>`;
    thead.innerHTML = headHtml;

    let bodyHtml = `<tr><td class="col-concept">TOTAL A COBRAR ($)</td>`;
    months.forEach(m => { bodyHtml += `<td>${formatMoney(allPendingARS[m], 'ARS') || '0,00'}</td>`; });
    bodyHtml += `</tr><tr><td class="col-concept">TOTAL A COBRAR (USD)</td>`;
    months.forEach(m => { bodyHtml += `<td>${formatMoney(allPendingUSD[m], 'USD') || 'USD 0,00'}</td>`; });
    bodyHtml += `</tr>`;
    tbody.innerHTML = bodyHtml;
}

window.toggleDebtorCell = function(itemId, dIdx, ym, currentVal) {
    if (!currentVal || currentVal === 0) return;
    const item = appData.items.find(i => i.id === itemId);
    const debtor = item.debtors[dIdx];
    if (!debtor.paid) debtor.paid = {};

    const isCurrentlyPaid = !!debtor.paid[ym];
    const action = prompt(
        `${debtor.name} - "${item.name}" (${formatMonthLabel(ym)}): ${formatMoney(currentVal, item.currency)}\n\n` +
        `• Escribí 1 para ${isCurrentlyPaid ? 'marcar como PENDIENTE ⏳' : 'marcar como PAGADO ✅'}\n` +
        `• O escribí un nuevo monto en pesos/USD para corregir centavos:`,
        '1'
    );
    if (action === null) return;

    if (action.trim() === '1') {
        debtor.paid[ym] = !isCurrentlyPaid;
    } else {
        const num = parseFloat(action.trim().replace(',', '.'));
        if (isNaN(num)) return alert('Valor inválido.');
        if (!debtor.overrides) debtor.overrides = {};
        debtor.overrides[ym] = num;
    }

    saveToLocalStorage();
    renderAll();
    setStatus('Estado de cobro actualizado. Tocá "Guardar" para respaldar.');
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

function readDebtorsFromContainer(containerId, existingDebtors = []) {
    const rows = document.querySelectorAll(`#${containerId} .debtor-input-row`);
    const result = [];
    rows.forEach(r => {
        const name = r.querySelector('.d-name').value.trim();
        const pct = parseFloat(r.querySelector('.d-pct').value);
        if (name && !isNaN(pct) && pct > 0) {
            const prev = existingDebtors.find(ed => ed.name.toLowerCase() === name.toLowerCase());
            result.push({
                name,
                pct,
                paid: prev ? (prev.paid || {}) : {},
                overrides: prev ? (prev.overrides || {}) : {}
            });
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
    if (item.debtors && item.debtors.length > 0) {
        item.debtors.forEach(d => addDebtorRow('edit-debtors-list', d.name, d.pct));
    } else {
        addDebtorRow('edit-debtors-list', '', '50');
    }
    document.getElementById('modal-shared').classList.remove('hidden');
};

window.saveSharedChanges = function() {
    const item = appData.items.find(i => i.id === editingSharedItemId);
    if (!item) return;
    item.debtors = readDebtorsFromContainer('edit-debtors-list', item.debtors || []);
    saveToLocalStorage();
    renderAll();
    closeModals();
    setStatus('Asignación actualizada. Tocá "Guardar" para respaldar.');
};

window.editCell = function(itemId, ym, currentVal) {
    const item = appData.items.find(i => i.id === itemId);
    if (!item) return;

    const input = prompt(
        `Editar "${item.name}" en ${formatMonthLabel(ym)} (Actual: ${formatMoney(currentVal, item.currency)}):\n` +
        `• Escribí +MONTO para SUMAR (ej: +25000)\n` +
        `• O escribí el nuevo total directo (ej: 0 para borrar)`,
        currentVal
    );
    if (input === null) return;

    const clean = input.trim().replace(',', '.');
    let num;
    if (clean.startsWith('+')) {
        const addVal = parseFloat(clean.slice(1));
        if (isNaN(addVal)) return alert('Ingresá un número válido después del +');
        num = parseFloat((currentVal + addVal).toFixed(2));
    } else {
        num = parseFloat(clean);
        if (isNaN(num)) return alert('Por favor ingresá un número válido.');
    }

    if (!item.overrides) item.overrides = {};
    item.overrides[ym] = num;

    saveToLocalStorage();
    renderAll();
    setStatus('Cambio aplicado localmente. Tocá "Guardar" para subir a la nube.');
};
window.editItemName = function(itemId) {
    const item = appData.items.find(i => i.id === itemId);
    if (!item) return;
    const newName = prompt('Editar nombre del gasto:', item.name);
    if (newName === null || newName.trim() === '') return;
    item.name = newName.trim();
    saveToLocalStorage();
    renderAll();
    setStatus('Nombre actualizado localmente. Tocá "Guardar" para respaldar.');
};

window.moveItemCard = function(itemId) {
    const item = appData.items.find(i => i.id === itemId);
    if (!item) return;
    const optionsText = appData.cards.map((c, idx) => `${idx + 1}. ${c.name}`).join('\n');
    const choice = prompt(`Mover "${item.name}" a otra tarjeta.\nEscribí el número de destino:\n\n${optionsText}`);
    if (choice === null) return;
    const index = parseInt(choice.trim(), 10) - 1;
    if (isNaN(index) || index < 0 || index >= appData.cards.length) return alert('Número inválido.');
    const targetCard = appData.cards[index];
    if (targetCard.id === item.cardId) return;
    item.cardId = targetCard.id;
    saveToLocalStorage();
    renderAll();
    setStatus(`"${item.name}" movido a ${targetCard.name}. Tocá "Guardar" para respaldar.`);
};

window.deleteItem = function(itemId) {
    if (!confirm('¿Seguro que querés eliminar toda esta fila de gastos?')) return;
    appData.items = appData.items.filter(i => i.id !== itemId);
    saveToLocalStorage();
    renderAll();
    setStatus('Fila eliminada localmente. Tocá "Guardar" para sincronizar.');
};

function setupEventListeners() {
    document.getElementById('btn-prev-month').onclick = () => { viewStartMonth = addMonths(viewStartMonth, -1); renderAll(); };
    document.getElementById('btn-next-month').onclick = () => { viewStartMonth = addMonths(viewStartMonth, 1); renderAll(); };

    document.getElementById('btn-new-expense').onclick = () => {
        const select = document.getElementById('exp-card');
        select.innerHTML = appData.cards.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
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
            i.cardId === cardId &&
            i.currency === currency &&
            i.name.toLowerCase() === name.toLowerCase() &&
            (i.type === 'single' || i.type === 'recurring') &&
            (type === 'single' || type === 'recurring') &&
            debtors.length === 0 && (!i.debtors || i.debtors.length === 0)
        );

        if (existing) {
            const currentVal = getItemValueForMonth(existing, startMonth);
            if (!existing.overrides) existing.overrides = {};
            existing.overrides[startMonth] = parseFloat((currentVal + amount).toFixed(2));
            setStatus(`Monto sumado a "${existing.name}" en ${formatMonthLabel(startMonth)}. Tocá "Guardar" para respaldar.`);
        } else {
            const newItem = {
                id: 'item_' + Date.now(),
                cardId,
                name,
                currency,
                type,
                amount,
                installments: type === 'installments' ? parseInt(document.getElementById('exp-installments').value, 10) : 1,
                startMonth,
                overrides: {},
                debtors
            };
            appData.items.push(newItem);
            setStatus('Gasto agregado. Tocá "Guardar" para respaldar en la nube.');
        }

        saveToLocalStorage();
        renderAll();
        closeModals();
        e.target.reset();
    };

    document.getElementById('btn-new-card').onclick = () => document.getElementById('modal-card').classList.remove('hidden');

    document.getElementById('form-card').onsubmit = (e) => {
        e.preventDefault();
        const name = document.getElementById('card-name').value.trim().toUpperCase();
        appData.cards.push({ id: 'card_' + Date.now(), name });
        saveToLocalStorage();
        renderAll();
        closeModals();
        e.target.reset();
    };

    document.getElementById('btn-config').onclick = () => {
        const cfg = getGitHubConfig();
        document.getElementById('cfg-token').value = cfg.token || '';
        document.getElementById('cfg-gist-id').value = cfg.gistId || '';
        document.getElementById('modal-config').classList.remove('hidden');
    };

    document.getElementById('form-config').onsubmit = async (e) => {
        e.preventDefault();
        const token = document.getElementById('cfg-token').value.trim();
        const gistId = document.getElementById('cfg-gist-id').value.trim();
        localStorage.setItem('gh_sync_cfg', JSON.stringify({ token, gistId }));
        closeModals();
        await loadFromGitHub();
    };

    document.getElementById('btn-save-cloud').onclick = saveToGitHub;
}

window.closeModals = function() {
    document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden'));
};

function setStatus(msg) {
    document.getElementById('status-bar').textContent = msg;
}

function saveToLocalStorage() {
    localStorage.setItem('tarjetas_data_v1', JSON.stringify(appData));
}

function loadFromLocalStorage() {
    const saved = localStorage.getItem('tarjetas_data_v1');
    if (saved) appData = JSON.parse(saved);
}

function getGitHubConfig() {
    return JSON.parse(localStorage.getItem('gh_sync_cfg') || '{}');
}

async function saveToGitHub() {
    const { token, gistId } = getGitHubConfig();
    if (!token || !gistId) return alert('Primero configurá tu Token y Gist ID tocando la llave (🔑).');

    setStatus('⏳ Guardando en la nube...');
    try {
        const apiUrl = 'https://' + 'api.github' + '.com/gists/' + gistId;
        const res = await fetch(apiUrl, {
            method: 'PATCH',
            headers: {
                'Authorization': `token ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                files: { 'gastos.json': { content: JSON.stringify(appData, null, 2) } }
            })
        });
        if (!res.ok) throw new Error('Error al guardar en GitHub');
        setStatus(`✅ Guardado en la nube correctamente (${new Date().toLocaleTimeString()}).`);
    } catch (err) {
        setStatus('❌ Error al guardar. Verificá tu llave y conexión.');
    }
}

async function loadFromGitHub() {
    const { token, gistId } = getGitHubConfig();
    if (!token || !gistId) return;

    setStatus('⏳ Sincronizando datos desde la nube...');
    try {
        const apiUrl = 'https://' + 'api.github' + '.com/gists/' + gistId;
        const res = await fetch(apiUrl, {
            headers: { 'Authorization': `token ${token}` }
        });
        if (!res.ok) throw new Error('Error al leer Gist');
        const data = await res.json();
        const content = data.files['gastos.json']?.content;
        if (content && content !== '{}') {
            appData = JSON.parse(content);
            saveToLocalStorage();
            renderAll();
            setStatus('✅ Datos cargados desde tu nube privada.');
        } else {
            setStatus('Conectado a la nube (base vacía, lista para cargar gastos).');
        }
    } catch (err) {
        setStatus('⚠️ No se pudo sincronizar con la nube. Usando copia local.');
    }
}
