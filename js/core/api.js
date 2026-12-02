// js/core/api.js - Camada de Persistência Isolada (Google Apps Script / Google Sheets)
// Busca e grava dados exclusivamente via appsScriptUrl configurada em Settings, sem expor dados no GitHub.

const CONFIG_URL_KEY = 'https://script.google.com/macros/s/AKfycbxvlbJThjOMRIsFfhU48SQrsLhU5rYrYaVmBVZr3NIT2S5xMRVPEJTkPAQcTe7BkeRxMg/exec';

// 1. Defina a URL na variável desejada
//const minhaUrl = "https://exemplo.com.br";

// 2. Aguarda o carregamento da página para salvar automaticamente
window.addEventListener("DOMContentLoaded", () => {
  localStorage.setItem("urlSalva", CONFIG_URL_KEY);
});

const DEFAULT_SETTINGS = {
  brandName: 'Sua Marca',
  cnpj: '00.000.000/0001-00',
  email: 'contato@suamarca.com.br',
  pix: '00.000.000/0001-00',
  phone: '5511999999999',
  adminGmail: 'admin@gmail.com',
  adminPasswordHash: '', // Definido na primeira configuração ou padrão 'admin123'
  taxPix: 0.0,
  taxDebit: 1.49,
  taxCreditSpot: 3.20,
  taxInstallments: {
    '1': 3.20,
    '2': 4.50,
    '3': 5.80,
    '4': 7.10,
    '5': 8.40,
    '6': 9.70,
    '7': 11.00,
    '8': 12.30,
    '9': 13.60,
    '10': 14.90,
    '11': 16.20,
    '12': 17.50
  },
  returnReasons: [
    'Produto com defeito de fabricação',
    'Tamanho ou modelo incorreto',
    'Arrependimento dentro do prazo (7 dias)',
    'Embalagem violada / avariada no transporte',
    'Item divergente do pedido'
  ],
  trialStartDate: '',
  permanentLicenseKey: '',
  isPermanentActive: false
};

export function getAppsScriptUrl() {
  try {
    return (localStorage.getItem(CONFIG_URL_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setAppsScriptUrl(url) {
  try {
    localStorage.setItem(CONFIG_URL_KEY, (url || '').trim());
  } catch (err) {
    console.error('Erro ao salvar URL do Apps Script:', err);
  }
}

export function isApiConfigured() {
  const url = getAppsScriptUrl();
  return Boolean(url && url.startsWith('https://script.google.com/'));
}

async function requestGas(action, sheet, payload = null) {
  const url = getAppsScriptUrl();
  if (!url) {
    throw new Error('URL do Google Apps Script não configurada em Settings.');
  }

  try {
    if (action === 'read') {
      const targetUrl = `${url}?action=read&sheet=${encodeURIComponent(sheet)}&t=${Date.now()}`;
      const res = await fetch(targetUrl, { method: 'GET' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.status === 'error') throw new Error(data.message || 'Erro no Apps Script');
      return data.records || [];
    } else {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action, sheet, payload })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.status === 'error') throw new Error(data.message || 'Erro no Apps Script');
      return data;
    }
  } catch (err) {
    console.error(`[API GAS Error - ${action} ${sheet}]:`, err);
    throw err;
  }
}

export const ApiService = {
  // Configurações
  async getSettings() {
    if (!isApiConfigured()) {
      return { ...DEFAULT_SETTINGS, _unconfigured: true };
    }
    try {
      const rows = await requestGas('read', 'Configuracoes');
      const merged = { ...DEFAULT_SETTINGS };
      rows.forEach(r => {
        if (!r.chave) return;
        try {
          if (r.chave === 'taxInstallments' || r.chave === 'returnReasons') {
            merged[r.chave] = JSON.parse(r.valor);
          } else if (r.chave === 'isPermanentActive') {
            merged[r.chave] = r.valor === true || r.valor === 'true';
          } else if (['taxPix', 'taxDebit', 'taxCreditSpot'].includes(r.chave)) {
            merged[r.chave] = Number(r.valor) || 0;
          } else {
            merged[r.chave] = r.valor;
          }
        } catch {
          merged[r.chave] = r.valor;
        }
      });
      return merged;
    } catch (err) {
      throw err;
    }
  },

  async saveSettings(settingsObj) {
    const entries = Object.entries(settingsObj).map(([chave, val]) => ({
      chave,
      valor: typeof val === 'object' ? JSON.stringify(val) : String(val)
    }));
    return await requestGas('upsertSettings', 'Configuracoes', entries);
  },

  // Produtos (id PK, codigo, nome, preco, imagem, ativo)
  async getProducts() {
    if (!isApiConfigured()) return [];
    const rows = await requestGas('read', 'Produtos');
    return rows.map((r, idx) => ({
      id: String(r.id || ''),
      codigo: String(r.codigo || r.id || ''),
      nome: String(r.nome || ''),
      preco: Number(r.preco) || 0,
      imagem: String(r.imagem || ''),
      ativo: r.ativo === true || String(r.ativo).toLowerCase() === 'true' || r.ativo === 1 || r.ativo === '1',
      slot: idx + 1
    }));
  },

  async saveProduct(product) {
    return await requestGas('upsert', 'Produtos', product);
  },

  async deleteProduct(id) {
    return await requestGas('delete', 'Produtos', { id });
  },

  // Clientes (id PK, nome, codigo, endereco, referencia, chamar_por, telefone, senha_hash)
  async getClients() {
    if (!isApiConfigured()) return [];
    return await requestGas('read', 'Clientes');
  },

  async saveClient(client) {
    return await requestGas('upsert', 'Clientes', client);
  },

  async deleteClient(id) {
    return await requestGas('delete', 'Clientes', { id });
  },

  // Vendas & ItensVenda
  async getSales() {
    if (!isApiConfigured()) return [];
    return await requestGas('read', 'Vendas');
  },

  async getSaleItems() {
    if (!isApiConfigured()) return [];
    return await requestGas('read', 'ItensVenda');
  },

  async createSale(saleRecord, itemsList) {
    return await requestGas('createSale', 'Vendas', { sale: saleRecord, items: itemsList });
  },

  // Devoluções
  async getReturns() {
    if (!isApiConfigured()) return [];
    return await requestGas('read', 'Devolucoes');
  },

  async createReturn(returnRecord) {
    return await requestGas('insert', 'Devolucoes', returnRecord);
  },

  async deleteReturn(id) {
    return await requestGas('delete', 'Devolucoes', { id });
  },

  // Vendedores e Sessões
  async getSellers() {
    if (!isApiConfigured()) return [];
    return await requestGas('read', 'Vendedores');
  },

  async saveSeller(seller) {
    return await requestGas('upsert', 'Vendedores', seller);
  },

  async getSessions() {
    if (!isApiConfigured()) return [];
    return await requestGas('read', 'Sessoes');
  },

  async saveSession(session) {
    return await requestGas('upsert', 'Sessoes', session);
  }
};
