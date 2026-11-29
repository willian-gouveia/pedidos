// js/pages/index.js - Catálogo Digital vCard & Pedidos Rápidos via WhatsApp
import { ApiService, isApiConfigured } from '../core/api.js';
import { getLoggedClient, loginClient, registerClient, logoutClient } from '../core/auth.js';
import { verifySystemLicense } from '../core/license.js';
import { initTheme, initClock, renderBreadcrumbs, showToast, formatBRL, escapeHtml, renderQRCode } from '../core/ui.js';

let allProducts = [];
let settings = {};
let clientBasket = []; // Itens selecionados pelo cliente logado para enviar no WhatsApp

document.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  initClock();
  renderBreadcrumbs('breadcrumbs', [{ label: 'Início', href: 'index.html' }, { label: 'Catálogo Digital & Pedidos' }]);

  bindAuthEvents();
  updateClientHeaderUI();

  try {
    settings = await ApiService.getSettings();
    applyBrandSettings(settings);
    await verifySystemLicense(settings);

    if (!isApiConfigured()) {
      document.getElementById('unconfigured-banner').classList.remove('hidden');
      showToast('Configure a URL do Google Apps Script em Settings para carregar os produtos.', 'warning');
      return;
    }

    allProducts = await ApiService.getProducts();
    renderCatalog(allProducts);
  } catch (err) {
    console.error(err);
    showToast('Erro ao carregar catálogo da planilha: ' + err.message, 'error');
  }

  document.getElementById('catalog-search').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    const filtered = allProducts.filter(p =>
      p.ativo && (p.nome.toLowerCase().includes(q) || p.codigo.toLowerCase().includes(q) || p.id.toLowerCase().includes(q))
    );
    renderCatalog(filtered, true);
  });

  document.getElementById('btn-send-wa-basket').addEventListener('click', sendWhatsAppOrder);
});

function applyBrandSettings(cfg) {
  document.getElementById('brand-name').textContent = cfg.brandName || 'Sua Marca';
  document.getElementById('vcard-title').textContent = cfg.brandName || 'Sua Marca';
  document.getElementById('vcard-cnpj').textContent = `CNPJ: ${cfg.cnpj || '-'}`;
  document.getElementById('vcard-phone').textContent = `WhatsApp: ${cfg.phone || '-'}`;
  document.getElementById('vcard-email').textContent = `E-mail: ${cfg.email || '-'}`;
  document.getElementById('vcard-pix').textContent = `PIX: ${cfg.pix || '-'}`;
}

function updateClientHeaderUI() {
  const client = getLoggedClient();
  const statusEl = document.getElementById('client-auth-area');
  if (client) {
    statusEl.innerHTML = `
      <span class="badge badge-success">Olá, ${escapeHtml(client.chamar_por || client.nome)}</span>
      <button class="btn btn-secondary btn-sm" id="btn-client-logout">Sair</button>
    `;
    document.getElementById('btn-client-logout').addEventListener('click', () => {
      logoutClient();
      clientBasket = [];
      updateBasketBar();
      updateClientHeaderUI();
      showToast('Sessão encerrada com sucesso.', 'info');
    });
  } else {
    statusEl.innerHTML = `
      <button class="btn btn-primary btn-sm" id="btn-open-login">Entrar / Cadastrar</button>
    `;
    document.getElementById('btn-open-login').addEventListener('click', () => openAuthModal('login'));
  }
}

function renderCatalog(list, alreadyFiltered = false) {
  const grid = document.getElementById('catalog-grid');
  const activeProducts = alreadyFiltered ? list : list.filter(p => p.ativo);

  if (!activeProducts.length) {
    grid.innerHTML = `<div class="glass" style="padding:24px;grid-column:1/-1;text-align:center;">Nenhum produto ativo encontrado no catálogo.</div>`;
    return;
  }

  grid.innerHTML = '';
  activeProducts.forEach((prod) => {
    const card = document.createElement('div');
    card.className = 'product-card glass';
    const imgSrc = prod.imagem || 'https://placehold.co/160x160/1e222d/F5C518?text=Produto';

    card.innerHTML = `
      <div class="product-card-top">
        <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(prod.nome)}" class="product-thumb" onerror="this.src='https://placehold.co/160x160/1e222d/F5C518?text=Item'"/>
        <div class="product-details">
          <div class="product-code">CÓD: ${escapeHtml(prod.codigo || prod.id)}</div>
          <div class="product-name">${escapeHtml(prod.nome)}</div>
          <div class="product-price">${formatBRL(prod.preco)}</div>
        </div>
        <div class="qr-box" title="Clique para simular leitura óptica do QR Code" data-qr-id="${escapeHtml(prod.id)}"></div>
      </div>
      <div class="product-card-actions">
        <button class="btn btn-secondary btn-sm" data-add-basket="${escapeHtml(prod.id)}">+ Cesta</button>
        <button class="btn btn-whatsapp btn-sm" data-wa-single="${escapeHtml(prod.id)}">📲 Pedir no WhatsApp</button>
      </div>
    `;

    grid.appendChild(card);

    // Renderiza QR Code compacto exclusivamente {"id":..., "slot":...}
    const qrEl = card.querySelector('.qr-box');
    renderQRCode(qrEl, { id: prod.id, slot: prod.slot }, 64);

    // Clique no QR Code simula leitor óptico
    qrEl.addEventListener('click', () => {
      handleProductAction(prod, 'basket');
    });

    card.querySelector('[data-add-basket]').addEventListener('click', () => {
      handleProductAction(prod, 'basket');
    });

    card.querySelector('[data-wa-single]').addEventListener('click', () => {
      handleProductAction(prod, 'direct_wa');
    });
  });
}

function handleProductAction(prod, mode) {
  const client = getLoggedClient();
  if (!client) {
    showToast('Faça login ou cadastre-se para realizar pedidos pelo WhatsApp.', 'warning');
    openAuthModal('login');
    return;
  }

  if (mode === 'direct_wa') {
    const singleItems = [{ ...prod, qty: 1 }];
    dispatchWhatsAppMessage(client, singleItems);
    return;
  }

  const existing = clientBasket.find(i => i.id === prod.id);
  if (existing) {
    existing.qty += 1;
  } else {
    clientBasket.push({ ...prod, qty: 1 });
  }
  updateBasketBar();
  showToast(`Leitura QR/Cesta: "${prod.nome}" adicionado (${existing ? existing.qty : 1}x).`, 'success');
}

function updateBasketBar() {
  const bar = document.getElementById('wa-floating-bar');
  if (!clientBasket.length) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  const totalQty = clientBasket.reduce((acc, i) => acc + i.qty, 0);
  const totalVal = clientBasket.reduce((acc, i) => acc + i.qty * i.preco, 0);
  document.getElementById('wa-basket-summary').textContent = `${totalQty} item(ns) • Total: ${formatBRL(totalVal)}`;
}

function sendWhatsAppOrder() {
  const client = getLoggedClient();
  if (!client) {
    showToast('Faça login para enviar seu pedido.', 'warning');
    openAuthModal('login');
    return;
  }
  if (!clientBasket.length) return;
  dispatchWhatsAppMessage(client, clientBasket);
  clientBasket = [];
  updateBasketBar();
}

function dispatchWhatsAppMessage(client, items) {
  const storePhone = String(settings.phone || '').replace(/\D/g, '');
  if (!storePhone) {
    showToast('Telefone WhatsApp da loja não configurado em Settings.', 'error');
    return;
  }

  const lines = items.map(i => `• ${i.qty}x ${i.nome} (${formatBRL(i.preco * i.qty)})`).join('\n');
  const total = items.reduce((acc, i) => acc + i.preco * i.qty, 0);

  const msg = [
    `*NOVO PEDIDO - ${settings.brandName || 'Sua Marca'}*`,
    `--------------------------------`,
    `*Cliente:* ${client.nome} (Chamar por: ${client.chamar_por})`,
    `*Telefone:* ${client.telefone}`,
    `*Endereço:* ${client.endereco}`,
    `*Referência:* ${client.referencia}`,
    `--------------------------------`,
    `*Itens do Pedido:*`,
    lines,
    `--------------------------------`,
    `*Total Estimado:* ${formatBRL(total)}`,
    `*Chave PIX Loja:* ${settings.pix || '-'}`
  ].join('\n');

  const url = `https://wa.me/${storePhone}?text=${encodeURIComponent(msg)}`;
  window.open(url, '_blank');
  showToast('Redirecionando para o WhatsApp com pedido preenchido!', 'success');
}

// Modal de Login / Cadastro do Cliente
function openAuthModal(tab = 'login') {
  const modal = document.getElementById('client-auth-modal');
  modal.classList.add('active');
  switchAuthTab(tab);
}

function switchAuthTab(tab) {
  const loginForm = document.getElementById('form-client-login');
  const regForm = document.getElementById('form-client-register');
  if (tab === 'login') {
    loginForm.classList.remove('hidden');
    regForm.classList.add('hidden');
  } else {
    loginForm.classList.add('hidden');
    regForm.classList.remove('hidden');
  }
}

function bindAuthEvents() {
  document.getElementById('close-auth-modal').addEventListener('click', () => {
    document.getElementById('client-auth-modal').classList.remove('active');
  });

  document.getElementById('link-to-register').addEventListener('click', (e) => {
    e.preventDefault();
    switchAuthTab('register');
  });

  document.getElementById('link-to-login').addEventListener('click', (e) => {
    e.preventDefault();
    switchAuthTab('login');
  });

  document.getElementById('form-client-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const phone = document.getElementById('login-phone').value;
      const pass = document.getElementById('login-password').value;
      const client = await loginClient(phone, pass);
      document.getElementById('client-auth-modal').classList.remove('active');
      updateClientHeaderUI();
      showToast(`Bem-vindo(a), ${client.chamar_por || client.nome}!`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('form-client-register').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const payload = {
        nome: document.getElementById('reg-nome').value,
        endereco: document.getElementById('reg-endereco').value,
        referencia: document.getElementById('reg-referencia').value,
        chamar_por: document.getElementById('reg-chamar-por').value,
        telefone: document.getElementById('reg-telefone').value,
        senha: document.getElementById('reg-senha').value
      };
      const client = await registerClient(payload);
      document.getElementById('client-auth-modal').classList.remove('active');
      updateClientHeaderUI();
      showToast(`Cadastro realizado com sucesso! Bem-vindo(a), ${client.chamar_por}!`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
