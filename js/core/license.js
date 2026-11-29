// js/core/license.js - Controle de Versão de Teste (15 dias) e Ativação Permanente
import { ApiService, isApiConfigured } from './api.js';
import { showToast, sha256 } from './ui.js';

const LOCAL_TRIAL_START = 'vcard_trial_start';
const TRIAL_DAYS = 15;

export async function verifySystemLicense(settings) {
  try {
    if (settings.isPermanentActive && settings.permanentLicenseKey) {
      return { status: 'permanent', daysLeft: Infinity };
    }

    let startIso = settings.trialStartDate || localStorage.getItem(LOCAL_TRIAL_START);
    if (!startIso) {
      startIso = new Date().toISOString();
      localStorage.setItem(LOCAL_TRIAL_START, startIso);
      if (isApiConfigured()) {
        try {
          await ApiService.saveSettings({ trialStartDate: startIso });
        } catch (e) {
          console.warn('Não foi possível gravar início do trial na planilha:', e);
        }
      }
    } else {
      localStorage.setItem(LOCAL_TRIAL_START, startIso);
    }

    const startMs = new Date(startIso).getTime();
    const nowMs = Date.now();
    const elapsedDays = Math.floor((nowMs - startMs) / (1000 * 60 * 60 * 24));
    const daysLeft = TRIAL_DAYS - elapsedDays;

    if (daysLeft <= 0) {
      renderLockScreen();
      return { status: 'expired', daysLeft: 0 };
    }

    if ([7, 5, 3, 1].includes(daysLeft)) {
      showToast(`Aviso de Licença: Sua versão de teste expira em ${daysLeft} dia(s). Ative a licença permanente em Configurações.`, 'warning');
    }

    return { status: 'trial', daysLeft };
  } catch (err) {
    console.error('Erro na verificação de licença:', err);
    return { status: 'trial', daysLeft: 15 };
  }
}

export async function generatePermanentCode(cnpjOrBrand) {
  const seed = `${cnpjOrBrand || 'SUAMARCA'}-PERMANENT-2026-DIAMOND`;
  const hash = await sha256(seed);
  const block1 = hash.substring(0, 4).toUpperCase();
  const block2 = hash.substring(4, 8).toUpperCase();
  const block3 = hash.substring(8, 12).toUpperCase();
  return `PERM-${block1}-${block2}-${block3}`;
}

export async function activatePermanentLicense(inputCode, settings) {
  const clean = (inputCode || '').trim().toUpperCase();
  if (!clean.startsWith('PERM-') || clean.length < 19) {
    throw new Error('Código de licença permanente inválido. Formato esperado: PERM-XXXX-XXXX-XXXX');
  }
  const expected = await generatePermanentCode(settings.cnpj || settings.brandName);
  if (clean !== expected) {
    throw new Error('Código não corresponde a esta instalação.');
  }

  await ApiService.saveSettings({
    permanentLicenseKey: clean,
    isPermanentActive: true
  });
  return true;
}

function renderLockScreen() {
  if (document.getElementById('trial-lock-screen')) return;
  const overlay = document.createElement('div');
  overlay.id = 'trial-lock-screen';
  overlay.className = 'lock-screen';
  overlay.innerHTML = `
    <div class="glass-elevated" style="max-width:460px;padding:32px;text-align:center;">
      <div style="font-size:2.5rem;margin-bottom:12px;">🔒</div>
      <h2 class="text-accent" style="margin-bottom:10px;">Período de Teste Expirado (15 Dias)</h2>
      <p class="text-muted" style="margin-bottom:20px;">
        O período gratuito de avaliação de 15 dias foi encerrado. Para continuar operando o sistema, insira o código de uso permanente nas Configurações Administrativas.
      </p>
      <a href="settings.html" class="btn btn-primary btn-block">Ir para Ativação em Configurações</a>
    </div>
  `;
  document.body.appendChild(overlay);
}
