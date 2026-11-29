// js/pages/products.js - CRUD Independente de Produtos (Upload Base64 FileReader ou URL + Ativar/Desativar)
import { ApiService, isApiConfigured } from '../core/api.js';
import { getLoggedAdmin } from '../core/auth.js';
import { verifySystemLicense } from '../core/license.js';
import { initTheme, initClock, renderBreadcrumbs, showToast, formatBRL, escapeHtml, generateUUID } from '../core/ui.js';

let products = [];

document.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  initClock();
  renderBreadcrumbs('breadcrumbs', [
    { label: 'Início', href: 'index.html' },
    { label: 'Gestão', href: 'manage.html' },
    { label: 'Produtos' }
  ]);

  if (!getLoggedAdmin()) {
    window.location.href = 'admin.html';
    return;
  }

  try {
    const settings = await ApiService.getSettings();
    document.getElementById('brand-name').textContent = settings.brandName || 'Sua Marca';
    await verifySystemLicense(settings);

    if (!isApiConfigured()) {
      showToast('Configure a URL do Apps Script em Settings.', 'warning');
      return;
    }

    products = await ApiService.getProducts();
    renderTable();

    // Verifica se veio ?edit=ID da página manage.html
    const params = new URLSearchParams(window.location.search);
    const editId = params.get('edit');
    if (editId) {
      const target = products.find(p => String(p.id) === String(editId));
      if (target) fillForm(target);
    }
  } catch (err) {
    showToast('Erro ao carregar produtos: ' + err.message, 'error');
  }

  // Conversão de arquivo local para Base64 via FileReader
  document.getElementById('prod-image-file').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      document.getElementById('prod-image-url').value = reader.result;
      document.getElementById('prod-image-preview').src = reader.result;
      showToast('Imagem convertida para Base64 (Data URL) com sucesso.', 'info');
    };
    reader.onerror = () => showToast('Falha ao ler arquivo de imagem.', 'error');
    reader.readAsDataURL(file);
  });

  document.getElementById('prod-image-url').addEventListener('input', (e) => {
    document.getElementById('prod-image-preview').src = e.target.value || 'https://placehold.co/120x120/1e222d/F5C518?text=Preview';
  });

  document.getElementById('form-product').addEventListener('submit', handleSaveProduct);
  document.getElementById('btn-reset-product').addEventListener('click', resetForm);
});

async function handleSaveProduct(e) {
  e.preventDefault();
  try {
    const id = document.getElementById('prod-id').value || generateUUID('PRD');
    const codigo = document.getElementById('prod-codigo').value.trim() || id;
    const nome = document.getElementById('prod-nome').value.trim();
    const preco = Number(document.getElementById('prod-preco').value);
    const imagem = document.getElementById('prod-image-url').value.trim();
    const ativo = document.getElementById('prod-ativo').checked;

    if (!nome || isNaN(preco) || preco < 0) {
      showToast('Preencha nome e preço válido do produto.', 'warning');
      return;
    }

    const record = { id, codigo, nome, preco, imagem, ativo };
    await ApiService.saveProduct(record);
    products = await ApiService.getProducts();
    renderTable();
    resetForm();
    showToast('Produto salvo com sucesso na planilha!', 'success');
  } catch (err) {
    showToast('Erro ao salvar produto: ' + err.message, 'error');
  }
}

function fillForm(prod) {
  document.getElementById('prod-id').value = prod.id;
  document.getElementById('prod-codigo').value = prod.codigo;
  document.getElementById('prod-nome').value = prod.nome;
  document.getElementById('prod-preco').value = prod.preco;
  document.getElementById('prod-image-url').value = prod.imagem || '';
  document.getElementById('prod-ativo').checked = Boolean(prod.ativo);
  document.getElementById('prod-image-preview').src = prod.imagem || 'https://placehold.co/120x120/1e222d/F5C518?text=Preview';
  document.getElementById('form-product-title').textContent = `Editando Produto: ${prod.nome}`;
}

function resetForm() {
  document.getElementById('form-product').reset();
  document.getElementById('prod-id').value = '';
  document.getElementById('prod-ativo').checked = true;
  document.getElementById('prod-image-preview').src = 'https://placehold.co/120x120/1e222d/F5C518?text=Preview';
  document.getElementById('form-product-title').textContent = 'Cadastrar Novo Produto';
}

function renderTable() {
  const tbody = document.getElementById('products-tbody');
  if (!products.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-muted">Nenhum produto cadastrado.</td></tr>`;
    return;
  }

  tbody.innerHTML = products.map(p => `
    <tr>
      <td><img src="${escapeHtml(p.imagem || 'https://placehold.co/60x60/1e222d/F5C518?text=Img')}" style="width:42px;height:42px;border-radius:6px;object-fit:cover;"/></td>
      <td><code>${escapeHtml(p.codigo)}</code></td>
      <td>${escapeHtml(p.nome)}</td>
      <td>${formatBRL(p.preco)}</td>
      <td><span class="badge ${p.ativo ? 'badge-success' : 'badge-danger'}">${p.ativo ? 'Ativo' : 'Desativado'}</span></td>
      <td>
        <div class="flex gap-1">
          <button class="btn ${p.ativo ? 'btn-warning' : 'btn-success'} btn-sm" data-toggle="${escapeHtml(p.id)}">${p.ativo ? 'Desativar' : 'Ativar'}</button>
          <button class="btn btn-secondary btn-sm" data-edit="${escapeHtml(p.id)}">Editar</button>
          <button class="btn btn-danger btn-sm" data-del="${escapeHtml(p.id)}">Deletar</button>
        </div>
      </td>
    </tr>
  `).join('');

  tbody.querySelectorAll('[data-toggle]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const prod = products.find(x => String(x.id) === String(btn.dataset.toggle));
      if (!prod) return;
      prod.ativo = !prod.ativo;
      await ApiService.saveProduct(prod);
      renderTable();
      showToast(`Status alterado para ${prod.ativo ? 'Ativo' : 'Desativado'}.`, 'success');
    });
  });

  tbody.querySelectorAll('[data-edit]').forEach(btn => {
    btn.addEventListener('click', () => {
      const prod = products.find(x => String(x.id) === String(btn.dataset.edit));
      if (prod) fillForm(prod);
    });
  });

  tbody.querySelectorAll('[data-del]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await ApiService.deleteProduct(btn.dataset.del);
      products = products.filter(x => String(x.id) !== String(btn.dataset.del));
      renderTable();
      showToast('Produto excluído.', 'info');
    });
  });
}
