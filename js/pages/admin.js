// js/pages/admin.js - Checkout / Carrinho Privado (Admin Gmail + Sessão de Vendedor + Scanner QR + Cupom 320px)
import { ApiService, isApiConfigured } from '../core/api.js';
import {
  getLoggedAdmin,
  checkAutoGmailLogin,
  loginAdmin,
  logoutAdmin,
  getActiveSellerSession,
  openSellerSession,
  closeSellerSession
} from '../core/auth.js';
import { verifySystemLicense } from '../core/license.js';
import { initTheme, initClock, renderBreadcrumbs, showToast, formatBRL, escapeHtml, renderQRCode, generateUUID } from '../core/ui.js';

const CART_STORAGE_KEY = 'vcard_pos_cart';

let settings = {};
let products = [];
let cart = [];
let selectedPaymentMethod = null; // Nenhuma forma vem pré-selecionada

document.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  initClock();
  renderBreadcrumbs('breadcrumbs', [
    { label: 'Início', href: 'index.html' },
    { label: 'Terminal Checkout (PDV)' }
  ]);

  loadCartFromStorage();
  bindEvents();

  try {
    settings = await ApiService.getSettings();
    document.getElementById('brand-name').textContent = settings.brandName || 'Sua Marca';
    await verifySystemLicense(settings);

    // Controle de acesso Administrador Gmail
    let admin = getLoggedAdmin() || await checkAutoGmailLogin(settings);
    if (!admin) {
      document.getElementById('admin-login-modal').classList.add('active');
      return;
    }

    await initializePosWorkspace();
  } catch (err) {
    console.error(err);
    showToast('Erro ao inicializar terminal: ' + err.message, 'error');
  }
});

async function initializePosWorkspace() {
  document.getElementById('admin-login-modal').classList.remove('active');

  // Verifica sessão de vendedor ativa
  let sellerSession = getActiveSellerSession();
  if (!sellerSession) {
    document.getElementById('seller-modal').classList.add('active');
  } else {
    renderSellerBadge(sellerSession);
  }

  if (!isApiConfigured()) {
    document.getElementById('unconfigured-banner').classList.remove('hidden');
    showToast('Apps Script não configurado. Configure em Settings.', 'warning');
    return;
  }

  products = await ApiService.getProducts();
  renderPosProducts(products.filter(p => p.ativo));
  renderCart();
}

function renderSellerBadge(session) {
  const openTime = new Date(session.abertura).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  document.getElementById('seller-status-badge').textContent = `Vendedor: ${session.vendedor} (Abertura: ${openTime})`;
}

// ==================== PERSISTÊNCIA DO CARRINHO ====================
function loadCartFromStorage() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    cart = raw ? JSON.parse(raw) : [];
  } catch {
    cart = [];
  }
}

function saveCartToStorage() {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  } catch (err) {
    console.error('Erro ao salvar carrinho:', err);
  }
}

// ==================== PRODUTOS & SCANNER QR ====================
function renderPosProducts(list) {
  const container = document.getElementById('pos-product-list');
  if (!list.length) {
    container.innerHTML = `<div class="text-muted" style="grid-column:1/-1;">Nenhum produto ativo disponível.</div>`;
    return;
  }

  container.innerHTML = '';
  list.forEach(prod => {
    const card = document.createElement('div');
    card.className = 'pos-item-card glass';
    card.innerHTML = `
      <div class="pos-item-top">
        <div>
          <div class="product-code">${escapeHtml(prod.codigo || prod.id)}</div>
          <div style="font-weight:700;font-size:0.95rem;">${escapeHtml(prod.nome)}</div>
          <div class="text-accent" style="font-weight:800;margin-top:4px;">${formatBRL(prod.preco)}</div>
        </div>
        <div class="qr-box" style="width:62px;height:62px;" title="Clique para escanear QR Code"></div>
      </div>
      <button class="btn btn-secondary btn-sm btn-block" data-add-id="${escapeHtml(prod.id)}">+ Adicionar ao Carrinho</button>
    `;
    container.appendChild(card);

    const qrBox = card.querySelector('.qr-box');
    renderQRCode(qrBox, { id: prod.id, slot: prod.slot }, 50);

    // Simula leitor óptico lendo {"id":..., "slot":...} e consultando base atualizada
    qrBox.addEventListener('click', () => handleQrScanPayload(JSON.stringify({ id: prod.id, slot: prod.slot })));
    card.querySelector('[data-add-id]').addEventListener('click', () => addProductToCartById(prod.id));
  });
}

async function handleQrScanPayload(rawJson) {
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed.id) throw new Error('Payload QR inválido.');
    await addProductToCartById(parsed.id);
  } catch (err) {
    showToast('Falha na leitura do QR Code: ' + err.message, 'error');
  }
}

async function addProductToCartById(productId) {
  try {
    // Consulta dados atualizados na planilha antes de inserir
    if (isApiConfigured()) {
      const freshList = await ApiService.getProducts();
      if (freshList.length) products = freshList;
    }

    const prod = products.find(p => String(p.id) === String(productId));
    if (!prod) {
      showToast('Produto não encontrado na base de dados.', 'error');
      return;
    }
    if (!prod.ativo) {
      showToast('Este produto está desativado no catálogo.', 'warning');
      return;
    }

    const existing = cart.find(item => String(item.id) === String(prod.id));
    if (existing) {
      existing.qty += 1;
      existing.preco = prod.preco;
      existing.nome = prod.nome;
    } else {
      cart.push({
        id: prod.id,
        codigo: prod.codigo,
        nome: prod.nome,
        preco: prod.preco,
        qty: 1
      });
    }

    saveCartToStorage();
    renderCart();
    showToast(`Item adicionado: ${prod.nome} (${formatBRL(prod.preco)})`, 'success');
  } catch (err) {
    showToast('Erro ao consultar produto: ' + err.message, 'error');
  }
}

function renderCart() {
  const listEl = document.getElementById('cart-items-list');
  if (!cart.length) {
    listEl.innerHTML = `<div class="text-muted" style="text-align:center;padding:24px;">Carrinho vazio. Escaneie um QR Code ou busque um produto.</div>`;
  } else {
    listEl.innerHTML = cart.map((item, index) => `
      <div class="cart-row">
        <div class="cart-row-info">
          <div style="font-weight:700;font-size:0.92rem;">${escapeHtml(item.nome)}</div>
          <div class="text-muted" style="font-size:0.8rem;">${formatBRL(item.preco)} un. • Sub: ${formatBRL(item.preco * item.qty)}</div>
        </div>
        <div class="cart-qty-controls">
          <button class="btn btn-secondary btn-sm" data-dec="${index}">-</button>
          <span style="min-width:22px;text-align:center;font-weight:700;">${item.qty}</span>
          <button class="btn btn-secondary btn-sm" data-inc="${index}">+</button>
          <button class="btn btn-danger btn-sm" data-del="${index}" title="Remover item">🗑️</button>
        </div>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-dec]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.dec);
        if (cart[idx].qty > 1) {
          cart[idx].qty -= 1;
        } else {
          cart.splice(idx, 1);
        }
        saveCartToStorage();
        renderCart();
      });
    });

    listEl.querySelectorAll('[data-inc]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.inc);
        cart[idx].qty += 1;
        saveCartToStorage();
        renderCart();
      });
    });

    listEl.querySelectorAll('[data-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.del);
        cart.splice(idx, 1);
        saveCartToStorage();
        renderCart();
        showToast('Item removido do carrinho.', 'info');
      });
    });
  }

  updateTotals();
}

function getCartTotals() {
  const subtotal = cart.reduce((sum, item) => sum + item.preco * item.qty, 0);
  const discountPct = Math.min(100, Math.max(0, Number(document.getElementById('discount-percent').value) || 0));
  const discountVal = subtotal * (discountPct / 100);
  const afterDiscount = Math.max(0, subtotal - discountVal);
  return { subtotal, discountPct, discountVal, afterDiscount };
}

function updateTotals() {
  const { subtotal, discountVal, afterDiscount } = getCartTotals();
  document.getElementById('summary-subtotal').textContent = formatBRL(subtotal);
  document.getElementById('summary-discount').textContent = `- ${formatBRL(discountVal)}`;
  document.getElementById('summary-total').textContent = formatBRL(afterDiscount);
}

// ==================== PAGAMENTO & ACRÉSCIMO (FÓRMULA DE DIVISÃO) ====================
function openPaymentModal() {
  if (!getActiveSellerSession()) {
    showToast('Inicie a sessão do vendedor antes de finalizar a venda.', 'warning');
    document.getElementById('seller-modal').classList.add('active');
    return;
  }
  if (!cart.length) {
    showToast('Adicione itens ao carrinho antes de pagar.', 'warning');
    return;
  }

  selectedPaymentMethod = null;
  document.querySelectorAll('.pay-option-btn').forEach(b => b.classList.remove('selected'));
  document.getElementById('cash-change-section').classList.add('hidden');
  document.getElementById('installments-section').classList.add('hidden');
  document.getElementById('cash-received').value = '';
  document.getElementById('cash-change-display').textContent = 'R$ 0,00';

  const { afterDiscount } = getCartTotals();
  document.getElementById('modal-base-amount').textContent = formatBRL(afterDiscount);
  document.getElementById('modal-final-amount').textContent = formatBRL(afterDiscount);
  document.getElementById('modal-fee-amount').textContent = 'R$ 0,00 (0%)';

  populateInstallmentsSelect();
  document.getElementById('payment-modal').classList.add('active');
}

function populateInstallmentsSelect() {
  const sel = document.getElementById('credit-installments');
  const rates = settings.taxInstallments || {};
  sel.innerHTML = '';
  for (let i = 1; i <= 12; i++) {
    const rate = Number(rates[String(i)] ?? settings.taxCreditSpot ?? 0);
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = `${i}x (Taxa: ${rate.toFixed(2)}%)`;
    sel.appendChild(opt);
  }
}

function calculatePaymentBreakdown() {
  const { subtotal, discountVal, afterDiscount } = getCartTotals();
  let taxPercent = 0;
  let paymentLabel = '';

  if (selectedPaymentMethod === 'DINHEIRO') {
    taxPercent = 0;
    paymentLabel = 'Dinheiro';
  } else if (selectedPaymentMethod === 'PIX') {
    taxPercent = Number(settings.taxPix || 0);
    paymentLabel = 'PIX';
  } else if (selectedPaymentMethod === 'DEBITO') {
    taxPercent = Number(settings.taxDebit || 0);
    paymentLabel = 'Cartão de Débito';
  } else if (selectedPaymentMethod === 'CREDITO') {
    const inst = document.getElementById('credit-installments').value || '1';
    const rates = settings.taxInstallments || {};
    taxPercent = Number(rates[inst] ?? settings.taxCreditSpot ?? 0);
    paymentLabel = inst === '1' ? 'Crédito à Vista (1x)' : `Crédito Parcelado (${inst}x)`;
  }

  // Fórmula obrigatória de divisão: PreçoFinal = ValorOriginal / (1 - TaxaTotal)
  const taxDecimal = taxPercent / 100;
  let finalAmount = afterDiscount;
  if (taxDecimal > 0 && taxDecimal < 1) {
    finalAmount = afterDiscount / (1 - taxDecimal);
  }
  finalAmount = Math.round(finalAmount * 100) / 100;
  const feeAddition = Math.max(0, Math.round((finalAmount - afterDiscount) * 100) / 100);

  document.getElementById('modal-fee-amount').textContent = `${formatBRL(feeAddition)} (${taxPercent.toFixed(2)}%)`;
  document.getElementById('modal-final-amount').textContent = formatBRL(finalAmount);

  if (selectedPaymentMethod === 'DINHEIRO') {
    const received = Number(document.getElementById('cash-received').value) || 0;
    const change = Math.max(0, received - finalAmount);
    document.getElementById('cash-change-display').textContent = formatBRL(change);
  }

  return { subtotal, discountVal, afterDiscount, taxPercent, feeAddition, finalAmount, paymentLabel };
}

async function confirmAndFinalizeSale() {
  if (!selectedPaymentMethod) {
    showToast('Selecione explicitamente uma forma de pagamento antes de finalizar.', 'warning');
    return;
  }

  const breakdown = calculatePaymentBreakdown();

  if (selectedPaymentMethod === 'DINHEIRO') {
    const received = Number(document.getElementById('cash-received').value) || 0;
    if (received < breakdown.finalAmount) {
      showToast('Valor recebido em dinheiro é inferior ao total da venda.', 'error');
      return;
    }
  }

  const session = getActiveSellerSession();
  const now = new Date();
  const vendaId = generateUUID('VND');
  const dataStr = now.toISOString().slice(0, 10); // YYYY-MM-DD
  const horaStr = now.toTimeString().slice(0, 8);

  const saleRecord = {
    id: vendaId,
    data: dataStr,
    hora: horaStr,
    vendedor_id: session.vendedor_id,
    vendedor_nome: session.vendedor,
    forma_pagamento: breakdown.paymentLabel,
    subtotal: breakdown.subtotal,
    desconto: breakdown.discountVal,
    acrescimo: breakdown.feeAddition,
    total: breakdown.finalAmount
  };

  const itemsRecords = cart.map(item => ({
    id: generateUUID('VIT'),
    venda_id: vendaId,
    produto_id: item.id,
    quantidade: item.qty,
    preco_unitario: item.preco
  }));

  try {
    if (isApiConfigured()) {
      await ApiService.createSale(saleRecord, itemsRecords);
    }

    document.getElementById('payment-modal').classList.remove('active');
    renderThermalReceipt(saleRecord, cart, breakdown);
    showToast('Venda finalizada e registrada com sucesso!', 'success');
  } catch (err) {
    showToast('Erro ao gravar venda na planilha: ' + err.message, 'error');
  }
}

function renderThermalReceipt(sale, items, breakdown) {
  const cashReceived = Number(document.getElementById('cash-received').value) || 0;
  const change = selectedPaymentMethod === 'DINHEIRO' ? Math.max(0, cashReceived - breakdown.finalAmount) : 0;

  const receiptHtml = `
    <div class="center bold" style="font-size:14px;">${escapeHtml(settings.brandName || 'SUA MARCA')}</div>
    <div class="center">CNPJ: ${escapeHtml(settings.cnpj || '-')}</div>
    <div class="center">Tel: ${escapeHtml(settings.phone || '-')}</div>
    <div class="center">PIX: ${escapeHtml(settings.pix || '-')}</div>
    <div class="dashed"></div>
    <div>CUPOM NÃO FISCAL: ${escapeHtml(sale.id)}</div>
    <div>DATA: ${escapeHtml(sale.data)} ${escapeHtml(sale.hora)}</div>
    <div>VENDEDOR: ${escapeHtml(sale.vendedor_nome)}</div>
    <div class="dashed"></div>
    <table>
      <thead>
        <tr class="bold">
          <td>ITEM</td>
          <td class="right">QTDxUN</td>
          <td class="right">TOTAL</td>
        </tr>
      </thead>
      <tbody>
        ${items.map(it => `
          <tr>
            <td>${escapeHtml(it.nome)}</td>
            <td class="right">${it.qty}x${it.preco.toFixed(2)}</td>
            <td class="right">${(it.qty * it.preco).toFixed(2)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
    <div class="dashed"></div>
    <div class="flex justify-between"><span>SUBTOTAL:</span><span>${formatBRL(breakdown.subtotal)}</span></div>
    <div class="flex justify-between"><span>DESCONTO:</span><span>- ${formatBRL(breakdown.discountVal)}</span></div>
    <div class="flex justify-between"><span>ACRÉSCIMO TAXA:</span><span>+ ${formatBRL(breakdown.feeAddition)}</span></div>
    <div class="dashed"></div>
    <div class="flex justify-between receipt-total"><span>TOTAL:</span><span>${formatBRL(breakdown.finalAmount)}</span></div>
    <div class="dashed"></div>
    <div>PAGAMENTO: ${escapeHtml(sale.forma_pagamento)}</div>
    ${selectedPaymentMethod === 'DINHEIRO' ? `
      <div>RECEBIDO: ${formatBRL(cashReceived)}</div>
      <div>TROCO: ${formatBRL(change)}</div>
    ` : ''}
    <div class="dashed"></div>
    <div class="center">Obrigado pela preferência!</div>
  `;

  document.getElementById('thermal-receipt-print').innerHTML = receiptHtml;
  document.getElementById('receipt-modal').classList.add('active');
}

function bindEvents() {
  // Login Admin Gmail
  document.getElementById('form-admin-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const email = document.getElementById('admin-email').value;
      const pass = document.getElementById('admin-password').value;
      await loginAdmin(email, pass, settings);
      showToast('Login administrativo autenticado.', 'success');
      await initializePosWorkspace();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Modal Vendedor
  document.getElementById('form-seller-session').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const name = document.getElementById('seller-name-input').value;
      const session = await openSellerSession(name);
      document.getElementById('seller-modal').classList.remove('active');
      renderSellerBadge(session);
      showToast(`Sessão iniciada para o vendedor ${session.vendedor}.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Fechar Sessão Vendedor
  document.getElementById('btn-close-seller-session').addEventListener('click', async () => {
    const closed = await closeSellerSession();
    if (closed) {
      showToast(`Sessão de ${closed.vendedor} encerrada e registrada.`, 'info');
      document.getElementById('seller-name-input').value = '';
      document.getElementById('seller-modal').classList.add('active');
    }
  });

  // Logout Admin
  document.getElementById('btn-admin-logout').addEventListener('click', () => {
    logoutAdmin();
    window.location.reload();
  });

  // Busca por código ou nome no terminal (Enter adiciona direto se houver match exato)
  const searchInput = document.getElementById('pos-search-input');
  searchInput.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    const filtered = products.filter(p =>
      p.ativo && (p.nome.toLowerCase().includes(q) || p.codigo.toLowerCase().includes(q) || p.id.toLowerCase().includes(q))
    );
    renderPosProducts(filtered);
  });

  searchInput.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const q = searchInput.value.trim().toLowerCase();
      if (!q) return;
      const exact = products.find(p => p.ativo && (p.codigo.toLowerCase() === q || p.id.toLowerCase() === q || p.nome.toLowerCase() === q));
      if (exact) {
        await addProductToCartById(exact.id);
        searchInput.value = '';
        renderPosProducts(products.filter(p => p.ativo));
      } else {
        showToast('Nenhum produto com código/nome exato encontrado.', 'warning');
      }
    }
  });

  // Desconto percentual
  document.getElementById('discount-percent').addEventListener('input', updateTotals);

  // Abrir Modal Pagamento
  document.getElementById('btn-open-payment').addEventListener('click', openPaymentModal);
  document.getElementById('close-payment-modal').addEventListener('click', () => {
    document.getElementById('payment-modal').classList.remove('active');
  });

  // Seleção explícita de forma de pagamento
  document.querySelectorAll('.pay-option-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.pay-option-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      selectedPaymentMethod = btn.dataset.method;

      document.getElementById('cash-change-section').classList.toggle('hidden', selectedPaymentMethod !== 'DINHEIRO');
      document.getElementById('installments-section').classList.toggle('hidden', selectedPaymentMethod !== 'CREDITO');
      calculatePaymentBreakdown();
    });
  });

  document.getElementById('cash-received').addEventListener('input', calculatePaymentBreakdown);
  document.getElementById('credit-installments').addEventListener('change', calculatePaymentBreakdown);
  document.getElementById('btn-confirm-sale').addEventListener('click', confirmAndFinalizeSale);

  // Botões do Cupom Térmico (Print e Fechar Comprovante)
  document.getElementById('btn-print-receipt').addEventListener('click', () => {
    window.print();
  });

  document.getElementById('btn-close-receipt').addEventListener('click', () => {
    cart = [];
    saveCartToStorage();
    document.getElementById('discount-percent').value = '0';
    renderCart();
    document.getElementById('receipt-modal').classList.remove('active');
    showToast('Carrinho limpo. Pronto para nova venda!', 'info');
  });
}
