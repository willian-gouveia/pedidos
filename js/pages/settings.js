// js/pages/settings.js - Configurações da Empresa, Taxas, Motivos de Devolução, URL Apps Script e Licença Permanente
import { ApiService, getAppsScriptUrl, setAppsScriptUrl, isApiConfigured } from '../core/api.js';
import { getLoggedAdmin } from '../core/auth.js';
import { generatePermanentCode, activatePermanentLicense } from '../core/license.js';
import { initTheme, initClock, renderBreadcrumbs, showToast, sha256 } from '../core/ui.js';

let currentSettings = {};

document.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  initClock();
  renderBreadcrumbs('breadcrumbs', [
    { label: 'Início', href: 'index.html' },
    { label: 'Gestão', href: 'manage.html' },
    { label: 'Configurações' }
  ]);

  document.getElementById('cfg-apps-script-url').value = getAppsScriptUrl();

  try {
    currentSettings = await ApiService.getSettings();
    populateFields(currentSettings);
  } catch (err) {
    showToast('Aviso ao ler configurações: ' + err.message, 'warning');
  }

  document.getElementById('btn-save-url').addEventListener('click', async () => {
    const url = document.getElementById('cfg-apps-script-url').value.trim();
    setAppsScriptUrl(url);
    showToast('URL do Google Apps Script salva localmente!', 'success');
    if (isApiConfigured()) {
      try {
        currentSettings = await ApiService.getSettings();
        populateFields(currentSettings);
      } catch (err) {
        showToast('Não foi possível conectar à planilha: ' + err.message, 'error');
      }
    }
  });

  document.getElementById('form-settings').addEventListener('submit', handleSaveSettings);
  document.getElementById('btn-generate-perm-code').addEventListener('click', handleGenerateCode);
  document.getElementById('btn-activate-perm-code').addEventListener('click', handleActivateCode);
});

function populateFields(s) {
  document.getElementById('brand-name').textContent = s.brandName || 'Sua Marca';
  document.getElementById('cfg-brand-name').value = s.brandName || 'Sua Marca';
  document.getElementById('cfg-cnpj').value = s.cnpj || '';
  document.getElementById('cfg-email').value = s.email || '';
  document.getElementById('cfg-pix').value = s.pix || '';
  document.getElementById('cfg-phone').value = s.phone || '';
  document.getElementById('cfg-admin-gmail').value = s.adminGmail || 'admin@gmail.com';

  document.getElementById('cfg-tax-pix').value = s.taxPix ?? 0.99;
  document.getElementById('cfg-tax-debit').value = s.taxDebit ?? 1.49;
  document.getElementById('cfg-tax-credit-spot').value = s.taxCreditSpot ?? 3.20;

  const instGrid = document.getElementById('installments-rates-grid');
  const rates = s.taxInstallments || {};
  instGrid.innerHTML = '';
  for (let i = 1; i <= 12; i++) {
    const val = rates[String(i)] ?? (3.2 + (i - 1) * 1.3).toFixed(2);
    instGrid.innerHTML += `
      <div class="form-group" style="margin-bottom:6px;">
        <label>${i}x (%)</label>
        <input type="number" step="0.01" class="form-control" data-inst-rate="${i}" value="${val}" />
      </div>
    `;
  }

  document.getElementById('cfg-return-reasons').value = (s.returnReasons || []).join('\n');

  if (s.isPermanentActive) {
    document.getElementById('license-status-badge').className = 'badge badge-success';
    document.getElementById('license-status-badge').textContent = 'Licença Permanente Ativa';
    document.getElementById('perm-code-input').value = s.permanentLicenseKey || '';
  }
}

async function handleSaveSettings(e) {
  e.preventDefault();
  if (!isApiConfigured()) {
    showToast('Salve primeiro uma URL válida do Google Apps Script acima.', 'error');
    return;
  }

  try {
    const taxInstallments = {};
    document.querySelectorAll('[data-inst-rate]').forEach(inp => {
      taxInstallments[inp.dataset.instRate] = Number(inp.value) || 0;
    });

    const reasons = document.getElementById('cfg-return-reasons').value
      .split('\n')
      .map(r => r.trim())
      .filter(Boolean);

    const newAdminPass = document.getElementById('cfg-admin-password').value.trim();
    const adminPasswordHash = newAdminPass ? await sha256(newAdminPass) : (currentSettings.adminPasswordHash || '');

    const payload = {
      brandName: document.getElementById('cfg-brand-name').value.trim(),
      cnpj: document.getElementById('cfg-cnpj').value.trim(),
      email: document.getElementById('cfg-email').value.trim(),
      pix: document.getElementById('cfg-pix').value.trim(),
      phone: document.getElementById('cfg-phone').value.trim(),
      adminGmail: document.getElementById('cfg-admin-gmail').value.trim(),
      adminPasswordHash,
      taxPix: Number(document.getElementById('cfg-tax-pix').value) || 0,
      taxDebit: Number(document.getElementById('cfg-tax-debit').value) || 0,
      taxCreditSpot: Number(document.getElementById('cfg-tax-credit-spot').value) || 0,
      taxInstallments,
      returnReasons: reasons
    };

    await ApiService.saveSettings(payload);
    currentSettings = { ...currentSettings, ...payload };
    document.getElementById('brand-name').textContent = payload.brandName;
    showToast('Configurações gravadas na planilha Google Sheets!', 'success');
  } catch (err) {
    showToast('Erro ao salvar configurações: ' + err.message, 'error');
  }
}

async function handleGenerateCode() {
  if (!getLoggedAdmin()) {
    showToast('Apenas o administrador logado pode gerar o código permanente.', 'warning');
    return;
  }
  const cnpj = document.getElementById('cfg-cnpj').value.trim() || document.getElementById('cfg-brand-name').value.trim();
  const code = await generatePermanentCode(cnpj);
  document.getElementById('generated-perm-code').value = code;
  showToast('Código permanente gerado! Copie e ative no campo abaixo.', 'info');
}

async function handleActivateCode() {
  try {
    if (!isApiConfigured()) {
      showToast('Configure a URL do Apps Script para registrar a licença na planilha.', 'error');
      return;
    }
    const code = document.getElementById('perm-code-input').value;
    await activatePermanentLicense(code, {
      cnpj: document.getElementById('cfg-cnpj').value.trim(),
      brandName: document.getElementById('cfg-brand-name').value.trim()
    });
    document.getElementById('license-status-badge').className = 'badge badge-success';
    document.getElementById('license-status-badge').textContent = 'Licença Permanente Ativa';
    showToast('Sistema ativado permanentemente na planilha Google Sheets!', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}
