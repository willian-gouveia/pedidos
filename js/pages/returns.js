// js/pages/returns.js - CRUD Independente de Devoluções Parciais
import { ApiService, isApiConfigured } from '../core/api.js';
import { getLoggedAdmin } from '../core/auth.js';
import { verifySystemLicense } from '../core/license.js';
import { initTheme, initClock, renderBreadcrumbs, showToast, formatBRL, escapeHtml, generateUUID } from '../core/ui.js';

let settings = {};
let products = [];
let sales = [];
let saleItems = [];
let returns = [];

document.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  initClock();
  renderBreadcrumbs('breadcrumbs', [
    { label: 'Início', href: 'index.html' },
    { label: 'Gestão', href: 'manage.html' },
    { label: 'Devoluções' }
  ]);

  if (!getLoggedAdmin()) {
    window.location.href = 'admin.html';
    return;
  }

  try {
    settings = await ApiService.getSettings();
    document.getElementById('brand-name').textContent = settings.brandName || 'Sua Marca';
    await verifySystemLicense(settings);

    populateReasonsSelect();

    if (!isApiConfigured()) {
      showToast('Configure a URL do Apps Script em Settings.', 'warning');
      return;
    }

    await reloadData();
  } catch (err) {
    showToast('Erro ao carregar devoluções: ' + err.message, 'error');
  }

  document.getElementById('ret-sale-select').addEventListener('change', onSaleSelected);
  document.getElementById('ret-item-select').addEventListener('change', onItemSelected);
  document.getElementById('form-return').addEventListener('submit', handleRegisterReturn);
});

async function reloadData() {
  [products, sales, saleItems, returns] = await Promise.all([
    ApiService.getProducts(),
    ApiService.getSales(),
    ApiService.getSaleItems(),
    ApiService.getReturns()
  ]);

  populateSalesSelect();
  renderReturnsTable();
}

function populateReasonsSelect() {
  const sel = document.getElementById('ret-reason');
  const reasons = settings.returnReasons || ['Produto com defeito de fabricação'];
  sel.innerHTML = reasons.map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');
}

function populateSalesSelect() {
  const sel = document.getElementById('ret-sale-select');
  sel.innerHTML = `<option value="">-- Selecione a Venda --</option>` +
    sales.slice().reverse().map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.id)} | ${escapeHtml(s.data)} | Total: ${formatBRL(s.total)}</option>`).join('');
}

function getRemainingBalanceForItem(itemId) {
  const item = saleItems.find(i => String(i.id) === String(itemId));
  if (!item) return 0;
  const alreadyReturned = returns
    .filter(r => String(r.venda_item_id) === String(itemId))
    .reduce((acc, r) => acc + Number(r.quantidade || 0), 0);
  return Math.max(0, Number(item.quantidade || 0) - alreadyReturned);
}

function onSaleSelected() {
  const saleId = document.getElementById('ret-sale-select').value;
  const itemSel = document.getElementById('ret-item-select');
  const prodMap = new Map(products.map(p => [String(p.id), p]));

  if (!saleId) {
    itemSel.innerHTML = `<option value="">-- Selecione o Item Vendido --</option>`;
    return;
  }

  const items = saleItems.filter(it => String(it.venda_id) === String(saleId));
  itemSel.innerHTML = `<option value="">-- Selecione o Item Vendido --</option>` +
    items.map(it => {
      const prod = prodMap.get(String(it.produto_id));
      const balance = getRemainingBalanceForItem(it.id);
      return `<option value="${escapeHtml(it.id)}" ${balance <= 0 ? 'disabled' : ''}>
        ${escapeHtml(prod ? prod.nome : it.produto_id)} (Vendida: ${it.quantidade} | Saldo p/ devolver: ${balance})
      </option>`;
    }).join('');
}

function onItemSelected() {
  const itemId = document.getElementById('ret-item-select').value;
  const balance = getRemainingBalanceForItem(itemId);
  const qtyInput = document.getElementById('ret-qty');
  qtyInput.max = balance;
  qtyInput.value = balance > 0 ? 1 : 0;
  document.getElementById('ret-balance-hint').textContent = `Saldo máximo disponível para devolução: ${balance} unidade(s).`;
}

async function handleRegisterReturn(e) {
  e.preventDefault();
  try {
    const venda_item_id = document.getElementById('ret-item-select').value;
    const quantidade = Number(document.getElementById('ret-qty').value);
    const motivo = document.getElementById('ret-reason').value;

    if (!venda_item_id) {
      showToast('Selecione o item específico vendido.', 'warning');
      return;
    }

    const balance = getRemainingBalanceForItem(venda_item_id);
    if (quantidade <= 0 || quantidade > balance) {
      showToast(`Quantidade inválida. Informe entre 1 e ${balance}.`, 'error');
      return;
    }

    const record = {
      id: generateUUID('DEV'),
      venda_item_id,
      quantidade,
      motivo,
      data: new Date().toISOString().slice(0, 10)
    };

    await ApiService.createReturn(record);
    await reloadData();
    document.getElementById('form-return').reset();
    document.getElementById('ret-balance-hint').textContent = '';
    showToast('Devolução parcial registrada e abatida dos relatórios!', 'success');
  } catch (err) {
    showToast('Erro ao registrar devolução: ' + err.message, 'error');
  }
}

function renderReturnsTable() {
  const tbody = document.getElementById('returns-tbody');
  const itemMap = new Map(saleItems.map(i => [String(i.id), i]));
  const prodMap = new Map(products.map(p => [String(p.id), p]));

  if (!returns.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-muted">Nenhuma devolução registrada.</td></tr>`;
    return;
  }

  tbody.innerHTML = returns.slice().reverse().map(r => {
    const it = itemMap.get(String(r.venda_item_id));
    const prod = it ? prodMap.get(String(it.produto_id)) : null;
    return `
      <tr>
        <td><code>${escapeHtml(r.id)}</code></td>
        <td>${escapeHtml(r.data)}</td>
        <td><code>${escapeHtml(it ? it.venda_id : '-')}</code></td>
        <td>${escapeHtml(prod ? prod.nome : r.venda_item_id)}</td>
        <td><strong>${r.quantidade}</strong></td>
        <td>${escapeHtml(r.motivo)}</td>
      </tr>
    `;
  }).join('');
}
