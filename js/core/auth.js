// js/core/auth.js - Controle de Acesso (Clientes, Administrador Gmail e Sessão de Vendedor)
import { ApiService, isApiConfigured } from './api.js';
import { sha256, generateUUID } from './ui.js';

const CLIENT_SESSION_KEY = 'vcard_logged_client';
const ADMIN_SESSION_KEY = 'vcard_logged_admin';
const SELLER_SESSION_KEY = 'vcard_active_seller_session';

// ==================== CLIENTES ====================
export function getLoggedClient() {
  try {
    const raw = localStorage.getItem(CLIENT_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function logoutClient() {
  localStorage.removeItem(CLIENT_SESSION_KEY);
}

export async function loginClient(telefone, senha) {
  const cleanPhone = String(telefone || '').replace(/\D/g, '');
  if (!cleanPhone || !senha) {
    throw new Error('Informe telefone e senha para entrar.');
  }
  const clients = await ApiService.getClients();
  const hash = await sha256(senha);
  const found = clients.find(c => String(c.telefone || '').replace(/\D/g, '') === cleanPhone && c.senha_hash === hash);
  if (!found) {
    throw new Error('Telefone ou senha inválidos.');
  }
  const safeClient = { ...found };
  delete safeClient.senha_hash;
  localStorage.setItem(CLIENT_SESSION_KEY, JSON.stringify(safeClient));
  return safeClient;
}

export async function registerClient(data) {
  const cleanPhone = String(data.telefone || '').replace(/\D/g, '');
  if (!data.nome || !data.endereco || !data.referencia || !data.chamar_por || !cleanPhone || !data.senha) {
    throw new Error('Preencha todos os campos obrigatórios do cadastro.');
  }

  const clients = await ApiService.getClients();
  const phoneExists = clients.some(c => String(c.telefone || '').replace(/\D/g, '') === cleanPhone);
  if (phoneExists) {
    throw new Error('Número de telefone já cadastrado');
  }

  const senha_hash = await sha256(data.senha);
  const newClient = {
    id: generateUUID('CLI'),
    codigo: 'C' + String(clients.length + 1).padStart(4, '0'),
    nome: data.nome.trim(),
    endereco: data.endereco.trim(),
    referencia: data.referencia.trim(),
    chamar_por: data.chamar_por.trim(),
    telefone: cleanPhone,
    senha_hash
  };

  await ApiService.saveClient(newClient);
  const safeClient = { ...newClient };
  delete safeClient.senha_hash;
  localStorage.setItem(CLIENT_SESSION_KEY, JSON.stringify(safeClient));
  return safeClient;
}

// ==================== ADMINISTRADOR GMAIL ====================
export function getLoggedAdmin() {
  try {
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function logoutAdmin() {
  localStorage.removeItem(ADMIN_SESSION_KEY);
}

export async function checkAutoGmailLogin(settings) {
  // Se já existe sessão ativa no navegador para o Gmail do administrador configurado
  const current = getLoggedAdmin();
  if (current && current.email && settings.adminGmail && current.email.toLowerCase() === settings.adminGmail.toLowerCase()) {
    return current;
  }
  return null;
}

export async function loginAdmin(email, password, settings) {
  const targetEmail = (settings.adminGmail || 'admin@gmail.com').trim().toLowerCase();
  const inputEmail = (email || '').trim().toLowerCase();

  if (!inputEmail.endsWith('@gmail.com')) {
    throw new Error('Acesso restrito apenas à conta Gmail do administrador.');
  }
  if (inputEmail !== targetEmail) {
    throw new Error('Esta conta Gmail não é a administradora autorizada do sistema.');
  }

  const inputHash = await sha256(password || '');
  const expectedHash = settings.adminPasswordHash || await sha256('admin123');

  if (inputHash !== expectedHash) {
    throw new Error('Senha do administrador incorreta.');
  }

  const adminSession = { email: inputEmail, loggedAt: new Date().toISOString() };
  localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(adminSession));
  return adminSession;
}

// ==================== SESSÃO DE VENDEDOR ====================
export function getActiveSellerSession() {
  try {
    const raw = localStorage.getItem(SELLER_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function openSellerSession(sellerName) {
  const trimmed = (sellerName || '').trim();
  if (trimmed.length < 3) {
    throw new Error('O nome do vendedor deve ter no mínimo 3 caracteres.');
  }

  let sellerId = generateUUID('VEND');
  if (isApiConfigured()) {
    try {
      const sellers = await ApiService.getSellers();
      const existing = sellers.find(s => String(s.nome || '').toLowerCase() === trimmed.toLowerCase());
      if (existing) {
        sellerId = existing.id;
      } else {
        await ApiService.saveSeller({ id: sellerId, nome: trimmed });
      }
    } catch (e) {
      console.warn('Não foi possível sincronizar vendedor na planilha agora:', e);
    }
  }

  const nowIso = new Date().toISOString();
  const sessionObj = {
    id: generateUUID('SES'),
    vendedor_id: sellerId,
    vendedor: trimmed,
    abertura: nowIso,
    fechamento: ''
  };

  if (isApiConfigured()) {
    try {
      await ApiService.saveSession(sessionObj);
    } catch (e) {
      console.warn('Erro ao registrar abertura de sessão na planilha:', e);
    }
  }

  localStorage.setItem(SELLER_SESSION_KEY, JSON.stringify(sessionObj));
  return sessionObj;
}

export async function closeSellerSession() {
  const current = getActiveSellerSession();
  if (!current) return null;

  const closedSession = {
    ...current,
    fechamento: new Date().toISOString()
  };

  if (isApiConfigured()) {
    try {
      await ApiService.saveSession(closedSession);
    } catch (e) {
      console.warn('Erro ao registrar fechamento de sessão na planilha:', e);
    }
  }

  localStorage.removeItem(SELLER_SESSION_KEY);
  return closedSession;
}
