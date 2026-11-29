// js/pages/clients.js - CRUD Independente de Clientes
import { ApiService, isApiConfigured } from '../core/api.js';
import { getLoggedAdmin } from '../core/auth.js';
import { verifySystemLicense } from '../core/license.js';
import { initTheme, initClock, renderBreadcrumbs, showToast, escapeHtml, generateUUID, sha256 } from '../core/ui.js';

let clients = [];

document.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  initClock();
  renderBreadcrumbs('breadcrumbs', [
    { label: 'Início', href: 'index.html' },
    { label: 'Gestão', href: 'manage.html' },
    { label: 'Clientes' }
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

    clients = await ApiService.getClients();
    renderTable();
  } catch (err) {
    showToast('Erro ao carregar clientes: ' + err.message, 'error');
  }

  document.getElementById('form-client').addEventListener('submit', handleSaveClient);
  document.getElementById('btn-reset-client').addEventListener('click', resetForm);
});

async function handleSaveClient(e) {
  e.preventDefault();
  try {
    const id = document.getElementById('cli-id').value;
    const nome = document.getElementById('cli-nome').value.trim();
    const chamar_por = document.getElementById('cli-chamar-por').value.trim();
    const telefone = document.getElementById('cli-telefone').value.replace(/\D/g, '');
    const endereco = document.getElementById('cli-endereco').value.trim();
    const referencia = document.getElementById('cli-referencia').value.trim();
    const senha = document.getElementById('cli-senha').value;

    if (!nome || !telefone || !endereco || !referencia || !chamar_por) {
      showToast('Preencha todos os campos obrigatórios.', 'warning');
      return;
    }

    // Validação de telefone único
    const duplicate = clients.find(c => String(c.telefone || '').replace(/\D/g, '') === telefone && String(c.id) !== String(id));
    if (duplicate) {
      showToast('Número de telefone já cadastrado', 'error');
      return;
    }

    const existing = clients.find(c => String(c.id) === String(id));
    let senha_hash = existing ? existing.senha_hash : '';
    if (senha) {
      senha_hash = await sha256(senha);
    } else if (!existing) {
      showToast('Informe uma senha para o novo cliente.', 'warning');
      return;
    }

    const record = {
      id: id || generateUUID('CLI'),
      codigo: existing ? existing.codigo : 'C' + String(clients.length + 1).padStart(4, '0'),
      nome,
      codigo_cliente: existing ? existing.codigo : 'C' + String(clients.length + 1).padStart(4, '0'),
      endereco,
      referencia,
      chamar_por,
      telefone,
      senha_hash
    };

    await ApiService.saveClient(record);
    clients = await ApiService.getClients();
    renderTable();
    resetForm();
    showToast('Cliente salvo com sucesso!', 'success');
  } catch (err) {
    showToast('Erro ao salvar cliente: ' + err.message, 'error');
  }
}

function fillForm(c) {
  document.getElementById('cli-id').value = c.id;
  document.getElementById('cli-nome').value = c.nome || '';
  document.getElementById('cli-chamar-por').value = c.chamar_por || '';
  document.getElementById('cli-telefone').value = c.telefone || '';
  document.getElementById('cli-endereco').value = c.endereco || '';
  document.getElementById('cli-referencia').value = c.referencia || '';
  document.getElementById('cli-senha').value = '';
  document.getElementById('form-client-title').textContent = `Editando Cliente: ${c.nome}`;
}

function resetForm() {
  document.getElementById('form-client').reset();
  document.getElementById('cli-id').value = '';
  document.getElementById('form-client-title').textContent = 'Cadastrar Novo Cliente';
}

function renderTable() {
  const tbody = document.getElementById('clients-tbody');
  if (!clients.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-muted">Nenhum cliente cadastrado.</td></tr>`;
    return;
  }

  tbody.innerHTML = clients.map(c => `
    <tr>
      <td><code>${escapeHtml(c.codigo || c.id)}</code></td>
      <td>${escapeHtml(c.nome)}</td>
      <td>${escapeHtml(c.chamar_por || '-')}</td>
      <td>${escapeHtml(c.telefone)}</td>
      <td>${escapeHtml(c.endereco || '-')} (${escapeHtml(c.referencia || '-')})</td>
      <td>
        <div class="flex gap-1">
          <button class="btn btn-secondary btn-sm" data-edit="${escapeHtml(c.id)}">Editar</button>
          <button class="btn btn-danger btn-sm" data-del="${escapeHtml(c.id)}">Deletar</button>
        </div>
      </td>
    </tr>
  `).join('');

  tbody.querySelectorAll('[data-edit]').forEach(btn => {
    btn.addEventListener('click', () => {
      const c = clients.find(x => String(x.id) === String(btn.dataset.edit));
      if (c) fillForm(c);
    });
  });

  tbody.querySelectorAll('[data-del]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await ApiService.deleteClient(btn.dataset.del);
      clients = clients.filter(x => String(x.id) !== String(btn.dataset.del));
      renderTable();
      showToast('Cliente removido.', 'info');
    });
  });
}
