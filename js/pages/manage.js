// js/pages/manage.js - Painel de Gestão, Ativar/Desativar Produtos, Relatórios PDF/CSV e Etiquetas A4
import { ApiService, isApiConfigured } from '../core/api.js';
import { getLoggedAdmin, getActiveSellerSession } from '../core/auth.js';
import { verifySystemLicense } from '../core/license.js';
import { generateSalesReportPDF, generateProductLabelsPDF, exportMonthlyCSV } from '../core/pdf.js';
import { initTheme, initClock, renderBreadcrumbs, showToast, formatBRL, escapeHtml } from '../core/ui.js';

let settings = {};
let products = [];
let sales = [];
let saleItems = [];
let returns = [];
let sessions = [];

document.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  initClock();
  renderBreadcrumbs('breadcrumbs', [
    { label: 'Início', href: 'index.html' },
    { label: 'Gestão' }
  ]);

  if (!getLoggedAdmin()) {
    showToast('Acesso restrito ao administrador. Redirecionando para login...', 'warning');
    setTimeout(() => { window.location.href = 'admin.html'; }, 1200);
    return;
  }

  try {
    settings = await ApiService.getSettings();
    document.getElementById('brand-name').textContent = settings.brandName || 'Sua Marca';
    await verifySystemLicense(settings);

    if (!isApiConfigured()) {
      document.getElementById('unconfigured-banner').classList.remove('hidden');
      return;
    }

    await loadAllData();
    bindReportButtons();
  } catch (err) {
    showToast('Erro ao carregar dados de gestão: ' + err.message, 'error');
  }
});

async function loadAllData() {
  [products, sales, saleItems, returns, sessions] = await Promise.all([
    ApiService.getProducts(),
    ApiService.getSales(),
    ApiService.getSaleItems(),
    ApiService.getReturns(),
    ApiService.getSessions()
  ]);

  renderProductsOverview();
}

function renderProductsOverview() {
  const tbody = document.getElementById('manage-products-tbody');
  if (!products.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-muted">Nenhum produto cadastrado.</td></tr>`;
    return;
  }

  tbody.innerHTML = products.map(p => `
    <tr>
      <td><code>${escapeHtml(p.codigo || p.id)}</code></td>
      <td>${escapeHtml(p.nome)}</td>
      <td>${formatBRL(p.preco)}</td>
      <td>
        <span class="badge ${p.ativo ? 'badge-success' : 'badge-danger'}">
          ${p.ativo ? 'Ativo' : 'Desativado'}
        </span>
      </td>
      <td>
        <div class="flex gap-1" style="flex-wrap:wrap;">
          <button class="btn ${p.ativo ? 'btn-warning' : 'btn-success'} btn-sm" data-toggle-id="${escapeHtml(p.id)}">
            ${p.ativo ? 'Desativar' : 'Ativar'}
          </button>
          <a href="products.html?edit=${encodeURIComponent(p.id)}" class="btn btn-secondary btn-sm">Editar</a>
          <button class="btn btn-danger btn-sm" data-delete-id="${escapeHtml(p.id)}">Deletar</button>
        </div>
      </td>
    </tr>
  `).join('');

  tbody.querySelectorAll('[data-toggle-id]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.toggleId;
      const prod = products.find(item => String(item.id) === String(id));
      if (!prod) return;
      try {
        prod.ativo = !prod.ativo;
        await ApiService.saveProduct(prod);
        showToast(`Produto "${prod.nome}" ${prod.ativo ? 'ativado' : 'desativado'} com sucesso!`, 'success');
        renderProductsOverview();
      } catch (err) {
        showToast('Erro ao atualizar status: ' + err.message, 'error');
      }
    });
  });

  tbody.querySelectorAll('[data-delete-id]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.deleteId;
      try {
        await ApiService.deleteProduct(id);
        products = products.filter(p => String(p.id) !== String(id));
        renderProductsOverview();
        showToast('Produto excluído da planilha.', 'info');
      } catch (err) {
        showToast('Erro ao excluir produto: ' + err.message, 'error');
      }
    });
  });
}

function bindReportButtons() {
  const activeSession = getActiveSellerSession();

  // PDF Diário
  document.getElementById('btn-pdf-daily').addEventListener('click', () => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const dailySales = sales.filter(s => String(s.data) === today);
      generateSalesReportPDF({
        type: 'daily',
        settings,
        sales: dailySales,
        saleItems,
        products,
        returns,
        sessions,
        periodLabel: today.split('-').reverse().join('/'),
        activeSession
      });
      showToast('PDF de vendas diário gerado!', 'success');
    } catch (err) {
      showToast('Erro ao gerar PDF diário: ' + err.message, 'error');
    }
  });

  // PDF Mensal
  document.getElementById('btn-pdf-monthly').addEventListener('click', () => {
    try {
      const yearMonth = new Date().toISOString().slice(0, 7); // YYYY-MM
      const monthlySales = sales.filter(s => String(s.data).startsWith(yearMonth));
      generateSalesReportPDF({
        type: 'monthly',
        settings,
        sales: monthlySales,
        saleItems,
        products,
        returns,
        sessions,
        periodLabel: `Mês ${yearMonth}`,
        activeSession
      });
      showToast('PDF de vendas mensal gerado!', 'success');
    } catch (err) {
      showToast('Erro ao gerar PDF mensal: ' + err.message, 'error');
    }
  });

  // PDF por Período
  document.getElementById('btn-pdf-period').addEventListener('click', () => {
    try {
      const start = document.getElementById('report-date-start').value;
      const end = document.getElementById('report-date-end').value;
      if (!start || !end) {
        showToast('Selecione as datas inicial e final para o relatório por período.', 'warning');
        return;
      }
      const periodSales = sales.filter(s => String(s.data) >= start && String(s.data) <= end);
      generateSalesReportPDF({
        type: 'period',
        settings,
        sales: periodSales,
        saleItems,
        products,
        returns,
        sessions,
        periodLabel: `${start.split('-').reverse().join('/')} até ${end.split('-').reverse().join('/')}`,
        activeSession
      });
      showToast('PDF por período gerado!', 'success');
    } catch (err) {
      showToast('Erro ao gerar PDF por período: ' + err.message, 'error');
    }
  });

  // Exportar CSV Mensal
  document.getElementById('btn-csv-monthly').addEventListener('click', () => {
    try {
      const yearMonth = new Date().toISOString().slice(0, 7);
      const monthlySales = sales.filter(s => String(s.data).startsWith(yearMonth));
      exportMonthlyCSV(monthlySales, `vendas_mensal_${yearMonth}.csv`);
      showToast('CSV mensal exportado com sucesso!', 'success');
    } catch (err) {
      showToast('Erro ao exportar CSV: ' + err.message, 'error');
    }
  });

  // Etiquetas A4 (3x4) com QR Code
  document.getElementById('btn-pdf-labels').addEventListener('click', async () => {
    try {
      if (!products.length) {
        showToast('Não há produtos cadastrados para gerar etiquetas.', 'warning');
        return;
      }
      showToast('Gerando folha A4 de etiquetas com QR Codes...', 'info');
      await generateProductLabelsPDF(products, settings);
      showToast('PDF de etiquetas A4 (3x4) gerado com sucesso!', 'success');
    } catch (err) {
      showToast('Erro ao gerar etiquetas A4: ' + err.message, 'error');
    }
  });
}
